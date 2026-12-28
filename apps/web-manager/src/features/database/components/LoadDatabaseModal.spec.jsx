import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoadDatabaseModal from './LoadDatabaseModal';
import { CM } from '../../../constants/cmLabels';

const mocks = vi.hoisted(() => ({ submitLoad: vi.fn(), getUnloadInfo: vi.fn(), runOptions: vi.fn() }));
vi.mock('../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../databaseApi', () => ({ databaseApi: { getUnloadInfo: mocks.getUnloadInfo } }));
vi.mock('../databaseJobApi', () => ({ databaseJobApi: { submitLoad: mocks.submitLoad } }));
vi.mock('../../../infrastructure/hooks/useCmsJob', () => ({
  useCmsJob: () => ({ runJob: (submit, options) => { mocks.runOptions(options); return submit(); }, background: () => {}, wasBackgrounded: () => false }),
}));

let root, container;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  mocks.getUnloadInfo.mockResolvedValue({ database: [{ dbname: 'testdb', object: '/server/dump_objects;2026-10-29' }] });
  mocks.submitLoad.mockResolvedValue({ result: {} });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});
const click = element => act(async () => element.click());
const field = name => container.querySelector(`input[aria-label="${CM[name]}"]`);
const checkbox = name => [...container.querySelectorAll('label')]
  .find(label => label.textContent.trim() === CM[name])?.querySelector('input[type="checkbox"]');
const type = (element, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
});
let store;
const open = async ({ loggedIn = true } = {}) => {
  const fixed = {
    user: { preferences: { uiLocale: 'en' } },
    host: { selectedHostUid: 'host-1' },
    databaseUI: { isLoadDatabaseModalOpen: true },
    database: { selectedDatabase: 'testdb', activeDatabasesByHost: {}, loggedInDatabases: loggedIn ? ['host-1:testdb'] : [] },
  };
  store = configureStore({ reducer: {
    ...Object.fromEntries(Object.entries(fixed).map(([key, value]) => [key, () => value])),
    database: (state = fixed.database, action) => (action.type === 'test/started'
      ? { ...state, activeDatabasesByHost: { 'host-1': ['testdb'] } } : state),
  } });
  await act(async () => root.render(<Provider store={store}><LoadDatabaseModal /></Provider>));
};
const byTestId = id => container.querySelector(`[data-testid="${id}"]`);
const nextButton = () => byTestId('load-database-wizard-next');
const next = () => click(nextButton());
const stepState = key => byTestId(`load-database-wizard-steps-${key}`).dataset.state;
// Opens the window and goes to the options step, with a file chosen from the list on the way.
const render = async () => {
  await open();
  await next();
  await click(container.querySelector('tbody input[type="checkbox"]'));
  await next();
};
const runButton = () => byTestId('load-database-run-btn');
// From the options step: the review, then the run.
const run = async () => {
  await next();
  await click(runButton());
};

describe('load count limits', () => {
  it('sets integer input constraints without duplicate range hints', async () => {
    await render();
    for (const name of ['estimatedInstances', 'insertionCountPeriodicCommit']) {
      expect(field(name).min).toBe('1');
      expect(field(name).max).toBe('2147483647');
      expect(field(name).step).toBe('1');
    }
    expect(container.textContent).not.toContain(CM.loadCountRange(1, 2147483647));
  });

  it.each(['estimatedInstances', 'insertionCountPeriodicCommit'])('rejects overflow and invalid values for %s', async name => {
    await render();
    if (name === 'estimatedInstances') await click(checkbox(name));
    for (const value of ['2147483648', '0', '-1', '1.5', '1e3']) {
      await type(field(name), value);
      expect(nextButton().disabled).toBe(true);
      expect(container.textContent.split(CM.loadCountRange(1, 2147483647))).toHaveLength(2);
      expect(byTestId('load-database-blocked-reason').textContent).toContain(CM.loadCountRange(1, 2147483647));
      await click(nextButton());
      expect(stepState('options')).toBe('current');
      await act(async () => field(name).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
      expect(mocks.submitLoad).not.toHaveBeenCalled();
    }
  });

  it.each(['1', '2147483647'])('submits the boundary value %s unchanged', async value => {
    await render();
    await click(checkbox('estimatedInstances'));
    await type(field('estimatedInstances'), value);
    await type(field('insertionCountPeriodicCommit'), value);
    expect(nextButton().disabled).toBe(false);
    await run();
    expect(mocks.submitLoad).toHaveBeenCalledWith('host-1', 'testdb', expect.objectContaining({ estimated: value, period: value }));
  });

  it('ignores disabled count fields and sends none', async () => {
    await render();
    await click(checkbox('estimatedInstances'));
    await type(field('estimatedInstances'), '2147483648');
    await type(field('insertionCountPeriodicCommit'), '2147483648');
    expect(nextButton().disabled).toBe(true);
    await click(checkbox('estimatedInstances'));
    await click(checkbox('insertionCountPeriodicCommit'));
    expect(nextButton().disabled).toBe(false);
    await run();
    expect(mocks.submitLoad).toHaveBeenCalledWith('host-1', 'testdb', expect.objectContaining({ estimated: 'none', period: 'none' }));
  });
});

describe('load without logging', () => {
  const ranAndFailed = () => Object.assign(new Error('loaddb failed with exit status: 3'), {
    jobTerminalFailure: true,
    job: { jobStatus: 'failed', error: { message: 'loaddb failed with exit status: 3', cmsNote: 'loaddb failed with exit status: 3' } },
  });
  const retryButton = () => container.querySelector('[data-testid="modal-status-retry-btn"]');

  it('warns while "No log" is checked', async () => {
    await render();
    expect(container.querySelector('[data-testid="load-nolog-warning"]')).toBeNull();
    await click(checkbox('noLog'));
    expect(container.querySelector('[data-testid="load-nolog-warning"]').textContent).toContain(CM.loadNoLogWarning);
    await click(checkbox('noLog'));
    expect(container.querySelector('[data-testid="load-nolog-warning"]')).toBeNull();
  });

  it('a failed load without logging points to a backup and offers no retry', async () => {
    mocks.submitLoad.mockRejectedValue(ranAndFailed());
    await render();
    await click(checkbox('noLog'));
    await run();
    expect(mocks.submitLoad).toHaveBeenCalledWith('host-1', 'testdb', expect.objectContaining({ nolog: 'yes' }));
    expect(container.textContent).toContain(CM.loadNoLogFailedGuidance[0]);
    for (const line of CM.loadDbGuidance) expect(container.textContent).not.toContain(line);
    expect(retryButton()).toBeNull();
  });

  it('gives the background result the same backup guidance, for a load without logging that ran', async () => {
    mocks.submitLoad.mockResolvedValue({ jobId: 'job-1' });
    await render();
    await click(checkbox('noLog'));
    await run();
    const { failureGuidance } = mocks.runOptions.mock.calls.at(-1)[0];
    expect(failureGuidance({ jobStatus: 'failed', error: { message: 'loaddb failed with exit status: 3' } })).toBe('loadNoLogFailedGuidance');
    expect(failureGuidance({ jobStatus: 'failed', error: { message: 'CMS operation failed' }, result: { log: ['Error occurred during object loading.'] } })).toBe('loadNoLogFailedGuidance');
    expect(failureGuidance({ jobStatus: 'failed', error: { message: 'file does not exists: /tmp/no_such_schema', cmsNote: 'file does not exists: /tmp/no_such_schema' } })).toBeUndefined();
    expect(failureGuidance({ jobStatus: 'failed', error: { code: 'JOB_INTERRUPTED', message: 'The job was interrupted.' } })).toBeUndefined();
    expect(failureGuidance({ jobStatus: 'failed', error: { code: 'MISSING_DB_CREDENTIALS' } })).toBeUndefined();
    expect(failureGuidance({ jobStatus: 'failed', error: { message: 'loaddb failed with exit status: 3' }, result: { log: ['Time: 12/23/26 10:00:00.000 - ERROR *** ERROR CODE = -1385, Tran = -1, EID = 1', 'Invalid username or password.'] } })).toBeUndefined();
  });

  it('leaves the background result its usual guidance for a load with logging', async () => {
    mocks.submitLoad.mockResolvedValue({ jobId: 'job-1' });
    await render();
    await run();
    expect(mocks.runOptions.mock.calls.at(-1)[0].failureGuidance).toBeUndefined();
  });

  it('a failed load with logging keeps the usual guidance and retry', async () => {
    mocks.submitLoad.mockRejectedValue(ranAndFailed());
    await render();
    await run();
    expect(container.textContent).toContain(CM.loadDbGuidance[0]);
    expect(container.textContent).not.toContain(CM.loadNoLogFailedGuidance[0]);
    expect(retryButton()).not.toBeNull();
  });

  it.each([
    ['the server had no login', { jobStatus: 'failed', error: { code: 'MISSING_DB_CREDENTIALS' } }],
    ['the database refused the login', { jobStatus: 'failed', error: { message: 'loaddb failed with exit status: 3' }, result: { log: ['Time: 12/23/26 10:00:00.000 - ERROR *** ERROR CODE = -1385, Tran = -1, EID = 1', 'Invalid username or password.'] } }],
    ['the database refused the login, in Korean', { jobStatus: 'failed', error: { message: 'loaddb failed with exit status: 3' }, result: { log: ['유효하지 않은 사용자명 또는 비밀번호입니다.'] } }],
    ['CMS found no such file', { jobStatus: 'failed', error: { code: 'REQUEST_FAILED', message: 'file does not exists: /tmp/no_such_schema', cmsNote: 'file does not exists: /tmp/no_such_schema' } }],
    ['CMS found the database running', { jobStatus: 'failed', error: { code: 'REQUEST_FAILED', message: 'Database(testdb) is active state.', cmsNote: 'Database(testdb) is active state.' } }],
    ['the server refused an HA database', { jobStatus: 'failed', error: { code: 'LOAD_NOT_SUPPORTED_FOR_HA_DATABASE', message: 'Load is not supported for an HA database.' } }],
    ['the job was interrupted', { jobStatus: 'failed', error: { code: 'JOB_INTERRUPTED', message: 'The job was interrupted.' } }],
  ])('a load turned away before it ran (%s) is not called damaged', async (_why, job) => {
    mocks.submitLoad.mockRejectedValue(Object.assign(ranAndFailed(), { job }));
    await render();
    await click(checkbox('noLog'));
    await run();
    expect(container.textContent).not.toContain(CM.loadNoLogFailedGuidance[0]);
    expect(retryButton()).not.toBeNull();
  });

  it('a load whose end could not be read is not called damaged', async () => {
    mocks.submitLoad.mockRejectedValue(Object.assign(new Error('Network Error'), { jobStatusUnavailable: true }));
    await render();
    await click(checkbox('noLog'));
    await run();
    expect(container.textContent).not.toContain(CM.loadNoLogFailedGuidance[0]);
  });

  it('a request turned away before the load started keeps the retry', async () => {
    mocks.submitLoad.mockRejectedValue(new Error('Another operation is in progress'));
    await render();
    await click(checkbox('noLog'));
    await run();
    expect(container.textContent).not.toContain(CM.loadNoLogFailedGuidance[0]);
    expect(retryButton()).not.toBeNull();
  });
});

describe('the load steps', () => {
  it('asks to log in first, with no steps, when the database was not logged in to', async () => {
    await open({ loggedIn: false });
    expect(container.textContent).toContain(CM.loadDbLoginRequiredTitle);
    expect(nextButton()).toBeNull();
    expect(byTestId('load-database-wizard-steps-config')).toBeNull();
  });

  it('asks for the files on their own step, and blocks it with its own reason', async () => {
    await open();
    expect(stepState('config')).toBe('current');
    // Nothing chosen yet is the next step's business.
    expect(byTestId('load-database-blocked-reason')).toBeNull();
    expect(nextButton().disabled).toBe(false);
    await next();
    expect(stepState('source')).toBe('current');
    expect(byTestId('load-database-blocked-reason').textContent).toBe(CM.errNoSelectedPath);
    expect(nextButton().disabled).toBe(true);
    await click(container.querySelector('tbody input[type="checkbox"]'));
    expect(byTestId('load-database-blocked-reason')).toBeNull();
    expect(nextButton().disabled).toBe(false);
  });

  it('reviews what was chosen, with the warning of a load without logging, before it runs', async () => {
    await render();
    await click(checkbox('noLog'));
    await next();
    expect(stepState('review')).toBe('current');
    expect(byTestId('load-database-review-database').textContent).toBe('testdb');
    expect(byTestId('load-database-review-user').textContent).toBe('dba');
    expect(byTestId('load-database-review-object').textContent).toBe('/server/dump_objects');
    expect(byTestId('load-database-review-schema')).toBeNull();
    expect(byTestId('load-database-review-nolog').textContent).toBe(CM.yes);
    expect(byTestId('load-database-review-period').textContent).toBe('10000');
    expect(byTestId('load-review-nolog-warning').textContent).toContain(CM.loadNoLogWarning);
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(mocks.submitLoad).not.toHaveBeenCalled();
    await click(byTestId('load-database-wizard-back'));
    expect(stepState('options')).toBe('current');
  });

  it('says on the review why it cannot run, when the database was started after the first step', async () => {
    await render();
    await next();
    expect(stepState('review')).toBe('current');
    expect(runButton().disabled).toBe(false);
    expect(byTestId('load-database-blocked-reason')).toBeNull();
    await act(async () => store.dispatch({ type: 'test/started' }));
    expect(runButton().disabled).toBe(true);
    expect(byTestId('load-database-blocked-reason').textContent).toBe(CM.loadRequiresStoppedMsg);
  });

  it('goes back to the first step after a failure, with the values kept', async () => {
    mocks.submitLoad.mockRejectedValue(new Error('Another operation is in progress'));
    await render();
    await click(checkbox('dontUseOid'));
    await run();
    expect(stepState('result')).toBe('current');
    await click(byTestId('load-database-wizard-back-to-input'));
    expect(stepState('config')).toBe('current');
    await next();
    expect(container.querySelector('tbody input[type="checkbox"]').checked).toBe(true);
    await next();
    expect(checkbox('dontUseOid').checked).toBe(true);
  });
});
