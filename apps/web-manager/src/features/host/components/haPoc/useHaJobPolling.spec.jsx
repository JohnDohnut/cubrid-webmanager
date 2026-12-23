import React, { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ status: vi.fn() }));
vi.mock('../../hostApi', () => ({ hostApi: { haAddNodesStatus: mocks.status } }));
import { useHaJobPolling } from './useHaJobPolling';

const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

let container;
let root;
let latest;

function Harness({ initial }) {
  const [job, setJob] = useState(initial);
  useHaJobPolling('h1', job, setJob);
  useEffect(() => { latest = job; });
  return null;
}

const tick = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  mocks.status.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

it('asks again only after the last answer came, so a slow answer neither repeats the log nor sets the state back', async () => {
  const first = deferred();
  mocks.status.mockReturnValueOnce(first.promise);
  await act(async () => root.render(<Harness initial={{ uuid: 'u1', job_status: 'running', steps: [], log: '', offset: 0 }} />));
  await tick(5000);
  expect(mocks.status).toHaveBeenCalledTimes(1);
  mocks.status.mockResolvedValue({ job_status: 'running', step_no: 3, output: '', next_offset: '6' });
  await act(async () => first.resolve({ job_status: 'running', step_no: 2, output: 'line1\n', next_offset: '6' }));
  expect(latest.log).toBe('line1\n');
  await tick(1000);
  expect(mocks.status).toHaveBeenCalledTimes(2);
  expect(mocks.status).toHaveBeenLastCalledWith('h1', 'u1', 6);
  expect(latest).toMatchObject({ log: 'line1\n', step_no: 3, offset: 6 });
});

it('reads on from the log already held (a job opened again), not from the start', async () => {
  mocks.status.mockResolvedValue({ job_status: 'running', output: 'more\n', next_offset: '11' });
  await act(async () => root.render(<Harness initial={{ uuid: 'u1', job_status: 'running', steps: [], log: 'held\n', offset: 6 }} />));
  await tick(1000);
  expect(mocks.status).toHaveBeenCalledWith('h1', 'u1', 6);
  expect(latest.log).toBe('held\nmore\n');
});

it('reads the log again from its start when CMS started it again (shorter than what was read)', async () => {
  mocks.status.mockResolvedValueOnce({ job_status: 'running', phase: 'rollback', output: '', next_offset: '4' });
  mocks.status.mockResolvedValue({ job_status: 'running', phase: 'rollback', output: 'new\n', next_offset: '4' });
  await act(async () => root.render(<Harness initial={{ uuid: 'u1', job_status: 'running', steps: [], log: 'old log\n', offset: 8 }} />));
  await tick(1000);
  expect(latest).toMatchObject({ log: '', offset: 0 });
  await tick(1000);
  expect(mocks.status).toHaveBeenLastCalledWith('h1', 'u1', 0);
  expect(latest.log).toBe('new\n');
});
