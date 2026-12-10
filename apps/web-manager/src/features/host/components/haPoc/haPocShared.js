// POC (HA slave add): pieces shared by the wizard's connection checks and its progress view.

export const STATE_STYLE = {
  ok: 'text-emerald-600',
  running: 'text-amber-500',
  success: 'text-emerald-600',
  done: 'text-emerald-600',
  fail: 'text-rose-500',
  failure: 'text-rose-500',
  failed: 'text-rose-500',
  rollback_failed: 'text-rose-500',
  rollback_blocked: 'text-rose-500',
  interrupted: 'text-rose-500',
  cancelled: 'text-slate-500',
  skipped: 'text-slate-400',
  rolled_back: 'text-slate-500',
  pending: 'text-slate-400',
};

// How a job ends (ha_add_nodes_status job_status): done, or failed / cancelled and undone (or not
// entirely), or stopped: its script gone mid-way (interrupted), or a command that did not answer so
// nothing was undone on top of it (rollback_blocked); those two are undone on request. CMS itself
// answers failure (error not_started) for a job whose script never wrote its first state.
// The script writes running while it works (an undo too) and one of these when it ends (finish in
// ha_add_nodes.sh); CMS adds interrupted and failure (ext_ha_add_nodes_status).
export const TERMINAL_JOB_STATES = new Set(['success', 'fail', 'failure', 'cancelled', 'interrupted', 'rolled_back', 'rollback_failed', 'rollback_blocked']);
export const UNDO_ON_REQUEST = new Set(['interrupted', 'rollback_blocked']);
// The screen stopped following the job (its state could not be read); CMS may still run it.
export const NOT_WATCHED = 'not_watched';
// Polls failed in a row before the screen says so (one a second).
export const POLL_FAILURE_NOTICE = 5;

/**
 * A plan check's failure split by path where CMS lists them ("<node> cannot
 * write: <path> (<why>) <path> (<why>) ..."): [{ path, why }], or null when
 * the text has another form (it is then shown as it is).
 */
export function pathProblems(detail) {
  const text = String(detail ?? '');
  const at = text.indexOf('cannot write:');
  if (at < 0) return null;
  const found = [...text.slice(at + 'cannot write:'.length).matchAll(/(\/\S+) \(([^)]*)\)/g)].map((m) => ({ path: m[1], why: m[2] }));
  return found.length > 0 ? found : null;
}

/**
 * Undoing (undo, the passwords asked again for it, removing the old databases
 * kept aside) is out of the POC: the screens show where a run stopped and what
 * it changed instead. Off here; the code stays.
 */
export const POC_RECOVERY = false;

/** A run that ended without success: failed, cancelled, stopped, or after an undo. */
export const ENDED_UNWELL = new Set(['fail', 'failure', 'cancelled', 'interrupted', 'rolled_back', 'rollback_failed', 'rollback_blocked']);

/** The steps that promote a single server to an HA master (the convert_* ids). */
export const isPromoteStep = (step) => String(step?.id ?? '').startsWith('convert_');

/** The full restart's steps (the full_* ids): stop every node, then start from the old master. */
export const isFullRestartStep = (step) => String(step?.id ?? '').startsWith('full_');

// The full restart's phases in order, by step id.
const FULL_PHASE_OF = {
  full_stop: 'stop',
  full_start_master: 'masterStart',
  full_start_new: 'masterStart',
  full_wait_master: 'waitActive',
  full_start_existing: 'restStart',
  full_rest: 'restStart',
};
export const FULL_PHASES = ['stop', 'masterStart', 'waitActive', 'restStart'];

/**
 * A job's full restart as its phases with a state each, or [] when the job has none: failed when one of
 * its steps failed, done (or rolled_back) when all are, running when one runs or some are done, else pending.
 */
export function fullRestartPhases(steps) {
  const full = (Array.isArray(steps) ? steps : []).filter(isFullRestartStep);
  if (full.length === 0) return [];
  return FULL_PHASES.map((phase) => {
    const states = full.filter((step) => FULL_PHASE_OF[step.id] === phase).map((step) => step.state);
    let state = 'pending';
    if (states.some((st) => st === 'failed')) state = 'failed';
    else if (states.length > 0 && states.every((st) => st === 'done')) state = 'done';
    else if (states.length > 0 && states.every((st) => st === 'rolled_back')) state = 'rolled_back';
    else if (states.some((st) => st === 'running' || st === 'done')) state = 'running';
    return { phase, state };
  });
}

/**
 * Whether the job still needs polling (and holds the app's changes back): only while CMS says
 * running (an undo is running too). Any other state, known or not, ends it, so a state this
 * screen does not know never keeps the lock.
 */
/**
 * What a run's automatic undo did, from its status (undone: yes | partly | no), or null: while it runs,
 * for an undo asked afterwards (action rollback), or without the field. yes: undone (fail, cancelled);
 * blocked: the undo stopped on a command that may still run (rollback_blocked); failed: some changes
 * were not undone (rollback_failed); partly: undone, but a node does not run HA again; stalled: the old
 * master did not become active, which is never undone by itself; no: not undone, the changes stay.
 */
export function undoneResult(job) {
  if (!job || isJobLive(job) || job.action === 'rollback') return null;
  if (job.undone === 'partly') return 'partly';
  if (job.undone === 'yes') {
    if (job.job_status === 'rollback_blocked') return 'blocked';
    return job.job_status === 'rollback_failed' ? 'failed' : 'yes';
  }
  if (job.undone === 'no') return job.error === 'master_start_stalled' ? 'stalled' : 'no';
  return null;
}

export const isJobLive = (job) => Boolean(job?.uuid) && job?.job_status === 'running';

export function errorText(err) {
  return err?.response?.data?.message || err?.message || String(err);
}

let nextNodeId = 1;
/** One node reached over ssh: its inputs, ha_check_ssh's answer, and whether its key was confirmed. */
export const newSshNode = (host = '') => ({
  id: nextNodeId++,
  // ip: optional; CMS then logs in there (the node's name stays host).
  ssh: { host, sshPort: '22', osUser: '', osPassword: '', ip: '' },
  check: null, // { result, message, hostkey_sha256, remote_hostname, ... } | { error }
  checking: false,
  accepted: false,
});

/** The connection-check request body for a node (no password, no key), with its address when one is given. */
export const sshTarget = (ssh) => {
  const ip = (ssh.ip ?? '').trim();
  return { host: ssh.host.trim(), sshPort: Number(ssh.sshPort) || 22, osUser: ssh.osUser.trim(), ...(ip ? { ip } : {}) };
};

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
/** An IPv4 address in dotted form, as CMS takes it. */
export const isIpv4 = (text) => IPV4.test(String(text ?? '').trim());

/** A node's address is left out or is an IPv4 address. */
export const nodeIpOk = (node) => !(node.ssh.ip ?? '').trim() || isIpv4(node.ssh.ip);

/** Checked over ssh with the confirmed key: the only state that lets the setup start. */
export const isSshConfirmed = (node) => node.accepted
  && node.check?.result === 'ok'
  && Boolean(node.check?.hostkey_sha256)
  && Boolean(node.ssh.osPassword);

/**
 * The plan's warning lines without the ones its tables already show (the differences from this
 * server, the master's archive check, the host name problems): CMS writes each of those also as a
 * line, in the form rebuilt here. A line in another form stays.
 */
export const warningsBesideTables = (plan) => {
  const notSet = (v) => v || 'not set';
  const shown = new Set([
    ...(plan.env_diffs ?? []).map((d) => `${d.host}: ${d.key} differs from this server (there: ${notSet(d.value)}; here: ${notSet(d.local_value)})`),
    ...(plan.ha_param_diffs ?? []).map((d) => `${d.host}: cubrid_ha.conf ${d.key} differs from this server (there: ${notSet(d.value)}; here: ${notSet(d.local_value)})`),
    ...(plan.archive_check?.databases ?? []).filter((a) => a.status === 'warn').map((a) => `${a.db} on ${plan.archive_check.master}: ${a.message}`),
    ...(plan.hosts_table ?? []).filter((h) => h.problem).map((h) => `${h.name}: ${h.message}`),
  ]);
  return (Array.isArray(plan.warnings) ? plan.warnings : []).filter((text) => !shown.has(text));
};
