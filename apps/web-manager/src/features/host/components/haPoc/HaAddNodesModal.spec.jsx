import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
// The wizard itself is tested on its own; here it only reports a run going live and ending.
vi.mock('./HaAddNodesWizard', () => ({
  default: ({ hostUid, onRunChange }) => (
    <div data-testid="wizard">
      {hostUid}
      <button type="button" onClick={() => onRunChange('r1')}>live</button>
      <button type="button" onClick={() => onRunChange(null)}>ended</button>
    </div>
  ),
}));
import haAddNodesReducer, { openHaAddNodes } from '../../haAddNodesSlice';
import { haRunLock } from '../../../../infrastructure/haRunLock';
import HaAddNodesModal from './HaAddNodesModal';

let container;
let root;
let store;

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const fixed = { user: () => ({ preferences: { uiLocale: 'en' } }), host: () => ({ hosts: [{ uid: 'h1', alias: 'hamaster' }] }) };
  store = configureStore({ reducer: { ...fixed, haAddNodes: haAddNodesReducer } });
  await act(async () => root.render(<Provider store={store}><HaAddNodesModal /></Provider>));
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
  expect(modal()).toBeNull();
  await act(async () => store.dispatch(openHaAddNodes('h1')));
  expect(modal().textContent).toContain('Add HA nodes: hamaster');
  expect(document.querySelector('[data-testid="wizard"]').textContent).toContain('h1');
  await click(closeButton());
  expect(modal()).toBeNull();
});

it('cannot be closed while its run goes on, and locks changes until it ends', async () => {
  await act(async () => store.dispatch(openHaAddNodes('h1')));
  await click(button('live'));
  expect(store.getState().haAddNodes.running).toEqual({ hostUid: 'h1', uuid: 'r1' });
  expect(haRunLock()).toEqual({ hostUid: 'h1', uuid: 'r1' });
  expect(closeButton()).toBeNull();
  await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect(modal()).not.toBeNull();

  await click(button('ended'));
  expect(haRunLock()).toBeNull();
  expect(closeButton()).not.toBeNull();
});
