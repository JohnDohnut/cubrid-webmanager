import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// layoutSlice reads the OS theme at import time; jsdom has no matchMedia.
vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

const mocks = vi.hoisted(() => ({ fetchSpaceInfo: vi.fn(), submitAddVol: vi.fn() }));
vi.mock('../databaseSlice', () => ({
  closeAddVolumeModal: () => ({ type: 'test/close' }),
  volumesChanged: () => ({ type: 'test/volumesChanged' }),
  fetchDatabaseSpaceInfo: (arg) => {
    mocks.fetchSpaceInfo(arg);
    return { type: 'test/fetchSpaceInfo' };
  },
}));
vi.mock('../databaseApi', () => ({ databaseApi: { getAddVolStatus: vi.fn().mockResolvedValue({ freespace: '100', volpath: '/data/demodb' }) } }));
vi.mock('../databaseJobApi', () => ({ databaseJobApi: { submitAddVol: mocks.submitAddVol } }));
vi.mock('../../../infrastructure/hooks/useCmsJob', () => ({
  useCmsJob: () => ({ runJob: (fn) => fn(), background: vi.fn(), wasBackgrounded: () => false }),
}));

import AddVolumeModal from './AddVolumeModal';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  mocks.submitAddVol.mockResolvedValue({});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const render = async (pagesize) => {
  const state = {
    databaseUI: { isAddVolumeModalOpen: true },
    database: { selectedDatabase: 'demodb' },
    host: { selectedHostUid: 'h1' },
    databaseMonitoring: { spaceInfo: pagesize ? { 'h1:demodb': { pagesize: String(pagesize) } } : {} },
    user: { preferences: { uiLocale: 'en' } },
    layout: { statusModal: { isOpen: false } },
  };
  const store = configureStore({ reducer: (s = state) => s });
  await act(async () => root.render(<Provider store={store}><AddVolumeModal /></Provider>));
  await act(() => Promise.resolve());
};
const pageCount = () => container.ownerDocument.querySelector('[aria-labelledby="add-volume-page-count-label"] span').textContent;

it.each([[4096, '131,072'], [16384, '32,768'], [8192, '65,536']])('counts the pages of 512 MiB with the database\'s own page size (%i bytes)', async (pagesize, pages) => {
  await render(pagesize);
  expect(pageCount()).toBe(pages);
  expect(mocks.fetchSpaceInfo).not.toHaveBeenCalled();
});

it('reads the space info for the page size when it is not known yet, and shows no count until then', async () => {
  await render(null);
  expect(pageCount()).toBe('-');
  expect(mocks.fetchSpaceInfo).toHaveBeenCalledWith({ hostUid: 'h1', dbname: 'demodb' });
});

it('sends the count with the database\'s own page size', async () => {
  await render(4096);
  await act(async () => container.ownerDocument.querySelector('[data-testid="add-volume-save-btn"]').click());
  expect(mocks.submitAddVol).toHaveBeenCalledWith('h1', 'demodb', expect.objectContaining({ numberofpages: '131072', size_need_mb: '512.000(MB)' }));
});
