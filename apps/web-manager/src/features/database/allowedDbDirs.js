import { parseCmConfText } from '@api-interfaces';
import { compareEngineVersions } from '@api-interfaces/param-schema/resolve-param-schema';

// CMS reads allowed_db_dirs of cm.conf from 11.5.0 on (cm_config.cpp).
export const ALLOWED_DB_DIRS_MIN_VERSION = '11.5.0';

// What CMS uses when the key is absent or has no usable entry.
export const ALLOWED_DB_DIRS_DEFAULT = '$CUBRID_DATABASES';

/** Whether the host's CMS checks DB paths against allowed_db_dirs. */
export function hostChecksAllowedDbDirs(cubridVer) {
  if (typeof cubridVer !== 'string' || !/\d/.test(cubridVer)) return false;
  return compareEngineVersions(cubridVer, ALLOWED_DB_DIRS_MIN_VERSION) >= 0;
}

/**
 * The directories of allowed_db_dirs as written in cm.conf, read the way
 * CMS reads them: the key is matched case-insensitively, a later line
 * replaces an earlier one, a line without a value is skipped, entries are
 * split on ';' and trimmed, and empty entries are dropped. With no entry
 * left the default, $CUBRID_DATABASES, is returned.
 */
export function parseAllowedDbDirs(confLines) {
  const { entries } = parseCmConfText(Array.isArray(confLines) ? confLines : String(confLines ?? ''));
  const last = entries.filter((e) => e.key.toLowerCase() === 'allowed_db_dirs').pop();
  const dirs = (last?.value ?? '')
    .split(';')
    .map((d) => d.replace(/^[ \t]+|[ \t]+$/g, ''))
    .filter((d) => d !== '');
  return dirs.length > 0 ? dirs : [ALLOWED_DB_DIRS_DEFAULT];
}

// "Don't show again" for the notice, kept in this browser. Read from
// localStorage each time (not once at load), so a logout or a store reset
// does not bring it back; held in memory only when storage is unavailable.
const NOTICE_HIDDEN_KEY = 'allowedDbDirsNoticeHidden';
const noticeListeners = new Set();
let noticeHiddenInMemory = false;

export function isAllowedDbDirsNoticeHidden() {
  if (noticeHiddenInMemory) return true;
  try {
    return localStorage.getItem(NOTICE_HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function hideAllowedDbDirsNotice() {
  try {
    localStorage.setItem(NOTICE_HIDDEN_KEY, 'true');
  } catch {
    noticeHiddenInMemory = true;
  }
  noticeListeners.forEach((listener) => listener());
}

export function subscribeAllowedDbDirsNotice(listener) {
  noticeListeners.add(listener);
  return () => noticeListeners.delete(listener);
}
