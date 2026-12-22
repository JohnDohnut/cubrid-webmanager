import { describe, expect, it, vi } from 'vitest';

vi.mock('./hostApi', () => ({ hostApi: { addCmsUser: vi.fn() } }));
import { hostApi } from './hostApi';
import { addCmsUser } from './hostSlice';

const run = async (thunk) => {
  const actions = [];
  const dispatch = (a) => { actions.push(a); return a; };
  const result = await thunk(dispatch, () => ({}), undefined);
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
