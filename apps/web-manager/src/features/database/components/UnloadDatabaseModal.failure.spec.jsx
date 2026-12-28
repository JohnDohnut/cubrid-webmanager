import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UnloadDatabaseModal from './UnloadDatabaseModal';
import { CM } from '../../../constants/cmLabels';

const mocks = vi.hoisted(() => ({ submitUnload: vi.fn(), getClassInfo: vi.fn() }));
vi.mock('../../../api/apiClient', () => ({ default: { defaults: { headers: { common: {} } } } }));
vi.mock('../databaseApi', () => ({ databaseApi: { getClassInfo: mocks.getClassInfo } }));
vi.mock('../databaseJobApi', () => ({ databaseJobApi: { submitUnload: mocks.submitUnload } }));
vi.mock('../../../infrastructure/hooks/useCmsJob', () => ({
  useCmsJob: () => ({ runJob: submit => submit(), background: () => {}, wasBackgrounded: () => false }),
}));

const classInfo = (...names) => ({ userclass: [{ class: names.map(classname => ({ classname })) }] });

let root, container;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  mocks.getClassInfo.mockResolvedValue(classInfo('t1', 't2'));
  mocks.submitUnload.mockResolvedValue({ result: {} });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const render = async ({ dbdir = '/db/testdb' } = {}) => {
  const fixed = {
    user: { preferences: { uiLocale: 'en' } },
    host: { selectedHostUid: 'host-1' },
    databaseUI: { isUnloadDatabaseModalOpen: true },
    database: {
      selectedDatabase: 'testdb',
      databasesByHost: { 'host-1': [{ dbname: 'testdb', dbdir }] },
      activeDatabasesByHost: {},
    },
  };
  const store = configureStore({ reducer: Object.fromEntries(Object.entries(fixed).map(([key, value]) => [key, () => value])) });
  await act(async () => root.render(<Provider store={store}><UnloadDatabaseModal /></Provider>));
};
const click = element => act(async () => element.click());
const byTestId = id => container.querySelector(`[data-testid="${id}"]`);

const radio = (name, value) => container.querySelector(`input[type="radio"][name="${name}"][value="${value}"]`);
const pick = element => act(async () => {
  element.click();
});
const type = (element, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
});

const next = () => click(byTestId('unload-database-wizard-next'));
const nextBtn = () => byTestId('unload-database-wizard-next');
const stepState = key => byTestId(`unload-database-wizard-steps-${key}`).dataset.state;

describe('why the unload cannot run', () => {
  it('shows no reason on any step while it can run', async () => {
    await render();
    for (const key of ['config', 'target', 'options']) {
      expect(stepState(key)).toBe('current');
      expect(nextBtn().disabled).toBe(false);
      expect(byTestId('unload-database-blocked-reason')).toBeNull();
      await next();
    }
    expect(stepState('review')).toBe('current');
    expect(byTestId('unload-database-run-btn').disabled).toBe(false);
    expect(byTestId('unload-database-blocked-reason')).toBeNull();
  });

  it('shows the reason next to the disabled Next button of the step it belongs to', async () => {
    await render();
    await next();
    await pick(radio('schemaScope', 'none'));
    await pick(radio('dataScope', 'none'));
    expect(nextBtn().disabled).toBe(true);
    expect(byTestId('unload-database-blocked-reason').textContent).toBe(CM.unloadNeedsScope);

    await pick(radio('dataScope', 'selected'));
    expect(byTestId('unload-database-blocked-reason')).toBeNull();
    const selectAll = [...container.querySelectorAll('label')]
      .find(label => label.textContent.trim() === CM.selectAll).querySelector('input[type="checkbox"]');
    await pick(selectAll);
    expect(nextBtn().disabled).toBe(true);
    expect(byTestId('unload-database-blocked-reason').textContent).toBe(CM.unloadNeedsTables);
  });

  it('says the table list is being read, not to choose a table, until it comes', async () => {
    let answer;
    mocks.getClassInfo.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await render();
    // Not the first step's business: it can be left.
    expect(byTestId('unload-database-blocked-reason')).toBeNull();
    await next();
    const reason = byTestId('unload-database-blocked-reason');
    expect(reason.textContent).toBe(CM.unloadTablesLoading);
    expect(reason.parentElement.className).not.toContain('text-rose');
    expect(nextBtn().disabled).toBe(true);
    await act(async () => answer(classInfo('t1')));
    expect(byTestId('unload-database-blocked-reason')).toBeNull();
    expect(nextBtn().disabled).toBe(false);
  });

  it('says there is no table to choose when the database has none', async () => {
    mocks.getClassInfo.mockResolvedValue(classInfo());
    await render();
    await next();
    expect(byTestId('unload-database-blocked-reason').textContent).toBe(CM.unloadNoTables);
    expect(nextBtn().disabled).toBe(true);
  });

  it('says the table list could not be read, not that there is no table, when the read fails', async () => {
    mocks.getClassInfo.mockRejectedValue(new Error('CMS is not reachable'));
    await render();
    await next();
    expect(byTestId('unload-database-blocked-reason').textContent).toBe(CM.tableListLoadFailed);
    expect(nextBtn().disabled).toBe(true);
  });

  it('names a missing target directory on the first step', async () => {
    await render();
    await type(container.querySelector('input[name="targetDirectory"]'), '');
    expect(stepState('config')).toBe('current');
    expect(nextBtn().disabled).toBe(true);
    expect(byTestId('unload-database-blocked-reason').textContent).toBe(CM.unloadNeedsTargetDirectory);
  });
});

describe('the unload steps', () => {
  it('reviews what was chosen before it runs, and sends the same', async () => {
    await render();
    await next();
    await next();
    await next();
    expect(byTestId('unload-database-review-directory').textContent).toBe('/db/testdb');
    expect(byTestId('unload-database-review-schema').textContent).toBe(CM.all);
    expect(byTestId('unload-database-review-data').textContent).toBe(CM.selectedTables);
    expect(byTestId('unload-database-review-tables').textContent).toBe('t1, t2');
    expect(container.querySelector('input[type="password"]')).toBeNull();
    // Back to the options, and on again.
    await click(byTestId('unload-database-wizard-back'));
    expect(stepState('options')).toBe('current');
    await next();
    await click(byTestId('unload-database-run-btn'));
    expect(mocks.submitUnload).toHaveBeenCalledWith('host-1', 'testdb', expect.objectContaining({
      targetdir: '/db/testdb', isSchemaIncluded: true, isDataIncluded: true, class: [], ref: 'no', classonly: 'no',
    }));
  });
});

describe('a failed unload', () => {
  it('shows the error CMS gave instead of a fixed checklist, and goes back to the first step with the values kept', async () => {
    mocks.submitUnload.mockRejectedValue(Object.assign(new Error('Permission denied: /out'), { jobTerminalFailure: true }));
    await render();
    await type(container.querySelector('input[name="targetDirectory"]'), '/out');
    await next();
    await next();
    await next();
    await click(byTestId('unload-database-run-btn'));
    expect(container.textContent).toContain('Permission denied: /out');
    expect(container.textContent).not.toContain(CM.thingsToCheck);
    expect(byTestId('modal-status-retry-btn')).not.toBeNull();
    await click(byTestId('unload-database-wizard-back-to-input'));
    expect(stepState('config')).toBe('current');
    expect(container.querySelector('input[name="targetDirectory"]').value).toBe('/out');
  });
});
