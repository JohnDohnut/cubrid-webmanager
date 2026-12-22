import { CmsAuthorityBits, CmsOwnAuthorityResponse } from '@api-interfaces';

const BITS: [keyof CmsAuthorityBits, number][] = [
  ['dbc', 1],
  ['dbo', 2],
  ['brk', 4],
  ['mon', 8],
  ['job', 16],
  ['var', 32],
];

export const UNKNOWN_AUTHORITY: CmsOwnAuthorityResponse = { admin: false, bits: null };

/**
 * The account's authority from a getdbmtuserinfo_new answer:
 * `userlist: [{ user: [{ '@id', user_auth, authority_list }] }]`. `user_auth`
 * is "admin", the bits as a number, or empty for an account saved only the
 * old way (as CMS 11.4.5 answers for such an account).
 */
export function ownAuthorityOf(response: { userlist?: unknown }, accountId: string): CmsOwnAuthorityResponse {
  const groups = Array.isArray(response?.userlist) ? response.userlist : [];
  const users = groups.flatMap((g: { user?: unknown }) => (Array.isArray(g?.user) ? g.user : [g]));
  const me = users.find((u: Record<string, unknown>) => u && (u['@id'] ?? u.id) === accountId) as
    | Record<string, unknown>
    | undefined;
  if (!me) return UNKNOWN_AUTHORITY;
  const userAuth = String(me.user_auth ?? '').trim();
  if (userAuth === 'admin') return { admin: true, bits: null };
  if (!/^\d+$/.test(userAuth)) return UNKNOWN_AUTHORITY;
  const value = Number(userAuth);
  // No bit: CMS 11.0 to 11.4 then allow every task, 11.5 none.
  if (value === 0) return UNKNOWN_AUTHORITY;
  const bits = Object.fromEntries(BITS.map(([name, bit]) => [name, (value & bit) !== 0])) as CmsAuthorityBits;
  return { admin: false, bits };
}
