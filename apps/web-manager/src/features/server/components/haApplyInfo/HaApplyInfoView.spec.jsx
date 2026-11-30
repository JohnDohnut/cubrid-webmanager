import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
const mocks = vi.hoisted(() => ({ all: vi.fn() }));
vi.mock('../../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../../monitoringApi', () => ({ monitoringApi: { haApplyInfoAll: mocks.all } }));
import HaApplyInfoView from './HaApplyInfoView';

let container;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.resetAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const render = (activeMainTab = 'ha_applyinfo:h1', loggedIn = ['h1:hadb']) => act(async () => {
  const fixed = {
    user: { preferences: { uiLocale: 'en' } },
    host: { hosts: [{ uid: 'h1', alias: 'haslave', address: '127.0.0.1', port: 8001 }] },
    database: { haDbNamesByHost: { h1: ['hadb', 'hadb2'] }, loggedInDatabases: loggedIn },
    layout: { activeMainTab },
  };
  const store = configureStore({ reducer: Object.fromEntries(Object.entries(fixed).map(([k, v]) => [k, () => v])) });
  root.render(<Provider store={store}><HaApplyInfoView hostUid="h1" /></Provider>);
});
const q = (id) => container.querySelector(`[data-testid="${id}"]`);
const answer = (t, copied, committed, behind) => ({
  collected_at: String(t), elapsed_ms: 900,
  host: { current_node: 'haslave', current_node_state: 'slave', heartbeat: 'running' },
  databases: [{
    dbname: 'hadb', server_state: 'standby',
    peers: [{
      node: 'hamaster', node_state: 'master', kind: 'node', applies: true, result: 'ok', errors: [],
      copy_log_path: '/d/hadb_hamaster',
      copylogdb: { state: 'registered' }, applylogdb: { state: 'registered' },
      applied: { insert_count: '10', update_count: '2', delete_count: '0', commit_count: '12', fail_count: '0', last_committed_lsa: `${committed}|0` },
      copied_active: { eof_lsa: `${copied}|0`, ha_file_status: 'SYNCHRONIZED' },
      active: { append_lsa: `${copied + 5}|0`, ha_server_state: 'active' },
      copy_delay: { delayed_log_page_count: String(behind), estimated_delay_sec: null },
      apply_delay: { delayed_log_page_count: '0', estimated_delay_sec: null },
      raw_stdout: 'Applied Info. ...', raw_stderr: '',
    }],
  }],
  not_logged_in: ['hadb2'],
});

it('reads only the databases logged in to, shows the pairs, and works out the delay on the second read', async () => {
  mocks.all.mockResolvedValueOnce(answer(100, 100, 90, 20)).mockResolvedValueOnce(answer(110, 120, 95, 20));
  await render();
  expect(mocks.all).toHaveBeenCalledWith('h1', { dbNames: ['hadb'], includeReplicaPeers: false });
  expect(q('ha-applyinfo-db-hadb2').textContent).toContain('Log in first');
  const pair = q('ha-applyinfo-pair-hadb|hamaster');
  expect(pair.textContent).toContain('hamaster master');
  expect(pair.textContent).toContain('applying');
  expect(pair.textContent).toContain('10/2/0/12/0');
  expect(q('ha-applyinfo-copy-hadb|hamaster').textContent).toBe('20 pages · after the next read');
  // the next read 10 s later: 20 copied pages in 10 s = 2 pages/s, 20 behind = 10 s
  await act(async () => { await vi.advanceTimersByTimeAsync(10_100); });
  expect(mocks.all).toHaveBeenCalledTimes(2);
  expect(q('ha-applyinfo-copy-hadb|hamaster').textContent).toBe('20 pages · 10 s');
  expect(q('ha-applyinfo-copy-hadb|hamaster').className).toContain('text-amber-600');
});

it('shows the -v values and the raw output on request', async () => {
  mocks.all.mockResolvedValue(answer(100, 100, 90, 0));
  await render();
  await act(async () => [...q('ha-applyinfo-pair-hadb|hamaster').querySelectorAll('button')].find((b) => b.textContent === 'Details').click());
  const detail = q('ha-applyinfo-detail-hadb|hamaster');
  expect(detail.textContent).toContain('Copied Active Info');
  expect(detail.textContent).toContain('SYNCHRONIZED');
  await act(async () => [...detail.querySelectorAll('button')].find((b) => b.textContent === 'Raw output').click());
  expect(q('ha-applyinfo-raw').textContent).toContain('Applied Info. ...');
});

it('reads nothing while another tab is in view, or with no database logged in to', async () => {
  await render('host:h1');
  expect(mocks.all).not.toHaveBeenCalled();
  await render('ha_applyinfo:h1', []);
  expect(mocks.all).not.toHaveBeenCalled();
  expect(q('ha-applyinfo-db-hadb').textContent).toContain('Log in first');
});
