// POC (HA node add): while a run goes on, the app may read but not change
// anything on any host (the run restarts servers and rewrites HA settings on
// nodes the app cannot map to its hosts). apiClient refuses the requests that
// change something; reads go through. Most reads are GET; the few POST reads
// are listed here, so a request not listed is refused (a new route is
// refused until it is added here).

let lock = null; // { hostUid, uuid } or null

export const setHaRunLock = (running) => {
  lock = running ? { hostUid: running.hostUid, uuid: running.uuid } : null;
};

export const haRunLock = () => lock;

const HOST = '[^/]+';
const ALLOWED_WHILE_RUNNING = [
  // The app's own session and settings.
  /^auth\//,
  /^user\/preferences$/,
  /^cms-auth\/test$/,
  // A host's login again (reconnect), with its saved settings or changed ones.
  new RegExp(`^${HOST}/cms-auth/(login|connect|test)$`),
  // Database login and logout (the app's session only).
  new RegExp(`^${HOST}/database/users/(login|login-with-profile|logout)/${HOST}$`),
  new RegExp(`^${HOST}/database/users/verify$`),
  // Reads sent as POST.
  new RegExp(`^${HOST}/database/(class-info|lock|transaction-info)/${HOST}$`),
  new RegExp(`^${HOST}/database/(auto-backup-db-err-log|auto-exec-query-err-log)$`),
  new RegExp(`^${HOST}/broker/status/bulk$`),
  new RegExp(`^${HOST}/log/(view|snapshot)$`),
  new RegExp(`^${HOST}/file/checkfile$`),
  new RegExp(`^${HOST}/ha/heartbeat-list$`),
  new RegExp(`^${HOST}/cms-config/stat-dump/${HOST}/watcher/(start|stop)$`),
  // The run's own requests (not a second start).
  new RegExp(`^${HOST}/ha/add-nodes/(check-connection|jobs|status|cancel|rollback|cleanup)$`),
];

const pathOf = (url) => (url || '')
  .replace(/^https?:\/\/[^/]+/i, '')
  .split(/[?#]/)[0]
  .replace(/^\/+/, '')
  .replace(/^api\//i, '');

/** Whether this request may go out while a run goes on: reads, and the listed POSTs. */
export const allowedWhileRunning = (method, url) => {
  const m = (method || 'get').toLowerCase();
  if (m === 'get' || m === 'head' || m === 'options') return true;
  const path = pathOf(url);
  return ALLOWED_WHILE_RUNNING.some((re) => re.test(path));
};
