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

it('ends an ask still waiting when the next one is sent, and when the page closes', async () => {
  localStorage.setItem(KEY, JSON.stringify({ hostUid: 'h1', uuid: 'u1' }));
  const signals = [];
  // CMS does not answer (a status ask can wait long).
  const fetchStatus = vi.fn((hostUid, uuid, offset, { signal }) => { signals.push(signal); return new Promise(() => {}); });
  await mount({ fetchStatus, onLive: vi.fn() });
  await flush();
  expect(fetchStatus).toHaveBeenCalledTimes(1);
  expect(fetchStatus).toHaveBeenCalledWith('h1', 'u1', Number.MAX_SAFE_INTEGER, { signal: expect.any(AbortSignal) });
  await act(async () => { await vi.advanceTimersByTimeAsync(HINT_WATCH_MS); });
  expect(fetchStatus).toHaveBeenCalledTimes(2);
  expect(signals.map((s) => s.aborted)).toEqual([true, false]);
  act(() => root.unmount());
  expect(signals[1].aborted).toBe(true);
  root = createRoot(container);
});

it('keeps showing the check while the next ask waits, after the one it ended settles; frees it once the run is gone', async () => {
  localStorage.setItem(KEY, JSON.stringify({ hostUid: 'h1', uuid: 'u1' }));
  // As the API client does: an ended request is turned down.
  const fetchStatus = vi.fn((hostUid, uuid, offset, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('canceled')));
  }));
  await mount({ fetchStatus, onLive: vi.fn() });
  await flush();
  expect(latest.checking).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(HINT_WATCH_MS); });
  await flush();
  expect(fetchStatus).toHaveBeenCalledTimes(2);
  expect(latest.checking).toBe(true);
  // The tab that ran it forgot it: nothing is asked any more.
  localStorage.removeItem(KEY);
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: KEY })));
  await flush();
  expect(latest.pending).toBeNull();
  expect(latest.checking).toBe(false);
});
