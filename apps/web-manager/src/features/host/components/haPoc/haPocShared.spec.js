import { expect, it } from 'vitest';
import { pathProblems } from './haPocShared';

it('splits a plan check failure by path, and leaves other texts alone', () => {
  expect(pathProblems('haslave cannot write: /d/ha_add_nodes_backup (/d is not writable) /d/hadb (/d is not writable) ')).toEqual([
    { path: '/d/ha_add_nodes_backup', why: '/d is not writable' },
    { path: '/d/hadb', why: '/d is not writable' },
  ]);
  expect(pathProblems('haslave: not enough room for the backup under /d (10 bytes free, about 99 needed)')).toBeNull();
  expect(pathProblems('')).toBeNull();
});

it('counts a job as going on only while CMS says running, so no other state holds the lock', async () => {
  const { isJobLive } = await import('./haPocShared');
  expect(isJobLive({ uuid: 'u', job_status: 'running' })).toBe(true);
  expect(isJobLive({ uuid: 'u', job_status: 'running', phase: 'rollback' })).toBe(true);
  for (const st of ['success', 'fail', 'failure', 'cancelled', 'interrupted', 'rolled_back', 'rollback_failed', 'rollback_blocked', 'not_watched', 'something_new', undefined]) {
    expect(isJobLive({ uuid: 'u', job_status: st, phase: 'rollback' })).toBe(false);
  }
  expect(isJobLive({ job_status: 'running' })).toBe(false);
});
