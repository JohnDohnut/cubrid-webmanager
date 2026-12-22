import { describe, expect, it, vi } from 'vitest';

vi.mock('./hostApi', () => ({ hostApi: { addCmsUser: vi.fn(), getOwnCmsAuthority: vi.fn() } }));
import { hostApi } from './hostApi';
import reducer, { addCmsUser, fetchOwnCmsAuthority, revokeHostLogin } from './hostSlice';

const run = async (thunk, state = { host: {} }) => {
  const actions = [];
  const dispatch = (a) => { actions.push(a); return a; };
  const result = await thunk(dispatch, () => state, undefined);
  return { result, actions };
};
const refusal = (data) => Object.assign(new Error('Request failed'), { response: { data } });

describe('adding a CMS user', () => {
  it('tells the window when the account was made but its permissions were not saved', async () => {
    hostApi.addCmsUser.mockRejectedValueOnce(refusal({ message: 'refused', data: { reason: 'PERMISSIONS_NOT_SAVED' } }));
    const { result } = await run(addCmsUser({ hostUid: 'h1', payload: {} }));
    expect(result.payload).toEqual({ message: 'refused', permissionsNotSaved: true });
  });

  it('gives only the text for any other refusal', async () => {
    hostApi.addCmsUser.mockRejectedValueOnce(refusal({ message: 'already exists' }));
    const { result } = await run(addCmsUser({ hostUid: 'h1', payload: {} }));
    expect(result.payload).toBe('already exists');
  });
});

describe("the connection account's CMS authority", () => {
  const known = { admin: false, bits: { dbc: false, dbo: true, brk: false, mon: false, job: true, var: false } };

  it('is read once per host, and again after a login', async () => {
    hostApi.getOwnCmsAuthority.mockResolvedValue(known);
    const read = await run(fetchOwnCmsAuthority({ hostUid: 'h1' }), { host: { cmsAuthority: {} } });
    expect(read.result.payload).toEqual({ hostUid: 'h1', authority: known });

    hostApi.getOwnCmsAuthority.mockClear();
    await run(fetchOwnCmsAuthority({ hostUid: 'h1' }), { host: { cmsAuthority: { h1: known } } });
    await run(fetchOwnCmsAuthority({ hostUid: 'h1' }), { host: { cmsAuthority: { h1: null } } });
    expect(hostApi.getOwnCmsAuthority).not.toHaveBeenCalled();

    await run(fetchOwnCmsAuthority({ hostUid: 'h1', again: true }), { host: { cmsAuthority: { h1: known } } });
    expect(hostApi.getOwnCmsAuthority).toHaveBeenCalledTimes(1);
  });

  it('is unknown (nothing turned off) when it cannot be read', async () => {
    hostApi.getOwnCmsAuthority.mockRejectedValueOnce(new Error('Network Error'));
    const read = await run(fetchOwnCmsAuthority({ hostUid: 'h1' }), { host: { cmsAuthority: {} } });
    expect(read.result.payload).toEqual({ hostUid: 'h1', authority: { admin: false, bits: null } });
  });

  it('is kept per host and dropped on disconnect, also when the answer comes after it', () => {
    const arg = { hostUid: 'h1' };
    let state = reducer(undefined, fetchOwnCmsAuthority.pending('r1', arg));
    expect(state.cmsAuthority.h1).toBeNull();
    state = reducer(state, fetchOwnCmsAuthority.fulfilled({ hostUid: 'h1', authority: known }, 'r1', arg));
    expect(state.cmsAuthority.h1).toEqual(known);

    state = reducer(state, revokeHostLogin('h1'));
    expect(state.cmsAuthority.h1).toBeUndefined();

    state = reducer(state, fetchOwnCmsAuthority.pending('r2', arg));
    state = reducer(state, revokeHostLogin('h1'));
    state = reducer(state, fetchOwnCmsAuthority.fulfilled({ hostUid: 'h1', authority: known }, 'r2', arg));
    expect(state.cmsAuthority.h1).toBeUndefined();
  });
});
