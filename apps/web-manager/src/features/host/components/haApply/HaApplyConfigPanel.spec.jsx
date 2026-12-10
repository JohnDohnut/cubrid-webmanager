import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
const mocks = vi.hoisted(() => ({ heartbeat: vi.fn(), check: vi.fn(), start: vi.fn(), status: vi.fn(), cancel: vi.fn(), rollback: vi.fn(), jobs: vi.fn() }));
vi.mock('../../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../../../server/monitoringApi', () => ({ monitoringApi: { getHaHeartbeatList: mocks.heartbeat } }));
vi.mock('../../hostApi', () => ({
  hostApi: {
    haAddNodesCheck: mocks.check, haApplyConfigStart: mocks.start, haApplyConfigStatus: mocks.status,
    haApplyConfigCancel: mocks.cancel, haApplyConfigRollback: mocks.rollback, haApplyConfigJobs: mocks.jobs,
  },
}));
import HaApplyConfigPanel from './HaApplyConfigPanel';

let container;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const render = (props) => act(async () => {
  const fixed = { user: { preferences: { uiLocale: 'en' } }, host: { hosts: [{ uid: 'h1', alias: 'nodeA', address: '10.0.0.1', port: 8001 }] } };
  const store = configureStore({ reducer: Object.fromEntries(Object.entries(fixed).map(([key, value]) => [key, () => value])) });
  root.render(<Provider store={store}><HaApplyConfigPanel hostUid="h1" file="cubrid_ha.conf" {...props} /></Provider>);
});
const click = (el) => act(async () => el.click());
const type = (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const button = (name) => [...container.querySelectorAll('button')].find((b) => b.textContent === name);
const labelled = (label) => document.getElementById([...container.querySelectorAll('label[for]')].find((l) => l.textContent.trim().startsWith(label)).htmlFor);
const poll = () => act(async () => { await vi.advanceTimersByTimeAsync(1100); });
const okCheck = async (_h, body) => ({ result: body.hostKeyFingerprint ? 'ok' : 'hostkey_unknown', hostkey_sha256: `SHA256:${body.host}`, remote_hostname: body.host });
const beat = {
  currentnode: 'nodeA',
  currentnodestate: 'master',
  hanodelist: [{ node: [{ hostname: 'nodeA', state: 'master' }, { hostname: 'nodeB', state: 'slave' }] }],
};
const confirmPeer = async () => {
  await type(labelled('OS user'), 'cubrid');
  await type(labelled('OS password'), 'pw');
  await click(button('Check connection'));
  await click([...container.querySelectorAll('input[type=checkbox]')].find((i) => i.closest('label')?.textContent.includes('server\'s key')));
};
const before = '[common]\nha_mode=on\nha_apply_max_mem_size=300\n';
const after = '[common]\nha_mode=on\nha_apply_max_mem_size=500\n';

it('plans with the keys the save changed, asks to agree to the node restart, then runs and shows the replication check', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mocks.heartbeat.mockResolvedValue(beat);
    mocks.check.mockImplementation(okCheck);
    const onRunChange = vi.fn();
    await render({ saved: true, before, after, warnings: ['a warning'], onRunChange });
    expect(container.querySelector('[data-testid="ha-apply-changed-keys"]').textContent).toContain('ha_apply_max_mem_size');
    expect(container.querySelector('[data-testid="ha-apply-save-warnings"]').textContent).toContain('a warning');
    expect(button('Get the plan').disabled).toBe(true);
    await confirmPeer();
    expect(button('Get the plan').disabled).toBe(false);

    mocks.start.mockResolvedValueOnce({ uuid: 'p1', job_status: 'running' });
    mocks.status.mockResolvedValue({ uuid: 'p1', job_status: 'success', phase: 'done', steps: [], output: '',
      plan: {
        overall: 'node_restart',
        changes: [{ host: 'nodeA', file: 'cubrid_ha.conf', key: 'ha_apply_max_mem_size', running_value: '300', file_value: '500', detected_by: 'editor', needed: 'node_restart', reason: 'read when applylogdb starts' }],
        nodes: [{ host: 'nodeA', role: 'master', needed: 'node_restart', why: ['ha_apply_max_mem_size'] }, { host: 'nodeB', role: 'slave', needed: 'none', why: [] }],
        order: [{ host: 'nodeA', action: 'hb_restart' }],
        full_restart: { needed: false },
        confirm_required: ['confirm_node_restart'],
      } });
    await click(button('Get the plan'));
    expect(mocks.start.mock.calls[0][1]).toEqual({
      action: 'plan',
      existingNodes: [{ host: 'nodeB', sshPort: 22, osUser: 'cubrid', osPassword: 'pw', hostKeyFingerprint: 'SHA256:nodeB' }],
      changedKeys: [{ host: 'nodeA', file: 'cubrid_ha.conf', key: 'ha_apply_max_mem_size' }],
    });
    await poll();
    expect(container.querySelector('[data-testid="ha-apply-overall"]').textContent).toBe('Needed: Restart of some nodes');
    expect(container.querySelector('[data-testid="ha-apply-change-nodeA-ha_apply_max_mem_size"]').textContent)
      .toBe('nodeAcubrid_ha.confha_apply_max_mem_size300500This saveNode restartread when applylogdb starts');
    expect(container.querySelector('[data-testid="ha-apply-order"]').textContent).toContain('nodeA: Restart heartbeat');
    expect(button('Start').disabled).toBe(true);
    await click(container.querySelector('[data-testid="ha-apply-node-restart-confirm"]'));
    expect(button('Start').disabled).toBe(false);

    mocks.start.mockResolvedValueOnce({ uuid: 'r1', job_status: 'running' });
    mocks.status.mockResolvedValue({ uuid: 'r1', job_status: 'success', phase: 'done', steps: [], output: '',
      replication_checks: [{ node: 'nodeB', db_name: 'hadb', replication_verified: true, target_lsa: '9|0', master_eof_lsa: '9|0', copied_append_lsa: '9|0', applied_final_lsa: '9|0', copy_delay_pages: '0', apply_delay_pages: '0', message: '' }] });
    await click(button('Start'));
    expect(mocks.start.mock.calls[1][1]).toMatchObject({ action: 'run', confirmNodeRestart: true });
    expect(mocks.start.mock.calls[1][1]).not.toHaveProperty('restartLater');
    // Only the run locks (the plan changes nothing), until it ends.
    expect(onRunChange.mock.calls.map((c) => c[0])).toEqual(['r1']);
    await poll();
    expect(onRunChange).toHaveBeenLastCalledWith(null, undefined);
    expect(container.querySelector('[data-testid="ha-apply-progress"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="ha-job-repl-check-nodeB-hadb"]').textContent).toBe('nodeBhadbVerified9|09|09|09|000');
    expect(mocks.status.mock.calls.at(-1)[1]).toBe('r1');
  } finally {
    vi.useRealTimers();
  }
});

it('runs with restart_later and no agreement when the user applies later', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mocks.heartbeat.mockResolvedValue(beat);
    mocks.check.mockImplementation(okCheck);
    await render({ saved: false });
    expect(container.querySelector('[data-testid="ha-apply-changed-keys"]')).toBeNull();
    await confirmPeer();
    mocks.start.mockResolvedValueOnce({ uuid: 'p1', job_status: 'running' });
    mocks.status.mockResolvedValue({ uuid: 'p1', job_status: 'success', phase: 'done', steps: [], output: '',
      plan: { overall: 'full_restart', changes: [], nodes: [], order: [], confirm_required: ['confirm_full_restart'],
        full_restart: { needed: true, chosen: true, reasons: [], stop_order: ['nodeB', 'nodeA'], start_order: ['nodeA', 'nodeB'], rollback_restarts_group: true, nodes: [] } } });
    await click(button('Get the plan'));
    expect(mocks.start.mock.calls[0][1]).toEqual(expect.objectContaining({ changedKeys: [] }));
    await poll();
    const box = container.querySelector('[data-testid="ha-plan-full-restart"]').textContent;
    expect(box).toContain('These changes take effect only when every node');
    expect(box).toContain('nodeA (the old master) starts first; the other nodes start once it is active.');
    expect(container.querySelector('[data-testid="ha-full-restart-now"]')).toBeNull();
    expect(button('Start').disabled).toBe(true);
    await click(container.querySelector('[data-testid="ha-apply-later"]'));
    expect(container.querySelector('[data-testid="ha-apply-later-note"]')).not.toBeNull();
    expect(button('Start').disabled).toBe(false);
    mocks.start.mockResolvedValueOnce({ uuid: 'r1', job_status: 'running' });
    await click(button('Start'));
    expect(mocks.start.mock.calls[1][1]).toMatchObject({ action: 'run', restartLater: true });
    expect(mocks.start.mock.calls[1][1]).not.toHaveProperty('confirmFullRestart');
  } finally {
    vi.useRealTimers();
  }
});

it('shows why a change is refused and where to go instead, with nothing to run', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mocks.heartbeat.mockResolvedValue(beat);
    mocks.check.mockImplementation(okCheck);
    await render({ saved: true, before, after: '[common]\nha_mode=on\nha_node_list=cubrid@nodeA:nodeB:nodeC\n' });
    await confirmPeer();
    mocks.start.mockResolvedValueOnce({ uuid: 'p1', job_status: 'running' });
    mocks.status.mockResolvedValue({ uuid: 'p1', job_status: 'fail', phase: 'done', error: 'config_change_refused', steps: [], output: '',
      plan: { overall: 'refused', changes: [{ host: 'nodeA', file: 'cubrid_ha.conf', key: 'ha_node_list', needed: 'refuse', reason: 'the node list changes' }], nodes: [], order: [], confirm_required: [] } });
    await click(button('Get the plan'));
    await poll();
    const refused = container.querySelector('[data-testid="ha-apply-refused"]');
    expect(refused.textContent).toContain('nodeA · ha_node_list: the node list changes');
    expect(refused.textContent).toContain('use the node add or removal, or set the group up again');
    expect(container.querySelector('[data-testid="ha-apply-now"]')).toBeNull();
    expect(button('Start').disabled).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it('says there is nothing to apply on a host outside HA', async () => {
  mocks.heartbeat.mockResolvedValue({ currentnode: '', hanodelist: [] });
  await render({ saved: false });
  expect(container.querySelector('[data-testid="ha-apply-not-ha"]')).not.toBeNull();
});

it('shows at once a run found going on when the app opened, with its nodes from this host\'s list for an undo', async () => {
  mocks.heartbeat.mockResolvedValue(beat);
  mocks.status.mockResolvedValue({ uuid: 'r9', job_status: 'running', phase: 'run', step_no: 2, step_count: 5, steps: [], output: '' });
  mocks.jobs.mockResolvedValue([{ uuid: 'r9', newNodes: [], existingNodes: [{ host: 'nodeB', sshPort: 22, osUser: 'cubrid', hostKeyFingerprint: 'SHA256:nodeB' }] }]);
  const onRunChange = vi.fn();
  await render({ resumeUuid: 'r9', onRunChange });
  expect(mocks.status).toHaveBeenCalledWith('h1', 'r9', Number.MAX_SAFE_INTEGER);
  expect(container.querySelector('[data-testid="ha-apply-progress"]').textContent).toContain('Step 2 / 5');
  expect(onRunChange).not.toHaveBeenCalled();

  mocks.status.mockResolvedValue({ uuid: 'r9', job_status: 'success', phase: 'done', steps: [], output: '' });
  await act(async () => root.unmount());
  root = createRoot(container);
  await render({ resumeUuid: 'r9', onRunChange });
  expect(onRunChange).toHaveBeenCalledWith(null);
});
