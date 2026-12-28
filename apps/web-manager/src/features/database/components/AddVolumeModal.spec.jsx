import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CM } from '../../../constants/cmLabels';

// layoutSlice reads the OS theme at import time; jsdom has no matchMedia.
vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
const mocks = vi.hoisted(() => ({ submitAddVol: vi.fn(), getAddVolStatus: vi.fn() }));
vi.mock('../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../databaseApi', () => ({ databaseApi: { getAddVolStatus: mocks.getAddVolStatus } }));
vi.mock('../databaseJobApi', () => ({ databaseJobApi: { submitAddVol: mocks.submitAddVol } }));
vi.mock('../../../infrastructure/hooks/useCmsJob', () => ({
  useCmsJob: () => ({ runJob: submit => submit(), background: () => {}, wasBackgrounded: () => false }),
}));
vi.mock('../databaseSlice', () => ({
  closeAddVolumeModal: () => ({ type: 'test/close' }),
  fetchDatabaseSpaceInfo: (arg) => ({ type: 'test/spaceInfo', payload: arg }),
  volumesChanged: (hostUid) => ({ type: 'test/volumesChanged', payload: hostUid }),
}));
import AddVolumeModal from './AddVolumeModal';

let container;
let root;
let dispatched;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  mocks.getAddVolStatus.mockResolvedValue({ freespace: '1024', volpath: '/db/demodb' });
  mocks.submitAddVol.mockResolvedValue({ jobId: 'job-1', jobStatus: 'succeeded' });
  dispatched = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const render = () => act(async () => {
  const fixed = {
    user: { preferences: { uiLocale: 'en' } },
    host: { selectedHostUid: 'host-1' },
    database: { selectedDatabase: 'demodb' },
    databaseUI: { isAddVolumeModalOpen: true },
  };
  const store = configureStore({
    reducer: Object.fromEntries(Object.entries(fixed).map(([key, value]) => [key, (state = value, action) => { dispatched.push(action.type); return state; }])),
  });
  root.render(<Provider store={store}><AddVolumeModal /></Provider>);
});
const byTestId = (id) => container.querySelector(`[data-testid="${id}"]`);
const click = (el) => act(async () => el.click());
const type = (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const next = () => click(byTestId('add-volume-wizard-next'));
const nextBtn = () => byTestId('add-volume-wizard-next');
const stepState = (key) => byTestId(`add-volume-wizard-steps-${key}`).dataset.state;
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

it('goes through the type, the size and the path, reviews them, and sends what was chosen', async () => {
  await render();
  expect(stepState('type')).toBe('current');
  expect(byTestId('add-volume-save-btn')).toBeNull();
  await click(container.querySelector('[role="radio"][aria-checked="false"]'));
  await next();

  expect(stepState('size')).toBe('current');
  await click(button('1 G'));
  await next();

  expect(stepState('path')).toBe('current');
  expect(container.querySelector('input[placeholder="/var/lib/cubrid/volumes"]').value).toBe('/db/demodb');
  await next();

  expect(stepState('review')).toBe('current');
  expect(byTestId('add-volume-review-database').textContent).toBe('demodb');
  expect(byTestId('add-volume-review-type').textContent).toBe(CM.volumeTypeTemp);
  expect(byTestId('add-volume-review-size').textContent).toBe('1024 M');
  expect(byTestId('add-volume-review-pages').textContent).toBe((65536).toLocaleString());
  expect(byTestId('add-volume-review-path').textContent).toBe('/db/demodb');
  expect(container.textContent).toContain(CM.addVolumeNote);

  await click(byTestId('add-volume-save-btn'));
  expect(mocks.submitAddVol).toHaveBeenCalledWith('host-1', 'demodb', {
    volname: '', purpose: 'temp', path: '/db/demodb', numberofpages: '65536', size_need_mb: '1024.000(MB)',
  });
  expect(stepState('result')).toBe('current');
  expect(container.textContent).toContain(CM.storageExpanded);
  expect(dispatched).toContain('test/spaceInfo');
  expect(dispatched).toContain('test/volumesChanged');
});

it('does not leave the size step with a size that cannot be, nor the path step without a path', async () => {
  await render();
  await next();
  await type(byTestId('add-volume-size-input'), '0');
  expect(nextBtn().disabled).toBe(true);
  await type(byTestId('add-volume-size-input'), '256');
  expect(nextBtn().disabled).toBe(false);
  await next();
  await type(container.querySelector('input[placeholder="/var/lib/cubrid/volumes"]'), '');
  expect(nextBtn().disabled).toBe(true);
  // Back to the size: what was typed is kept.
  await click(byTestId('add-volume-wizard-back'));
  expect(byTestId('add-volume-size-input').value).toBe('256');
});

it('shows a failure as the result, and goes back to the first step with the values kept', async () => {
  mocks.submitAddVol.mockRejectedValue(new Error('addvoldb failed'));
  await render();
  await next();
  await click(button('4 G'));
  await next();
  await next();
  await click(byTestId('add-volume-save-btn'));
  expect(stepState('result')).toBe('current');
  expect(container.textContent).toContain(CM.scalingFailed);
  await click(byTestId('add-volume-wizard-back-to-input'));
  expect(stepState('type')).toBe('current');
  await next();
  expect(byTestId('add-volume-size-input').value).toBe('4096');
});
