import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AllowedDbDirsNotice from './AllowedDbDirsNotice';
import hostReducer, { forgetAllowedDbDirs, revokeHostLogin } from '../../host/hostSlice';

const mocks = vi.hoisted(() => ({ getHostConfig: vi.fn() }));
vi.mock('../../host/hostApi', () => ({ hostApi: { getHostConfig: mocks.getHostConfig } }));

const V115 = 'CUBRID 11.5.0 (11.5.0.0001-abcdef) (64bit release build for Linux)';
const V114 = 'CUBRID 11.4.5 (11.4.5.1907-7077e91) (64bit release build for Linux)';
const confReply = (lines) => ({ conflist: [{ confname: 'cmconf', confdata: lines }] });

let container;
let root;
let store;

const makeStore = ({ version = V115, locale = 'en' } = {}) => configureStore({
  reducer: {
    user: () => ({ preferences: { uiLocale: locale } }),
    host: hostReducer,
  },
  preloadedState: {
    host: {
      ...hostReducer(undefined, { type: 'init' }),
      selectedHostUid: 'host-1',
      hostEnvs: { 'host-1': { CUBRIDVER: version } },
    },
  },
});

const render = async (ui) => {
  await act(async () => {
    root.render(<Provider store={store}>{ui}</Provider>);
  });
};

const notices = () => container.querySelectorAll('[data-testid="allowed-db-dirs-notice"]');

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
});

describe('AllowedDbDirsNotice', () => {
  it('shows the directories of cm.conf for CMS 11.5.0', async () => {
    mocks.getHostConfig.mockResolvedValue(confReply(['[cm]', 'allowed_db_dirs=$CUBRID_DATABASES;/data/cubrid']));
    store = makeStore();
    await render(<AllowedDbDirsNotice hostUid="host-1" />);

    expect(mocks.getHostConfig).toHaveBeenCalledWith('host-1', 'cmconf');
    expect(notices()).toHaveLength(1);
    const text = notices()[0].textContent;
    expect(text).toContain("DB paths must be under allowed_db_dirs in the host's cm.conf:");
    expect([...notices()[0].querySelectorAll('code')].map((c) => c.textContent)).toEqual(['$CUBRID_DATABASES', '/data/cubrid']);
    expect(text).toContain("Don't show again");
  });

  it('shows $CUBRID_DATABASES when cm.conf has no allowed_db_dirs', async () => {
    mocks.getHostConfig.mockResolvedValue(confReply(['[cm]', 'cm_port=8001']));
    store = makeStore();
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    expect([...notices()[0].querySelectorAll('code')].map((c) => c.textContent)).toEqual(['$CUBRID_DATABASES']);
  });

  it('uses the Korean labels', async () => {
    mocks.getHostConfig.mockResolvedValue(confReply(['allowed_db_dirs=/data']));
    store = makeStore({ locale: 'ko' });
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    const text = notices()[0].textContent;
    expect(text).toContain('DB 경로는 호스트 cm.conf의 allowed_db_dirs 아래만 쓸 수 있습니다:');
    expect(text).toContain('다시 보지 않음');
  });

  it('is not shown, and cm.conf is not read, for a CMS before 11.5.0', async () => {
    store = makeStore({ version: V114 });
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    expect(notices()).toHaveLength(0);
    expect(mocks.getHostConfig).not.toHaveBeenCalled();
  });

  it('is not shown while the version is unknown', async () => {
    store = makeStore({ version: null });
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    expect(notices()).toHaveLength(0);
    expect(mocks.getHostConfig).not.toHaveBeenCalled();
  });

  it('is not shown when cm.conf cannot be read', async () => {
    mocks.getHostConfig.mockRejectedValue(new Error('no permission'));
    store = makeStore();
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    expect(notices()).toHaveLength(0);
    expect(store.getState().host.allowedDbDirs['host-1']).toBe(null);
  });

  it('hides after "Don\'t show again", in every modal, and stays hidden on the next open', async () => {
    mocks.getHostConfig.mockResolvedValue(confReply(['allowed_db_dirs=/data']));
    store = makeStore();
    await render(<><AllowedDbDirsNotice hostUid="host-1" /><AllowedDbDirsNotice hostUid="host-1" /></>);
    expect(notices()).toHaveLength(2);
    // Two notices of the same host share one read.
    expect(mocks.getHostConfig).toHaveBeenCalledTimes(1);

    await act(async () => {
      container.querySelector('[data-testid="allowed-db-dirs-notice-hide"]').click();
    });
    expect(notices()).toHaveLength(0);
    expect(localStorage.getItem('allowedDbDirsNoticeHidden')).toBe('true');

    await render(null);
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    expect(notices()).toHaveLength(0);
  });

  it('does not read cm.conf when it was hidden before', async () => {
    localStorage.setItem('allowedDbDirsNoticeHidden', 'true');
    store = makeStore();
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    expect(notices()).toHaveLength(0);
    expect(mocks.getHostConfig).not.toHaveBeenCalled();
  });

  it('reads cm.conf once per host, and again after a cm.conf save or a disconnect', async () => {
    mocks.getHostConfig.mockResolvedValue(confReply(['allowed_db_dirs=/first']));
    store = makeStore();
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    await render(null);
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    expect(mocks.getHostConfig).toHaveBeenCalledTimes(1);

    mocks.getHostConfig.mockResolvedValue(confReply(['allowed_db_dirs=/second']));
    await act(async () => { store.dispatch(forgetAllowedDbDirs('host-1')); });
    expect(mocks.getHostConfig).toHaveBeenCalledTimes(2);
    expect(notices()[0].querySelector('code').textContent).toBe('/second');

    await act(async () => { store.dispatch(revokeHostLogin('host-1')); });
    expect(store.getState().host.allowedDbDirs['host-1']).toBeUndefined();
  });

  it('keeps the answer of the latest read when cm.conf is saved during a read', async () => {
    const answers = [];
    mocks.getHostConfig.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    store = makeStore();
    await render(<AllowedDbDirsNotice hostUid="host-1" />);
    await act(async () => { store.dispatch(forgetAllowedDbDirs('host-1')); });
    expect(answers).toHaveLength(2);

    await act(async () => { answers[1](confReply(['allowed_db_dirs=/new'])); });
    await act(async () => { answers[0](confReply(['allowed_db_dirs=/old'])); });
    expect(store.getState().host.allowedDbDirs['host-1']).toEqual(['/new']);
    expect(notices()[0].querySelector('code').textContent).toBe('/new');
  });
});
