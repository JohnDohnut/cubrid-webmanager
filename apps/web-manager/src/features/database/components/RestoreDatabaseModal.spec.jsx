import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import RestoreDatabaseModal from './RestoreDatabaseModal';
import uiReducer from '../databaseUISlice';
import databaseCoreReducer from '../databaseCoreSlice';
import databaseOperationReducer from '../databaseOperationSlice';
import { CmsJobProvider } from '../../../infrastructure/context/CmsJobContext';
import { ConfirmProvider } from '../../../infrastructure/context/ConfirmContext';
import { CM } from '../../../constants/cmLabels';

const mocks = vi.hoisted(() => ({ submitRestore: vi.fn(), run: vi.fn(), getBackupList: vi.fn() }));
vi.mock('../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../databaseJobApi', async importOriginal => ({
  ...await importOriginal(),
  databaseJobApi: { submitRestore: mocks.submitRestore, listRecent: async () => [] },
}));
vi.mock('../../../infrastructure/services/cmsJobRunner', () => ({
  runCmsJobInBackground: mocks.run, isCmsJobPolling: () => false,
  cancelAllCmsJobPolls: vi.fn(), cancelCmsJobPoll: vi.fn(),
}));
vi.mock('../databaseApi', () => ({ databaseApi: { getBackupList: mocks.getBackupList } }));
// The tray's shared result popup isn't under test here.
vi.mock('../../../infrastructure/cmsJob/JobResultModal', () => ({ JobResultModal: () => null }));

let container;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  // The modal fills the restore date and time with "now"; pin it so the
  // specific-time case has fixed values. Only Date is faked: timers stay real.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 2, 15, 10, 30));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const fixed = {
    auth: { isAuthenticated: true }, user: { preferences: { uiLocale: 'en' } },
    host: { selectedHostUid: 'host-1' },
  };
  const store = configureStore({
    reducer: {
      ...Object.fromEntries(Object.entries(fixed).map(([key, value]) => [key, () => value])),
      database: databaseCoreReducer,
      databaseUI: uiReducer,
      databaseOperation: databaseOperationReducer,
    },
    preloadedState: {
      database: {
        ...databaseCoreReducer(undefined, { type: 'init' }),
        activeHostUid: 'host-1',
        selectedDatabase: 'demodb',
        databasesByHost: { 'host-1': [{ dbname: 'demodb', dbdir: '/db/demodb' }] },
      },
      databaseUI: { ...uiReducer(undefined, { type: 'init' }), isRestoreDatabaseModalOpen: true },
    },
  });
  // One L0 and one L1 backup in the same folder; the modal fills each level's
  // path field with the folder of its latest backup.
  mocks.getBackupList.mockResolvedValue({
    level0: [{ date: '2026.03.01.09.00.00', pathname: '/backup/demodb/demodb_bk0v000' }],
    level1: [{ date: '2026.03.10.09.00.00', pathname: '/backup/demodb/demodb_bk1v000' }],
  });
  mocks.submitRestore.mockResolvedValue({ jobId: 'job-1' });
  mocks.run.mockResolvedValue({ jobId: 'job-1', type: 'restore', dbname: 'demodb', jobStatus: 'succeeded', result: { success: true } });
  return act(async () => root.render(
    <Provider store={store}><ConfirmProvider><CmsJobProvider><RestoreDatabaseModal /></CmsJobProvider></ConfirmProvider></Provider>
  ));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
const click = (el) => act(async () => el.click());
const checkboxLabelled = (text) => [...document.querySelectorAll('label')]
  .find((label) => label.textContent.includes(text))
  .querySelector('input[type="checkbox"]');

const toReview = async () => {
  await click(byTestId('restore-database-wizard-next'));
  await click(byTestId('restore-database-wizard-next'));
};

it('shows what the restore will overwrite, naming the database, on the review before it starts', async () => {
  expect(byTestId('restore-database-execute-btn')).toBeNull();
  await toReview();
  const review = byTestId('restore-database-review');
  expect(review).not.toBeNull();
  expect(review.textContent).toContain(CM.restoreConfirmTitle('demodb'));
  expect(review.textContent).toContain(CM.restoreConfirmOverwrite('demodb'));
  expect(byTestId('restore-database-review-backup').textContent).toBe(CM.restoreConfirmBackupFromInfo);
  expect(byTestId('restore-database-review-restore-to').textContent).toBe(CM.backupTimeLabel);
  expect(mocks.submitRestore).not.toHaveBeenCalled();
});

it('starts nothing when the user goes back from the review', async () => {
  await toReview();
  await click(byTestId('restore-database-wizard-back'));
  expect(byTestId('restore-database-review')).toBeNull();
  expect(byTestId('restore-database-execute-btn')).toBeNull();
  expect(mocks.submitRestore).not.toHaveBeenCalled();
});

it('submits the restore from the review', async () => {
  await toReview();
  await click(byTestId('restore-database-execute-btn'));
  expect(mocks.submitRestore).toHaveBeenCalledTimes(1);
  expect(mocks.submitRestore).toHaveBeenCalledWith('host-1', 'demodb', {
    date: 'backuptime', level: '0', partial: 'n', pathname: 'none', recoverypath: 'none',
  });
});

it('shows the picked backup and restore time on the review, and sends the same values', async () => {
  await click(checkboxLabelled(CM.selectBackupInfoLabel));
  await click(document.querySelector('input[name="manualBackupLevel"][value="1"]'));
  await click(document.querySelector('input[name="recoveryTimeType"][value="specificTime"]'));
  await toReview();
  expect(byTestId('restore-database-review-backup').textContent).toBe('L1 · /backup/demodb');
  expect(byTestId('restore-database-review-restore-to').textContent).toBe('2026-03-15 10:30');

  await click(byTestId('restore-database-execute-btn'));
  expect(mocks.submitRestore).toHaveBeenCalledWith('host-1', 'demodb', {
    date: '15-03-2026:10:30:00', level: '1', partial: 'n', pathname: '/backup/demodb', recoverypath: 'none',
  });
});

it('holds the recovery path step until a path is given when the path is to change', async () => {
  await click(byTestId('restore-database-wizard-next'));
  await click(checkboxLabelled(CM.changeRestorePathLabel));
  const pathInput = document.querySelector('input[placeholder="' + CM.recoveryPathPlaceholder + '"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(pathInput, '');
    pathInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(byTestId('restore-database-wizard-next').disabled).toBe(true);
  expect(document.body.textContent).toContain(CM.errRecoveryPath);

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(pathInput, '/restore/demodb');
    pathInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(byTestId('restore-database-wizard-next'));
  expect(byTestId('restore-database-review-recovery-path').textContent).toBe('/restore/demodb');
  await click(byTestId('restore-database-execute-btn'));
  expect(mocks.submitRestore).toHaveBeenCalledWith('host-1', 'demodb', expect.objectContaining({ recoverypath: '/restore/demodb' }));
});
