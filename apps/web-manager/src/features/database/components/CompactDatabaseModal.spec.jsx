import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// layoutSlice reads the OS theme at import time; jsdom has no matchMedia.
vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
const mocks = vi.hoisted(() => ({ runJob: vi.fn(), submitCompact: vi.fn() }));
vi.mock('../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../../../infrastructure/hooks/useCmsJob', () => ({
  useCmsJob: () => ({ runJob: mocks.runJob, background: vi.fn(), wasBackgrounded: () => false }),
}));
vi.mock('../databaseJobApi', () => ({ databaseJobApi: { submitCompact: mocks.submitCompact } }));
import CompactDatabaseModal from './CompactDatabaseModal';
import uiReducer from '../databaseUISlice';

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

const render = (uiLocale) => act(async () => {
  const fixed = {
    user: { preferences: { uiLocale } },
    host: { selectedHostUid: 'host-1' },
    database: { selectedDatabase: 'demodb' },
  };
  const store = configureStore({
    reducer: {
      ...Object.fromEntries(Object.entries(fixed).map(([key, value]) => [key, () => value])),
      databaseUI: uiReducer,
    },
    preloadedState: { databaseUI: { ...uiReducer(undefined, { type: 'init' }), isCompactDatabaseModalOpen: true } },
  });
  root.render(<Provider store={store}><CompactDatabaseModal /></Provider>);
});
const byTestId = (id) => container.querySelector(`[data-testid="${id}"]`);
const click = (el) => act(async () => el.click());
const stepState = (key) => byTestId(`compact-database-wizard-steps-${key}`).dataset.state;
// The options step, then the review, where the run button is.
const run = async () => {
  await click(byTestId('compact-database-wizard-next'));
  await click(byTestId('compact-database-run-btn'));
};

it.each([
  ['en', 'Compaction Complete', 'Optimization Complete'],
  ['ko', '공간 정리 완료', '최적화 완료'],
])('says compaction, not optimization, when it finishes (%s)', async (locale, done, optimization) => {
  mocks.runJob.mockResolvedValue({ jobId: 'job-1', jobStatus: 'succeeded', result: {} });
  await render(locale);
  await run();

  expect(container.textContent).toContain(done);
  expect(container.textContent).not.toContain(optimization);
});

it('goes through the options and the review before it runs, and sends what was chosen', async () => {
  mocks.runJob.mockResolvedValue({ jobId: 'job-1', jobStatus: 'succeeded', result: {} });
  await render('en');
  // The options step: no run button yet.
  expect(stepState('options')).toBe('current');
  expect(byTestId('compact-database-run-btn')).toBeNull();
  await click(container.querySelector('input[type="checkbox"]'));
  await click(byTestId('compact-database-wizard-next'));
  // The review: what will run, and the way back to the options.
  expect(stepState('review')).toBe('current');
  expect(byTestId('compact-database-review-database').textContent).toBe('demodb');
  expect(byTestId('compact-database-review-verbose').textContent).toBe('Yes');
  await click(byTestId('compact-database-wizard-back'));
  expect(stepState('options')).toBe('current');
  expect(container.querySelector('input[type="checkbox"]').checked).toBe(true);
  await click(byTestId('compact-database-wizard-next'));
  await click(byTestId('compact-database-run-btn'));
  expect(stepState('result')).toBe('current');
  await mocks.runJob.mock.calls[0][0]();
  expect(mocks.submitCompact).toHaveBeenCalledWith('host-1', 'demodb', { verbose: 'y' });
});

it('shows a failure as the result, and goes back to the options with the values kept', async () => {
  mocks.runJob.mockRejectedValue(new Error('compactdb failed'));
  await render('en');
  await click(container.querySelector('input[type="checkbox"]'));
  await run();
  expect(stepState('result')).toBe('current');
  expect(container.textContent).toContain('Compaction Failed');
  await click(byTestId('compact-database-wizard-back-to-input'));
  expect(stepState('options')).toBe('current');
  expect(container.querySelector('input[type="checkbox"]').checked).toBe(true);
});
