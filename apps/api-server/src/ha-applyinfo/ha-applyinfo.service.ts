import { Injectable } from '@nestjs/common';
import { CmsHttpsClientService } from '@cms-https-client/cms-https-client.service';
import { BaseService, HandleCmsErrors } from '@common';
import { HostService } from '@host';
import { DatabaseUserService } from '@database/user/database-user.service';
import { HaApplyInfoAllDto, HaApplyInfoOneDto } from './ha-applyinfo.dto';

// CMS runs the pairs in parallel within 40 s (design 5.3); the browser waits 60 s.
const APPLYINFO_TIMEOUT_MS = 55_000;

type CmsRequest = { task: string } & Record<string, unknown>;

/**
 * POC (HA applyinfo): HA copy and apply state (cubrid applyinfo -v) of this
 * host's HA databases against each peer node, from CMS. Only the databases
 * the user is logged in to now are asked for; the others come back as
 * not_logged_in and nothing is read from them.
 */
@Injectable()
export class HaApplyInfoService extends BaseService {
  constructor(
    protected readonly hostService: HostService,
    protected readonly cmsClient: CmsHttpsClientService,
    private readonly databaseUserService: DatabaseUserService
  ) {
    super(hostService, cmsClient);
  }

  private async splitByLogin(userId: string, hostUid: string, dbNames: string[]) {
    const host = await this.hostService.findHostInternal(userId, hostUid);
    const live = dbNames.filter((db) => this.databaseUserService.isDbLoginActive(userId, hostUid, db, host.token));
    return { live, notLoggedIn: dbNames.filter((db) => !live.includes(db)) };
  }

  private async call(userId: string, hostUid: string, request: CmsRequest) {
    const response = await this.executeCmsRequest<CmsRequest, Record<string, unknown>>(userId, hostUid, request, { timeoutMs: APPLYINFO_TIMEOUT_MS });
    return this.extractDomainData(response as { __EXEC_TIME?: unknown; note?: unknown; status?: unknown; task?: unknown });
  }

  /** Every peer of each database the user is logged in to (CMS ha_applyinfo_all). */
  @HandleCmsErrors()
  async applyInfoAll(userId: string, hostUid: string, request: HaApplyInfoAllDto) {
    const { live, notLoggedIn } = await this.splitByLogin(userId, hostUid, request.dbNames);
    if (live.length === 0) return { databases: [], not_logged_in: notLoggedIn };
    const data = await this.call(userId, hostUid, {
      task: 'ha_applyinfo_all',
      dblist: live.join(','),
      include_replica_peers: request.includeReplicaPeers ? 'yes' : 'no',
      raw: 'yes',
    });
    return { ...(data as Record<string, unknown>), not_logged_in: notLoggedIn };
  }

  /** One database against one peer (CMS ha_applyinfo); only when logged in to that database. */
  @HandleCmsErrors()
  async applyInfoOne(userId: string, hostUid: string, request: HaApplyInfoOneDto) {
    const { live } = await this.splitByLogin(userId, hostUid, [request.dbName]);
    if (live.length === 0) return { not_logged_in: [request.dbName] };
    return this.call(userId, hostUid, { task: 'ha_applyinfo', dbname: request.dbName, node: request.node, raw: 'yes' });
  }
}
