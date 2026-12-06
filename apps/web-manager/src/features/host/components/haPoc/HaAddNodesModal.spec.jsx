import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
const mocks = vi.hoisted(() => ({ status: vi.fn() }));
vi.mock('../../hostApi', () => ({ hostApi: { haAddNodesStatus: mocks.status } }));
// The wizard itself is tested on its own; here it only reports a run going live and ending.
vi.mock('./HaAddNodesWizard', () => ({
  default: ({ hostUid, onRunChange, resumeUuid }) => (
    <div data-testid="wizard">
      {hostUid}{resumeUuid ? ` resume ${resumeUuid}` : ''}
      <button type="button" onClick={() => onRunChange('r1')}>live</button>
      <button type="button" onClick={() => onRunChange(null)}>ended</button>
      <button type="button" onClick={() => onRunChange(null, { stillRunning: true })}>unwatched</button>
    </div>
  ),
}));
import haAddNodesReducer, { haRunChanged, openHaAddNodes } from '../../haAddNodesSlice';
import { haRunLock } from '../../../../infrastructure/haRunLock';
import { isAnyModalOpen } from '../../../../infrastructure/hooks/useAnyModalOpen';
import HaAddNodesModal, { HA_RUN_HINT_KEY } from './HaAddNodesModal';

let container;
let root;
let store;

const mount = async () => {
  await act(async () => root.render(<Provider store={store}><HaAddNodesModal /></Provider>));
};

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  localStorage.removeItem(HA_RUN_HINT_KEY);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const fixed = { user: () => ({ preferences: { uiLocale: 'en' } }), host: () => ({ hosts: [{ uid: 'h1', alias: 'hamaster' }], authorizedHosts: ['h1'] }) };
  store = configureStore({ reducer: { ...fixed, haAddNodes: haAddNodesReducer } });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const modal = () => document.querySelector('[data-testid="ha-add-nodes-modal"]');
const closeButton = () => document.querySelector('[data-testid="ha-add-nodes-modal-close"]');
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent === name);
const click = (el) => act(async () => el.click());

it('shows the wizard of the host in a window, which closes while nothing runs', async () => {
  await mount();
  expect(modal()).toBeNull();
  await act(async () => store.dispatch(openHaAddNodes('h1')));
  expect(modal().textContent).toContain('Add HA nodes: hamaster');
  expect(document.querySelector('[data-testid="wizard"]').textContent).toContain('h1');
  await click(closeButton());
  expect(modal()).toBeNull();
});

it('cannot be closed while its run goes on, and locks changes until it ends', async () => {
  await mount();
  await act(async () => store.dispatch(openHaAddNodes('h1')));
  await click(button('live'));
  expect(store.getState().haAddNodes.running).toEqual({ hostUid: 'h1', uuid: 'r1' });
  expect(JSON.parse(localStorage.getItem(HA_RUN_HINT_KEY))).toEqual({ hostUid: 'h1', uuid: 'r1' });
  expect(haRunLock()).toEqual({ hostUid: 'h1', uuid: 'r1' });
  expect(closeButton()).toBeNull();
  await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect(modal()).not.toBeNull();

  await click(button('ended'));
  expect(haRunLock()).toBeNull();
  expect(localStorage.getItem(HA_RUN_HINT_KEY)).toBeNull();
  expect(closeButton()).not.toBeNull();
});

it('is put aside during the run without stopping the wizard, and comes back from the bar or when the run ends', async () => {
  await mount();
  await act(async () => store.dispatch(openHaAddNodes('h1')));
  expect(button('Minimize')).toBeUndefined();
  await click(button('live'));
  expect(isAnyModalOpen()).toBe(true);

  await click(button('Minimize'));
  const layer = modal().parentElement;
  expect(layer.className).toBe('hidden');
  expect(layer.getAttribute('data-modal-layer')).toBeNull();
  // Still mounted (its polling goes on), not counted as open (the app's polling goes on), still locked.
  expect(document.querySelector('[data-testid="wizard"]')).not.toBeNull();
  expect(isAnyModalOpen()).toBe(false);
  expect(haRunLock()).toEqual({ hostUid: 'h1', uuid: 'r1' });
  const bar = document.querySelector('[data-testid="ha-add-nodes-bar"]');
  expect(bar.textContent).toContain('HA node add running on hamaster');

  await click(button('Show'));
  expect(modal().parentElement.className).not.toBe('hidden');
  expect(document.querySelector('[data-testid="ha-add-nodes-bar"]')).toBeNull();

  await click(button('Minimize'));
  await click(button('ended'));
  expect(modal().parentElement.className).not.toBe('hidden');
  expect(haRunLock()).toBeNull();
});

it('when the app opens, locks and shows again a run kept in this browser that is still going on', async () => {
  localStorage.setItem(HA_RUN_HINT_KEY, JSON.stringify({ hostUid: 'h1', uuid: 'r7' }));
  mocks.status.mockResolvedValue({ uuid: 'r7', job_status: 'running', phase: 'run' });
  await mount();
  expect(mocks.status).toHaveBeenCalledWith('h1', 'r7', Number.MAX_SAFE_INTEGER);
  expect(haRunLock()).toEqual({ hostUid: 'h1', uuid: 'r7' });
  expect(document.querySelector('[data-testid="wizard"]').textContent).toContain('h1 resume r7');
  expect(closeButton()).toBeNull();
});

it('forgets a run kept in this browser that has ended', async () => {
  localStorage.setItem(HA_RUN_HINT_KEY, JSON.stringify({ hostUid: 'h1', uuid: 'r7' }));
  mocks.status.mockResolvedValue({ uuid: 'r7', job_status: 'success', phase: 'done' });
  await mount();
  expect(haRunLock()).toBeNull();
  expect(modal()).toBeNull();
  expect(localStorage.getItem(HA_RUN_HINT_KEY)).toBeNull();
});

it('picks the run up again with a new wizard when it mounts again while the run goes on (back from another page)', async () => {
  await mount();
  await act(async () => store.dispatch(openHaAddNodes('h1')));
  await click(button('live'));
  await act(async () => root.unmount());
  // Away from the dashboard: the lock stays with the run.
  expect(haRunLock()).toEqual({ hostUid: 'h1', uuid: 'r1' });
  root = createRoot(container);
  await mount();
  expect(document.querySelector('[data-testid="wizard"]').textContent).toContain('h1 resume r1');
  expect(store.getState().haAddNodes.session.seq).toBe(2);
  expect(closeButton()).toBeNull();
  // Ended (told directly here): the run kept in the browser is looked at once and found ended.
  mocks.status.mockResolvedValue({ uuid: 'r1', job_status: 'success', phase: 'done' });
  await act(async () => store.dispatch(haRunChanged(null)));
  expect(haRunLock()).toBeNull();
});

it('releases this tab on stop watching but keeps the run for the next look, which locks again while CMS still runs it', async () => {
  await mount();
  await act(async () => store.dispatch(openHaAddNodes('h1')));
  await click(button('live'));
  await click(button('unwatched'));
  expect(haRunLock()).toBeNull();
  expect(closeButton()).not.toBeNull();
  expect(JSON.parse(localStorage.getItem(HA_RUN_HINT_KEY))).toEqual({ hostUid: 'h1', uuid: 'r1' });

  // A reload: a new store, the same browser.
  await act(async () => root.unmount());
  root = createRoot(container);
  store = configureStore({ reducer: { user: () => ({ preferences: { uiLocale: 'en' } }), host: () => ({ hosts: [{ uid: 'h1', alias: 'hamaster' }], authorizedHosts: ['h1'] }), haAddNodes: haAddNodesReducer } });
  mocks.status.mockResolvedValue({ uuid: 'r1', job_status: 'running', phase: 'run' });
  await mount();
  expect(mocks.status).toHaveBeenCalledWith('h1', 'r1', Number.MAX_SAFE_INTEGER);
  expect(haRunLock()).toEqual({ hostUid: 'h1', uuid: 'r1' });
  expect(document.querySelector('[data-testid="wizard"]').textContent).toContain('h1 resume r1');

  // Stopped watching again, and this time CMS says it ended: forgotten on the next mounting.
  await click(button('unwatched'));
  await act(async () => root.unmount());
  root = createRoot(container);
  mocks.status.mockResolvedValue({ uuid: 'r1', job_status: 'success', phase: 'done' });
  await mount();
  expect(haRunLock()).toBeNull();
  expect(localStorage.getItem(HA_RUN_HINT_KEY)).toBeNull();
});
