import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_DB_DIRS_DEFAULT,
  hideAllowedDbDirsNotice,
  hostChecksAllowedDbDirs,
  isAllowedDbDirsNoticeHidden,
  parseAllowedDbDirs,
  subscribeAllowedDbDirsNotice,
} from './allowedDbDirs';

describe('parseAllowedDbDirs', () => {
  it('splits the value on ";" and trims each entry', () => {
    expect(parseAllowedDbDirs(['allowed_db_dirs=$CUBRID_DATABASES; /data/cubrid ;\t/backup'])).toEqual(
      ['$CUBRID_DATABASES', '/data/cubrid', '/backup'],
    );
  });

  it('keeps entries as written (no expansion)', () => {
    expect(parseAllowedDbDirs(['allowed_db_dirs=${HOME}/db;C:\\cubrid\\db'])).toEqual(['${HOME}/db', 'C:\\cubrid\\db']);
  });

  it('drops empty entries', () => {
    expect(parseAllowedDbDirs(['allowed_db_dirs=;/a;;  ;/b;'])).toEqual(['/a', '/b']);
  });

  it('is $CUBRID_DATABASES when the key is absent', () => {
    expect(parseAllowedDbDirs(['[cm]', 'cm_port=8001', '#allowed_db_dirs=/x'])).toEqual([ALLOWED_DB_DIRS_DEFAULT]);
    expect(ALLOWED_DB_DIRS_DEFAULT).toBe('$CUBRID_DATABASES');
  });

  it('is $CUBRID_DATABASES when the value has no entry', () => {
    expect(parseAllowedDbDirs(['allowed_db_dirs= ; ;'])).toEqual([ALLOWED_DB_DIRS_DEFAULT]);
  });

  it('takes the last line, matching the key in any case', () => {
    expect(parseAllowedDbDirs(['allowed_db_dirs=/first', 'ALLOWED_DB_DIRS = /second'])).toEqual(['/second']);
  });

  it('skips a line without a value, as CMS does, so it does not replace an earlier one', () => {
    expect(parseAllowedDbDirs(['allowed_db_dirs=/kept', 'allowed_db_dirs='])).toEqual(['/kept']);
  });

  it('reads key and value separated by space or tab too', () => {
    expect(parseAllowedDbDirs(['allowed_db_dirs\t/a;/b'])).toEqual(['/a', '/b']);
  });

  it('accepts the text as one string', () => {
    expect(parseAllowedDbDirs('cm_port=8001\nallowed_db_dirs=/a\n')).toEqual(['/a']);
    expect(parseAllowedDbDirs(undefined)).toEqual([ALLOWED_DB_DIRS_DEFAULT]);
  });
});

describe('hostChecksAllowedDbDirs', () => {
  it('is true from CMS 11.5.0 on', () => {
    expect(hostChecksAllowedDbDirs('11.5.0')).toBe(true);
    expect(hostChecksAllowedDbDirs('CUBRID 11.5.0 (11.5.0.0001-abcdef) (64bit release build for Linux)')).toBe(true);
    expect(hostChecksAllowedDbDirs('11.5.1.0010')).toBe(true);
    expect(hostChecksAllowedDbDirs('12.0.0')).toBe(true);
  });

  it('is false before 11.5.0', () => {
    expect(hostChecksAllowedDbDirs('CUBRID 11.4.5 (11.4.5.1907-7077e91) (64bit release build)')).toBe(false);
    expect(hostChecksAllowedDbDirs('11.4.999')).toBe(false);
    expect(hostChecksAllowedDbDirs('10.2')).toBe(false);
  });

  it('is false when the version is unknown', () => {
    expect(hostChecksAllowedDbDirs(undefined)).toBe(false);
    expect(hostChecksAllowedDbDirs('')).toBe(false);
    expect(hostChecksAllowedDbDirs('unknown')).toBe(false);
  });
});

describe('"Don\'t show again"', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('is kept in localStorage and tells the subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAllowedDbDirsNotice(listener);
    expect(isAllowedDbDirsNoticeHidden()).toBe(false);
    hideAllowedDbDirsNotice();
    expect(isAllowedDbDirsNoticeHidden()).toBe(true);
    expect(localStorage.getItem('allowedDbDirsNoticeHidden')).toBe('true');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    hideAllowedDbDirsNotice();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reads storage each time, so a value stored elsewhere counts', () => {
    expect(isAllowedDbDirsNoticeHidden()).toBe(false);
    localStorage.setItem('allowedDbDirsNoticeHidden', 'true');
    expect(isAllowedDbDirsNoticeHidden()).toBe(true);
  });

  it('does not throw when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(isAllowedDbDirsNoticeHidden()).toBe(false);
  });

  // Last: the in-memory flag stays set for the rest of this file.
  it('stays hidden for this page when storage cannot be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    hideAllowedDbDirsNotice();
    expect(localStorage.getItem('allowedDbDirsNoticeHidden')).toBe(null);
    expect(isAllowedDbDirsNoticeHidden()).toBe(true);
  });
});
