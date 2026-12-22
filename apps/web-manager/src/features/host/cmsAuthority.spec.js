import { describe, expect, it } from 'vitest';
import { cmsMayRun, DB_CREATE_TASK_BITS } from './cmsAuthority';

const bits = (on) => Object.fromEntries(['dbc', 'dbo', 'brk', 'mon', 'job', 'var'].map((b) => [b, on.includes(b)]));

describe('cmsMayRun', () => {
  it('is false only when the bits are known and none of the task\'s is set', () => {
    expect(cmsMayRun({ admin: false, bits: bits(['dbo', 'job']) }, DB_CREATE_TASK_BITS)).toBe(false);
    expect(cmsMayRun({ admin: false, bits: bits(['dbc', 'dbo', 'job']) }, DB_CREATE_TASK_BITS)).toBe(true);
    // Any one of the task's bits is enough, as CMS checks it.
    expect(cmsMayRun({ admin: false, bits: bits(['dbo']) }, ['dbc', 'dbo', 'brk'])).toBe(true);
  });

  it('leaves admin, an old-style or unread account and a host not read yet to CMS', () => {
    expect(cmsMayRun({ admin: true, bits: null }, DB_CREATE_TASK_BITS)).toBe(true);
    expect(cmsMayRun({ admin: false, bits: null }, DB_CREATE_TASK_BITS)).toBe(true);
    expect(cmsMayRun(null, DB_CREATE_TASK_BITS)).toBe(true);
    expect(cmsMayRun(undefined, DB_CREATE_TASK_BITS)).toBe(true);
  });
});
