import { BaseCmsRequest } from './base-cms-request';

/** CMS authority bits of a CMS user, each 'yes' or 'no' (cm_job_task.h AU_DBC ... AU_VAR). */
export type CmsAuthorityList = {
  dbc: 'yes' | 'no';
  dbo: 'yes' | 'no';
  brk: 'yes' | 'no';
  mon: 'yes' | 'no';
  job: 'yes' | 'no';
  var: 'yes' | 'no';
};

/**
 * CMS request for adding a CMS user with authority bits.
 * Task: adddbmtuser_new. CMS refuses it when every bit is 'no'.
 */
export type AddDbmtUserNewCmsRequest = BaseCmsRequest & {
  task: 'adddbmtuser_new';
  targetid: string;
  password: string;
  /** DB login list; required by CMS, may be empty. */
  dbauth: unknown[];
  authoritylist: CmsAuthorityList;
};

/**
 * CMS request for replacing a CMS user's authority bits.
 * Task: updatedbmtuser_new. It rewrites all of the user's authority entries,
 * so the old casauth, dbcreate and statusmonitorauth entries are gone until
 * updatedbmtuser writes them again.
 */
export type UpdateDbmtUserNewCmsRequest = BaseCmsRequest & {
  task: 'updatedbmtuser_new';
  targetid: string;
  authoritylist: CmsAuthorityList;
};

/** CMS request for the users with their authority bits. Task: getdbmtuserinfo_new (DBC or DBO). */
export type GetDbmtUserInfoNewCmsRequest = BaseCmsRequest & {
  task: 'getdbmtuserinfo_new';
};
