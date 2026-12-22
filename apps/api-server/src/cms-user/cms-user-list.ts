import { isSensitiveLogKey } from '../util/redaction/sanitize-for-log';

/**
 * The CMS user list without passwords. Released CMS versions (11.4 and
 * earlier) put each account's password, decrypted, in `@passwd` of
 * getdbmtuserinfo and of the add, update and delete answers, and give that
 * list to any logged-in account. The screen never needs it.
 */
export function userListWithoutPasswords<T>(userlist: T[] | undefined): T[] {
  return (userlist ?? []).map((group) => {
    if (!group || typeof group !== 'object') return group;
    const users = (group as { user?: unknown }).user;
    if (!Array.isArray(users)) return withoutPassword(group);
    return { ...group, user: users.map(withoutPassword) } as T;
  });
}

function withoutPassword<T>(user: T): T {
  if (!user || typeof user !== 'object') return user;
  return Object.fromEntries(
    Object.entries(user as Record<string, unknown>).filter(([key]) => !isSensitiveLogKey(key))
  ) as T;
}
