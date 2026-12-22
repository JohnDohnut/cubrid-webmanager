// Whether CMS would run a task for the account a host is connected with,
// from that account's authority (GET /:hostUid/cms-user/own-authority:
// { admin, bits }). CMS runs a task when the account has any one of the
// task's bits. False only when CMS is known to refuse: an unread or
// old-style account (bits null) is left to CMS.
export function cmsMayRun(authority, taskBits) {
  if (!authority || authority.admin || !authority.bits) return true;
  return taskBits.some((bit) => authority.bits[bit] === true);
}

// createdb, deletedb, renamedb and copydb need DB creation (AU_DBC) on
// CMS 11.0 to 11.5 (cm_server_util.cpp task table).
export const DB_CREATE_TASK_BITS = ['dbc'];
