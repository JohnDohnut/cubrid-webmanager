import React, { act, StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HINT_WATCH_MS, useHaRunHint } from './useHaRunHint';

const KEY = 'test-ha-run-hint';
let container;
let root;
let latest;

const store = () => configureStore({
  reducer: { host: (s = { hosts: [{ uid: 'h1' }], authorizedHosts: ['h1'] }) => s },
});

function Harness({ fetchStatus, onLive }) {
  const hint = useHaRunHint({ key: KEY, running: null, fetchStatus, onLive });
  useEffect(() => { latest = hint; });
  return null;
}

const mount = (props, strict = false) => act(async () => {
  const tree = <Provider store={store()}><Harness {...props} /></Provider>;
  root.render(strict ? <StrictMode>{tree}</StrictMode> : tree);
});
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.useRealTimers();
});

it('opens a kept run that goes on at mounting, also when StrictMode runs the effects twice', async () => {
  localStorage.setItem(KEY, JSON.stringify({ hostUid: 'h1', uuid: 'u1' }));
  const fetchStatus = vi.fn().mockResolvedValue({ job_status: 'running' });
  const onLive = vi.fn();
  await mount({ fetchStatus, onLive }, true);
  await flush();
  expect(onLive).toHaveBeenCalledWith({ hostUid: 'h1', uuid: 'u1' });
});

it('asks about a run another tab keeps when it appears and then now and then, and lets the lock go once it ended', async () => {
  const fetchStatus = vi.fn().mockResolvedValue({ job_status: 'running' });
  const onLive = vi.fn();
  await mount({ fetchStatus, onLive });
  expect(latest.pending).toBeNull();
  // Another tab started a run.
  localStorage.setItem(KEY, JSON.stringify({ hostUid: 'h1', uuid: 'u1' }));
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
  await flush();
  expect(fetchStatus).toHaveBeenCalledTimes(1);
  expect(latest.pending).toEqual({ hostUid: 'h1', uuid: 'u1' });
  expect(onLive).not.toHaveBeenCalled();
  // That tab was closed and the run ended: the next look lets the lock go.
  fetchStatus.mockResolvedValue({ job_status: 'success' });
  await act(async () => { await vi.advanceTimersByTimeAsync(HINT_WATCH_MS); });
  expect(fetchStatus).toHaveBeenCalledTimes(2);
  expect(latest.pending).toBeNull();
  expect(localStorage.getItem(KEY)).toBeNull();
});
