import {
  AddDbmtUserNewCmsRequest,
  CmsAuthorityList,
  UpdateDbmtUserCmsRequest,
  UpdateDbmtUserNewCmsRequest,
} from '@type/cms-request';
import { UpdateDbmtUserCmsResponse } from '@type/cms-response';
import { CmsError } from '@error/cms/cms-error';
import { CmsErrorCode } from '@error/cms/cms-error-code';
import { CMS_ADMIN_ID } from './cms-admin';

/**
 * `reason` of a failed add whose first step made the account: saving again
 * should send only the permissions (an update), not add it again.
 */
export const PERMISSIONS_NOT_SAVED = 'PERMISSIONS_NOT_SAVED';

type CmsUserAuthFields = { casauth: string; dbcreate: string; statusmonitorauth: string };
type SendCms = <TRequest extends { task: string }, TResponse>(request: TRequest) => Promise<TResponse>;

/**
 * The authority bits for the screen's three fields. A field gives its bit
 * only as admin ("monitor" and "none" give none, as in CMS 11.5's own
 * reading of an old-style account); DB operation and jobs stay allowed and
 * var is never set, so an account keeps what an old-style account had on
 * CMS 11.5. CMS 11.0 to 11.4 allow every task to an old-style account and
 * check only these bits once they are written.
 */
export function authorityListOf(fields: CmsUserAuthFields): CmsAuthorityList {
  const bit = (value: string) => (value === 'admin' ? 'yes' : 'no');
  return {
    dbc: bit(fields.dbcreate),
    dbo: 'yes',
    brk: bit(fields.casauth),
    mon: bit(fields.statusmonitorauth),
    job: 'yes',
    var: 'no',
  };
}

const oldStyleUpdate = (targetid: string, dbauth: unknown[], fields: CmsUserAuthFields): UpdateDbmtUserCmsRequest => ({
  task: 'updatedbmtuser',
  targetid,
  dbauth,
  casauth: fields.casauth,
  dbcreate: fields.dbcreate,
  statusmonitorauth: fields.statusmonitorauth,
});

/**
 * Adds a CMS user with both kinds of entries: the authority bits CMS checks
 * (adddbmtuser_new), then the three old fields that the old-style user info
 * and CUBRID Manager read (updatedbmtuser). Returns the second response.
 */
export async function addCmsUserBoth(
  send: SendCms,
  request: CmsUserAuthFields & { targetid: string; password: string }
): Promise<UpdateDbmtUserCmsResponse> {
  await send<AddDbmtUserNewCmsRequest, unknown>({
    task: 'adddbmtuser_new',
    targetid: request.targetid,
    password: request.password,
    dbauth: [],
    authoritylist: authorityListOf(request),
  });
  try {
    return await send<UpdateDbmtUserCmsRequest, UpdateDbmtUserCmsResponse>(oldStyleUpdate(request.targetid, [], request));
  } catch (err) {
    if (!(err instanceof CmsError)) throw err;
    throw new CmsError('CMS', err.code as CmsErrorCode, { ...err.additionalData, reason: PERMISSIONS_NOT_SAVED }, err);
  }
}

/**
 * Saves a CMS user's fields in the same two steps, bits first: updatedbmtuser_new
 * drops the old fields, and CMS 11.0 to 11.4 do not carry an old-style change
 * into the bits. The admin account keeps its admin bit and gets only the
 * old-style update.
 */
export async function updateCmsUserBoth(
  send: SendCms,
  request: CmsUserAuthFields & { targetid: string; dbauth?: unknown[] }
): Promise<UpdateDbmtUserCmsResponse> {
  if (request.targetid !== CMS_ADMIN_ID) {
    await send<UpdateDbmtUserNewCmsRequest, unknown>({
      task: 'updatedbmtuser_new',
      targetid: request.targetid,
      authoritylist: authorityListOf(request),
    });
  }
  return send<UpdateDbmtUserCmsRequest, UpdateDbmtUserCmsResponse>(
    oldStyleUpdate(request.targetid, request.dbauth ?? [], request)
  );
}
