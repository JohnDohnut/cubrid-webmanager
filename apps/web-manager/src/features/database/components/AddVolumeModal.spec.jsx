import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
vi.mock('../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../databaseJobApi', async (importOriginal) => ({
  ...await importOriginal(),
  databaseJobApi: { submitAddVol: vi.fn(), listRecent: async () => [] },
}));
vi.mock('../databaseApi', () => ({
  databaseApi: { getAddVolStatus: async () => ({ freespace: '10 GB', volpath: '/db/demodb' }) },
}));
vi.mock('../databaseSlice', () => ({
  closeAddVolumeModal: () => ({ type: 'test/close' }),
  fetchDatabaseSpaceInfo: () => ({ type: 'test/space' }),
  volumesChanged: () => ({ type: 'test/volumes' }),
}));

import { CmsJobProvider } from '../../../infrastructure/context/CmsJobContext';
import { databaseJobApi } from '../databaseJobApi';
import AddVolumeModal from './AddVolumeModal';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  databaseJobApi.submitAddVol.mockReset();
  databaseJobApi.submitAddVol.mockRejectedValue(new Error('stop here'));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const render = () => {
  const state = {
    auth: { isAuthenticated: true },
    databaseUI: { isAddVolumeModalOpen: true },
    database: { selectedDatabase: 'demodb' },
    host: { selectedHostUid: 'h1' },
    user: { preferences: { uiLocale: 'en' } },
    layout: { statusModal: { isOpen: false } },
  };
  const store = configureStore({ reducer: (s = state) => s });
  return act(async () => root.render(<Provider store={store}><CmsJobProvider><AddVolumeModal /></CmsJobProvider></Provider>));
};
const purpose = (value) => document.body.querySelector(`[data-testid="add-volume-purpose-${value}"]`);
const save = () => act(async () => document.body.querySelector('[data-testid="add-volume-save-btn"]').click());

it('offers Permanent and Temp, and sends Permanent as the purpose data by default', async () => {
  await render();
  expect(purpose('data').textContent).toContain('Permanent');
  expect(purpose('temp').textContent).toContain('Temp');
  expect(purpose('data').getAttribute('aria-checked')).toBe('true');

  await save();
  expect(databaseJobApi.submitAddVol).toHaveBeenCalledWith('h1', 'demodb', expect.objectContaining({ purpose: 'data', path: '/db/demodb' }));
});

it('sends Temp as the purpose temp', async () => {
  await render();
  await act(async () => purpose('temp').click());
  expect(purpose('temp').getAttribute('aria-checked')).toBe('true');
  expect(purpose('data').getAttribute('aria-checked')).toBe('false');

  await save();
  expect(databaseJobApi.submitAddVol).toHaveBeenCalledWith('h1', 'demodb', expect.objectContaining({ purpose: 'temp' }));
});
