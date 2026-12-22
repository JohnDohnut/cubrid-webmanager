/** CMS authority bits (cm_job_task.h AU_DBC ... AU_VAR); a task needs any one of its bits. */
export type CmsAuthorityBits = {
  dbc: boolean;
  dbo: boolean;
  brk: boolean;
  mon: boolean;
  job: boolean;
  var: boolean;
};

/**
 * The authority of the CMS account a host is connected with. `admin` may run
 * every task. `bits` is null when they are not known: an account saved only
 * the old way (CMS reads its three fields by version), or a list the account
 * may not read.
 */
export type CmsOwnAuthorityResponse = {
  admin: boolean;
  bits: CmsAuthorityBits | null;
};
