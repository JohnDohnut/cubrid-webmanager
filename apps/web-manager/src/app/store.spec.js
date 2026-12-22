import { afterEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  window.matchMedia ??= () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
});
import { store } from './store';
import { updatePreferences } from '../features/user/userSlice';
import { revokeHostLogin } from '../features/host/hostSlice';

afterEach(() => store.dispatch({ type: 'auth/logout' }));

const saved = { dashboardInterval: 10, brokerStatusInterval: 7, serviceVolumeInterval: 120, uiLocale: 'ko' };

it('keeps the account preferences when one host is disconnected, and starts its host data anew', () => {
  store.dispatch(updatePreferences.fulfilled(saved, 'r1', saved));
  store.dispatch({ type: 'user/fetchDatabaseUsers/fulfilled', payload: { dbname: 'db1', users: ['dba'] }, meta: { arg: { hostUid: 'h1', dbname: 'db1' } } });
  expect(Object.keys(store.getState().user.databaseUsers)).toHaveLength(1);

  store.dispatch(revokeHostLogin('h1'));

  expect(store.getState().user.preferences).toEqual(saved);
  expect(store.getState().user.databaseUsers).toEqual({});
});

it('drops them on a sign-out of the app', () => {
  store.dispatch(updatePreferences.fulfilled(saved, 'r1', saved));
  store.dispatch({ type: 'auth/logout' });
  expect(store.getState().user.preferences.dashboardInterval).toBe(3);
});
