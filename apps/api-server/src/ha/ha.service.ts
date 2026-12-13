import { CmsHttpsClientService } from '@cms-https-client/cms-https-client.service';
import { BaseService, HandleCmsErrors } from '@common';
import { HostService } from '@host';
import { DatabaseUserService } from '@database/user/database-user.service';
import { CmsError } from '@error/cms/cms-error';
import { HaJobNode, HaJobRegistry } from './ha-job-registry';
import { HaGroupGuard, HaJobKind } from './ha-group-guard';
import { Injectable } from '@nestjs/common';
import { HaAddNodesCleanupDto, HaAddNodesDto, HaApplyConfigDto, HaApplyConfigRollbackDto, HaAddNodesJobDto, HaAddNodesRollbackDto, HaNewNodeDto, HaSshCheckDto, HaSshNodeDto } from '@type/index';
import {
  HaReloadCmsRequest,
  HaStartDatabaseCmsRequest,
  HaStartNodeCmsRequest,
  HaStopDatabaseCmsRequest,
  HaStopNodeCmsRequest,
  HeartbeatListCmsRequest,
} from '@type/cms-request';
import {
  HaReloadCmsResponse,
  HaStartDatabaseCmsResponse,
  HaStopDatabaseCmsResponse,
  HeartbeatListCmsResponse,
} from '@type/cms-response';
import { HeartbeatListClientRequest, HeartbeatListClientResponse } from '@api-interfaces';

/**
 * POC (HA node add): CMS tasks on the host the job runs from (the master, or
 * a single server it first promotes to one). Its CMS checks ssh to each node
 * and runs the add-nodes script, which adds new slaves and replicas over ssh.
 * Linux CMS builds only.
 */
const HA_NODES_TASKS = {
  sshCheck: 'ha_check_ssh',
  addNodes: 'ha_add_nodes',
  status: 'ha_add_nodes_status',
  cancel: 'ha_add_nodes_cancel',
  applyConfig: 'ha_apply_config',
} as const;
// ha_check_ssh: a key scan, the login methods and the login, about 50 s at most (v5); under the
// browser's 60 s.
const SSH_CHECK_TIMEOUT_MS = 55_000;
// CMS's note when it has no job of that uuid (status, rollback, cleanup), and the state the screen gets for it.
const NO_SUCH_JOB = 'no such job';
const JOB_GONE = 'gone';
/** CMS has no job of that uuid: its error no_such_job, or (a CMS without the field) its note. */
const isNoSuchJob = (response: { error?: unknown; note?: unknown } | undefined) => {
  if (!response) return false;
  if (typeof response.error === 'string' && response.error) return response.error === 'no_such_job';
  return typeof response.note === 'string' && response.note.startsWith(NO_SUCH_JOB);
};
// CMS refused a plan, run, undo or cleanup before it started, for a cause on this server with its own
// fix (its job scripts changed or unsafe, its job folder not writable): as data, for the screen to say why.
const START_REFUSALS = ['script_tampered', 'script_unsafe', 'job_dir_unwritable'];

type CmsPocRequest = { task: string } & Record<string, unknown>;

@Injectable()
export class HaService extends BaseService {
  constructor(
    protected readonly hostService: HostService,
    protected readonly cmsClient: CmsHttpsClientService,
    private readonly databaseUserService: DatabaseUserService,
    private readonly jobRegistry: HaJobRegistry,
    private readonly groupGuard: HaGroupGuard
  ) {
    super(hostService, cmsClient);
  }

  /**
   * Get HA heartbeat list data.
   * CMS task: heartbeatlist.
   */
  @HandleCmsErrors()
  async heartbeatList(
    userId: string,
    hostUid: string,
    request: HeartbeatListClientRequest
  ): Promise<HeartbeatListClientResponse> {
    const cmsRequest: HeartbeatListCmsRequest = {
      task: 'heartbeatlist',
      dbmodeall: request.dbmodeall,
    };

    const response = await this.executeCmsRequest<
      HeartbeatListCmsRequest,
      HeartbeatListCmsResponse
    >(userId, hostUid, cmsRequest);

    const data = this.extractDomainData(response);
    const hadbinfolist = Array.isArray(data.hadbinfolist)
      ? data.hadbinfolist
      : (data.hadbinfolist ?? {});

    return {
      ...data,
      hadbinfolist,
      hanodelist: data.hanodelist ?? [],
    };
  }

  /**
   * `dbmodeall` 'y' also runs `cubrid changemode` for every database
   * (hadbinfolist); 'n' with no dblist gives only the nodes
   * (currentnode, currentnodestate, hanodelist), which is all a caller that
   * only needs node roles should ask for (CMS cm_job_task.cpp
   * ts_heartbeat_list, record_ha_topology_to_struct).
   */
  @HandleCmsErrors()
  async heartbeatlistInternal(
    userId: string,
    hostUid: string,
    dbmodeall: 'y' | 'n' = 'y'
  ): Promise<HeartbeatListCmsResponse> {
    const cmsRequest: HeartbeatListCmsRequest = {
      task: 'heartbeatlist',
      dbmodeall,
    };
    return this.executeCmsRequest(userId, hostUid, cmsRequest);
  }

  /**
   * CMS `ha_start` — `{ task, dbname }` + token; success envelope `task: 'ha_start'`.
   * Always one database (`cubrid heartbeat start <db>`); callers starting
   * several send them one at a time, since parallel calls race cub_master's
   * HA activation.
   */
  @HandleCmsErrors()
  async haStart(
    userId: string,
    hostUid: string,
    dbname: string
  ): Promise<HaStartDatabaseCmsResponse> {
    const cmsRequest: HaStartDatabaseCmsRequest = { task: 'ha_start', dbname };
    return this.executeAsyncCmsJobRequest<HaStartDatabaseCmsRequest, HaStartDatabaseCmsResponse>(
      userId,
      hostUid,
      cmsRequest
    );
  }

  /**
   * CMS `ha_stop` — `{ task, dbname }` + token; success envelope `task: 'ha_stop'`.
   * Always one database (`cubrid heartbeat stop <db>`) — see
   * HaStopDatabaseCmsRequest for why only haStopNode, for a whole-service
   * stop, sends it without one.
   */
  @HandleCmsErrors()
  async haStop(
    userId: string,
    hostUid: string,
    dbname: string
  ): Promise<HaStopDatabaseCmsResponse> {
    const cmsRequest: HaStopDatabaseCmsRequest = { task: 'ha_stop', dbname };
    return this.executeAsyncCmsJobRequest<HaStopDatabaseCmsRequest, HaStopDatabaseCmsResponse>(
      userId,
      hostUid,
      cmsRequest
    );
  }
  /**
   * CMS `ha_start` without a dbname (`cubrid heartbeat start`): starts
   * cub_master if needed, activates HA and brings up every `ha_db_list`
   * database. If one of them fails, the engine takes the node's HA down
   * again. Only the whole-service start sends it (its own type, so no
   * other path can leave the dbname out).
   */
  @HandleCmsErrors()
  async haStartNode(userId: string, hostUid: string): Promise<HaStartDatabaseCmsResponse> {
    const cmsRequest: HaStartNodeCmsRequest = { task: 'ha_start' };
    return this.executeAsyncCmsJobRequest<HaStartNodeCmsRequest, HaStartDatabaseCmsResponse>(userId, hostUid, cmsRequest);
  }

  /**
   * CMS `ha_stop` without a dbname (`cubrid heartbeat stop`): deactivates
   * heartbeat on the node, stopping its HA servers, copylogdb and applylogdb;
   * cub_master, CMS and non-HA databases keep running. Only the
   * whole-service stop sends it.
   */
  @HandleCmsErrors()
  async haStopNode(userId: string, hostUid: string): Promise<HaStopDatabaseCmsResponse> {
    const cmsRequest: HaStopNodeCmsRequest = { task: 'ha_stop' };
    return this.executeAsyncCmsJobRequest<HaStopNodeCmsRequest, HaStopDatabaseCmsResponse>(userId, hostUid, cmsRequest);
  }


  /**
   * CMS `ha_reload` — `{ task: 'ha_reload' }` + token; success envelope `task: 'ha_reload'`.
   */
  @HandleCmsErrors()
  async haReload(userId: string, hostUid: string): Promise<HaReloadCmsResponse> {
    const cmsRequest: HaReloadCmsRequest = {
      task: 'ha_reload',
    };
    return this.executeAsyncCmsJobRequest<HaReloadCmsRequest, HaReloadCmsResponse>(
      userId,
      hostUid,
      cmsRequest
    );
  }

  /** CMS fields of a POC call, without empty optional values. */
  private pocRequest(task: string, fields: Record<string, unknown>): CmsPocRequest {
    const request: CmsPocRequest = { task };
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && value !== null && value !== '') request[key] = value;
    }
    return request;
  }

  /** A job's state only (no log), for the group guard: the status task of its kind. */
  private jobState(userId: string, hostUid: string, uuid: string, kind: HaJobKind) {
    const fields = { uuid, offset: String(Number.MAX_SAFE_INTEGER) };
    const request = kind === 'apply-config'
      ? this.pocRequest(HA_NODES_TASKS.applyConfig, { action: 'status', ...fields })
      : this.pocRequest(HA_NODES_TASKS.status, fields);
    return this.withJobGone(userId, hostUid, uuid, kind, () => this.pocCall(userId, hostUid, request)) as Promise<{ job_status?: unknown; nodes?: unknown }>;
  }

  /**
   * A job's status when CMS has no such job (its folder deleted, or the group made again with another CMS): an
   * answer, job_status `gone`, instead of the failure, so the screen stops asking; the run is marked so in this
   * host's records and the group guard forgets it. Any other failure stays an error.
   */
  private async withJobGone(userId: string, hostUid: string, uuid: string, kind: HaJobKind, call: () => Promise<unknown>) {
    try {
      return await call();
    } catch (err) {
      if (!isNoSuchJob(err instanceof CmsError ? err.additionalData?.response : undefined)) throw err;
      this.groupGuard.forget(uuid);
      await this.markGone(userId, hostUid, uuid, kind).catch(() => undefined);
      const note = (err as CmsError).additionalData?.response?.note;
      return { uuid, job_status: JOB_GONE, phase: 'done', error: 'no_such_job', message: typeof note === 'string' ? note : '' };
    }
  }

  /**
   * A request CMS refused with one of `codes` (its `error`): an answer for the screen, { refused, error, message,
   * error_action }, instead of the failure. Any other failure stays an error.
   */
  private async withRefusal(codes: string[], call: () => Promise<unknown>) {
    try {
      return await call();
    } catch (err) {
      const response = err instanceof CmsError ? err.additionalData?.response : undefined;
      if (!response || typeof response.error !== 'string' || !codes.includes(response.error)) throw err;
      return { refused: true, error: response.error, message: response.message ?? response.note, error_action: response.error_action };
    }
  }

  /** Marks a run's record as gone (the records of its kind). */
  private markGone(userId: string, hostUid: string, uuid: string, kind: HaJobKind) {
    return this.jobRegistry.markGone(userId, hostUid, uuid, kind);
  }

  private async pocCall(userId: string, hostUid: string, request: CmsPocRequest, timeoutMs?: number) {
    const response = await this.executeCmsRequest<CmsPocRequest, Record<string, unknown>>(
      userId,
      hostUid,
      request,
      timeoutMs ? { timeoutMs } : undefined
    );
    return this.extractDomainData(response as { __EXEC_TIME?: unknown; note?: unknown; status?: unknown; task?: unknown });
  }

  /**
   * POC: ssh from this host (the master) to the new slave or a replica (CMS
   * ha_check_ssh). Without a fingerprint CMS stops before the password and
   * returns hostkey_unknown with the node's key; with the one the user
   * confirmed and the password it logs in and compares versions.
   */
  @HandleCmsErrors()
  async checkSshConnection(userId: string, hostUid: string, request: HaSshCheckDto) {
    return this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.sshCheck, {
      host: request.host,
      ssh_port: String(request.sshPort),
      os_user: request.osUser,
      os_password: request.hostKeyFingerprint ? request.osPassword : undefined,
      hostkey_sha256: request.hostKeyFingerprint,
      ip: request.ip || undefined,
    }), SSH_CHECK_TIMEOUT_MS);
  }

  /**
   * ha_add_nodes answers failure itself, with no job, when CMS could not log
   * in to every node (C3): that answer (error, message, error_action and each
   * node's result) goes to the screen as data with `login_failed`, for it to
   * show per node. Another job's lock (busy) and a START_REFUSALS code come
   * as data too. Any other failure stays an error.
   */
  private async withLoginFailure(call: () => Promise<unknown>) {
    try {
      return await call();
    } catch (err) {
      const response = err instanceof CmsError ? err.additionalData?.response : undefined;
      // Another job holds the lock (busy): as data too, with the job that holds it when CMS names it.
      const note = typeof response?.note === 'string' ? response.note : '';
      if (response && (response.error === 'busy' || note.startsWith('busy'))) {
        return {
          busy: true,
          error: 'busy',
          message: response.message ?? note,
          error_action: response.error_action,
          lock_owner: response.lock_owner,
        };
      }
      // Before the node logins (a failed login keeps its own shape below).
      if (response && !Array.isArray(response.node_checks) && START_REFUSALS.includes(response.error)) {
        return { refused: true, error: response.error, message: response.message ?? note, error_action: response.error_action };
      }
      if (!response || !Array.isArray(response.node_checks)) throw err;
      return {
        login_failed: true,
        error: response.error ?? response.note,
        message: response.message,
        error_action: response.error_action,
        node_checks: response.node_checks,
      };
    }
  }

  /** A node as ha_check_ssh and ha_add_nodes take it; the log hides os_password at any depth. */
  private nodeFields(n: HaSshNodeDto) {
    return {
      host: n.host,
      ssh_port: String(n.sshPort),
      os_user: n.osUser,
      os_password: n.osPassword,
      hostkey_sha256: n.hostKeyFingerprint,
      ip: n.ip || undefined,
    };
  }

  private newNodeFields(n: HaNewNodeDto) {
    return { role: n.role, ...this.nodeFields(n) };
  }

  /**
   * The logins of the databases the user is logged in to now, for CMS to look
   * for tables without a primary key. A database with only a saved login (not
   * logged in, or logged out) is left out: nothing is read from it.
   */
  private async liveDbAccounts(userId: string, hostUid: string, dbNames: string[] = []) {
    if (dbNames.length === 0) return undefined;
    const host = await this.hostService.findHostInternal(userId, hostUid);
    const accounts = dbNames
      .filter((db) => this.databaseUserService.isDbLoginActive(userId, hostUid, db, host.token))
      .map((db) => ({ db, profile: host.dbProfiles?.[db] }))
      .filter(({ profile }) => profile && !profile.loggedOut && profile.id)
      .map(({ db, profile }) => ({ db, user: profile.id, password: profile.password ?? '' }));
    return accounts.length > 0 ? accounts : undefined;
  }

  /**
   * POC: starts a job (CMS ha_add_nodes): `plan` checks every node and writes
   * what run would do, changing nothing; `run` adds the new nodes. Returns its
   * uuid; the result comes through status. The restart confirmations go only
   * with run.
   */
  @HandleCmsErrors()
  async addNodes(userId: string, hostUid: string, request: HaAddNodesDto) {
    const run = request.action === 'run';
    const yes = (on?: boolean) => (run && on ? 'yes' : undefined);
    const promoting = (request.dbNames?.length ?? 0) > 0;
    // Another job on this group (this host, or one of these nodes) first: refused as data, with that job.
    const nodeNames = [...request.newNodes, ...request.existingNodes].map((n) => n.host);
    const busy = await this.groupGuard.check(userId, hostUid, nodeNames, (u, h, id, kind) => this.jobState(u, h, id, kind));
    if (busy) return busy;
    const accounts = run ? undefined : await this.liveDbAccounts(userId, hostUid, request.checkDbNames);
    const res = await this.withLoginFailure(() => this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.addNodes, {
      action: request.action,
      new_nodes: request.newNodes.map((n) => this.newNodeFields(n)),
      existing_nodes: request.existingNodes.map((n) => this.nodeFields(n)),
      db_names: promoting ? request.dbNames.join(',') : undefined,
      confirm_master_restart: yes(request.confirmMasterRestart),
      confirm_other_db_restart: yes(request.confirmOtherDbRestart),
      confirm_new_node_db_restart: yes(request.confirmNewNodeDbRestart),
      confirm_full_restart: yes(request.confirmFullRestart),
      restart_later: request.restartLater ? 'yes' : undefined,
      auto_rollback: request.autoRollback ? 'yes' : 'no',
      clear_stale_locks: yes(request.clearStaleLocks),
      take_over_lost_owner: yes(request.takeOverLostOwner),
      // An earlier node's records removed (agreed), with the dba passwords for it: run only, never kept.
      confirm_old_records_removal: yes(request.confirmOldRecordsRemoval),
      dba_passwords: run && request.confirmOldRecordsRemoval && request.dbaPasswords?.length
        ? request.dbaPasswords.map((p) => ({ db: p.db, password: p.password }))
        : undefined,
      service_heartbeat: request.serviceHeartbeat === undefined ? undefined : (request.serviceHeartbeat ? 'yes' : 'no'),
      rollback_convert: promoting ? (request.rollbackConvert ? 'yes' : 'no') : undefined,
      start_ha: request.startHa === false ? 'no' : 'yes',
      name_resolution: request.nameResolution,
      hosts_entries: request.hostsEntries?.length ? request.hostsEntries.map((e) => ({ name: e.name, ip: e.ip })) : undefined,
      transfer_limit_mb_per_sec: request.transferLimitMbPerSec === undefined ? undefined : String(request.transferLimitMbPerSec),
      db_accounts: accounts,
    })));
    if ((res as { busy?: unknown })?.busy) return this.withOwnerHost(userId, hostUid, res as Record<string, unknown>, true);
    // A run is kept (without passwords) so it can be found again after the browser closed.
    const uuid = (res as { uuid?: unknown })?.uuid;
    if (run && typeof uuid === 'string' && uuid) {
      const reach = (n: HaSshNodeDto): HaJobNode => ({ host: n.host, sshPort: n.sshPort, osUser: n.osUser, hostKeyFingerprint: n.hostKeyFingerprint, ...(n.ip ? { ip: n.ip } : {}) });
      await this.jobRegistry.add(userId, hostUid, {
        uuid,
        action: 'run',
        startedAt: new Date().toISOString(),
        newNodes: request.newNodes.map((n) => ({ role: n.role, ...reach(n) })),
        existingNodes: request.existingNodes.map(reach),
      });
      this.groupGuard.started(userId, hostUid, 'add-nodes', uuid, nodeNames);
    }
    return res;
  }

  /** POC: the runs started on this host (newest first), each with its nodes' logins but no password. */
  async addNodesJobs(userId: string, hostUid: string) {
    return this.jobRegistry.list(userId, hostUid);
  }

  /** POC: a job's state, its steps, the plan and the log after `offset` (CMS ha_add_nodes_status). */
  @HandleCmsErrors()
  async addNodesStatus(userId: string, hostUid: string, request: HaAddNodesJobDto) {
    const res = await this.withJobGone(userId, hostUid, request.uuid, 'add-nodes', () => this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.status, {
      uuid: request.uuid,
      offset: String(request.offset ?? 0),
    })));
    return this.withOwnerHost(userId, hostUid, res as Record<string, unknown>, false);
  }

  /**
   * POC: the jobs of this host's CMS that hold the HA lock (CMS ha_add_nodes, action jobs; both kinds of job),
   * the HA group lock line on it (a job of this or another node) and its local lock line. The group lock's
   * job gets its NCA host when it is known here.
   */
  @HandleCmsErrors()
  async heldJobs(userId: string, hostUid: string) {
    const res = (await this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.addNodes, { action: 'jobs' }))) as Record<string, unknown>;
    const lock = res?.group_lock as { uuid?: unknown } | undefined;
    if (lock && typeof lock === 'object' && typeof lock.uuid === 'string' && lock.uuid) {
      const owner = await this.groupGuard.hostOf(userId, lock.uuid);
      if (owner) res.group_lock = { ...lock, hostUid: owner };
    }
    return res;
  }

  /**
   * The job that holds the lock (lock_owner, on a busy answer or a job's status) with its NCA host: a job this
   * server knows by its uuid, or (`local`: CMS's own lock refused the request) the host asked.
   */
  private async withOwnerHost(userId: string, hostUid: string, res: Record<string, unknown>, local: boolean) {
    // lock_owner: the job's own (or the start's) refusing job; rollback_lock_owner: the one that refused its rollback.
    let out = res;
    for (const field of ['lock_owner', 'rollback_lock_owner']) {
      const owner = res?.[field] as { uuid?: unknown; hostUid?: unknown } | undefined;
      if (!owner || typeof owner !== 'object' || owner.hostUid) continue;
      const known = typeof owner.uuid === 'string' && owner.uuid ? await this.groupGuard.hostOf(userId, owner.uuid) : undefined;
      const found = known ?? (local ? hostUid : undefined);
      if (found) out = { ...out, [field]: { ...owner, hostUid: found } };
    }
    return out;
  }

  /**
   * POC: cancels the running job; with auto_rollback the script then undoes what it changed (CMS ha_add_nodes_cancel).
   * Refused (as data) when it has ended (job_not_running) or the cancel could not be sent (cancel_failed).
   */
  @HandleCmsErrors()
  async cancelAddNodes(userId: string, hostUid: string, request: HaAddNodesJobDto) {
    return this.withJobGone(userId, hostUid, request.uuid, 'add-nodes', () => this.withRefusal(['job_not_running', 'cancel_failed'], () => (
      this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.cancel, { uuid: request.uuid }))
    )));
  }

  /**
   * POC: lets go of a stopped job's HA lock on this host (CMS action force_unlock, either kind), after the user
   * brought HA back by hand: the job ends force_unlocked, nothing of it undone; its group lock lines on the other
   * nodes come as stale_locks with the next plan. The screen's confirm window is the confirmation CMS asks.
   * Refused (as data) while the job runs.
   */
  @HandleCmsErrors()
  async forceUnlock(userId: string, hostUid: string, request: HaAddNodesJobDto, kind: HaJobKind) {
    const task = kind === 'apply-config' ? 'ha_apply_config' : HA_NODES_TASKS.addNodes;
    const res = await this.withJobGone(userId, hostUid, request.uuid, kind, () => this.withRefusal(['job_running', 'confirm_required'], () => (
      this.pocCall(userId, hostUid, this.pocRequest(task, { action: 'force_unlock', uuid: request.uuid, confirm: 'yes' }))
    )));
    if ((res as { job_status?: unknown })?.job_status === 'force_unlocked') this.groupGuard.forget(request.uuid);
    return res;
  }

  /** POC: undoes what an interrupted job changed, from its undo record (CMS ha_add_nodes, action rollback, same uuid). */
  @HandleCmsErrors()
  async rollbackAddNodes(userId: string, hostUid: string, request: HaAddNodesRollbackDto) {
    // A node left out that still answers on the network is refused (abandon_node_alive), as data.
    return this.withJobGone(userId, hostUid, request.uuid, 'add-nodes', () => this.withRefusal(['abandon_node_alive'], () => (
      this.withLoginFailure(() => this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.addNodes, {
        action: 'rollback',
        uuid: request.uuid,
        new_nodes: request.newNodes.map((n) => this.newNodeFields(n)),
        existing_nodes: request.existingNodes.map((n) => this.nodeFields(n)),
        abandon_nodes: request.abandonNodes?.length ? request.abandonNodes : undefined,
        // Agreed again for each undo: CMS does not keep the run's agreement for it.
        take_over_lost_owner: request.takeOverLostOwner ? 'yes' : undefined,
      })))
    )));
  }

  /** POC: deletes the old database folders a successful job moved aside on the new nodes (CMS ha_add_nodes, action cleanup). */
  @HandleCmsErrors()
  async cleanupAddNodes(userId: string, hostUid: string, request: HaAddNodesCleanupDto) {
    return this.withJobGone(userId, hostUid, request.uuid, 'add-nodes', () => this.withLoginFailure(() => this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.addNodes, {
      action: 'cleanup',
      uuid: request.uuid,
      new_nodes: request.newNodes.map((n) => this.newNodeFields(n)),
    }))));
  }

  /**
   * POC: applies the HA settings saved on a running group (CMS ha_apply_config, the same job form as
   * ha_add_nodes): `plan` says what each changed key needs, `run` does it. The restart confirmations go only
   * with run; restart_later (apply nothing, leave the restarts) too.
   */
  @HandleCmsErrors()
  async applyConfig(userId: string, hostUid: string, request: HaApplyConfigDto) {
    const run = request.action === 'run';
    const yes = (on?: boolean) => (run && on ? 'yes' : undefined);
    const num = (n?: number) => (n === undefined ? undefined : String(n));
    // Another job on this group (this host, or one of these nodes) first: refused as data, with that job.
    const nodeNames = request.existingNodes.map((n) => n.host);
    const busy = await this.groupGuard.check(userId, hostUid, nodeNames, (u, h, id, kind) => this.jobState(u, h, id, kind));
    if (busy) return busy;
    const res = await this.withLoginFailure(() => this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.applyConfig, {
      action: request.action,
      existing_nodes: request.existingNodes.map((n) => this.nodeFields(n)),
      db_names: request.dbNames?.length ? request.dbNames.join(',') : undefined,
      changed_keys: request.changedKeys?.length ? request.changedKeys.map((k) => ({ host: k.host, file: k.file, key: k.key })) : undefined,
      master_active_idle_sec: num(request.masterActiveIdleSec),
      repl_verify_sec: num(request.replVerifySec),
      confirm_node_restart: yes(request.confirmNodeRestart),
      confirm_full_restart: yes(request.confirmFullRestart),
      // Later goes with the plan too, so that its order is the run's (nothing restarts, the restarts are recorded).
      restart_later: request.restartLater ? 'yes' : undefined,
      clear_stale_locks: yes(request.clearStaleLocks),
      take_over_lost_owner: yes(request.takeOverLostOwner),
      auto_rollback: request.autoRollback ? 'yes' : 'no',
    })));
    if ((res as { busy?: unknown })?.busy) return this.withOwnerHost(userId, hostUid, res as Record<string, unknown>, true);
    // A run is kept (without passwords) so it can be found again after the browser closed, apart from node add runs.
    const uuid = (res as { uuid?: unknown })?.uuid;
    if (run && typeof uuid === 'string' && uuid) {
      await this.jobRegistry.add(userId, hostUid, {
        uuid,
        action: 'run',
        startedAt: new Date().toISOString(),
        newNodes: [],
        existingNodes: request.existingNodes.map((n) => ({ host: n.host, sshPort: n.sshPort, osUser: n.osUser, hostKeyFingerprint: n.hostKeyFingerprint, ...(n.ip ? { ip: n.ip } : {}) })),
      }, 'apply-config');
      this.groupGuard.started(userId, hostUid, 'apply-config', uuid, nodeNames);
    }
    return res;
  }

  /** POC: the HA settings apply runs started on this host (newest first), with the nodes' logins but no password. */
  async applyConfigJobs(userId: string, hostUid: string) {
    return this.jobRegistry.list(userId, hostUid, 'apply-config');
  }

  /** POC: an apply job's state, its steps, the plan and the log after `offset` (ha_apply_config, action status). */
  @HandleCmsErrors()
  async applyConfigStatus(userId: string, hostUid: string, request: HaAddNodesJobDto) {
    const res = await this.withJobGone(userId, hostUid, request.uuid, 'apply-config', () => this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.applyConfig, {
      action: 'status',
      uuid: request.uuid,
      offset: String(request.offset ?? 0),
    })));
    return this.withOwnerHost(userId, hostUid, res as Record<string, unknown>, false);
  }

  /** POC: cancels the running apply job (ha_apply_config, action cancel). */
  @HandleCmsErrors()
  async cancelApplyConfig(userId: string, hostUid: string, request: HaAddNodesJobDto) {
    return this.withJobGone(userId, hostUid, request.uuid, 'apply-config', () => this.withRefusal(['job_not_running', 'cancel_failed'], () => (
      this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.applyConfig, { action: 'cancel', uuid: request.uuid }))
    )));
  }

  /** POC: undoes what a stopped apply job changed (ha_apply_config, action rollback, same uuid). */
  @HandleCmsErrors()
  async rollbackApplyConfig(userId: string, hostUid: string, request: HaApplyConfigRollbackDto) {
    return this.withJobGone(userId, hostUid, request.uuid, 'apply-config', () => this.withRefusal(['abandon_node_alive'], () => (
      this.withLoginFailure(() => this.pocCall(userId, hostUid, this.pocRequest(HA_NODES_TASKS.applyConfig, {
        action: 'rollback',
        uuid: request.uuid,
        existing_nodes: request.existingNodes.map((n) => this.nodeFields(n)),
        abandon_nodes: request.abandonNodes?.length ? request.abandonNodes : undefined,
        // Agreed again for each undo: CMS does not keep the run's agreement for it.
        take_over_lost_owner: request.takeOverLostOwner ? 'yes' : undefined,
      })))
    )));
  }
}
