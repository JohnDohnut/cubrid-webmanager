import { ownAuthorityOf } from './cms-own-authority';

// The getdbmtuserinfo_new answer of CMS 11.4.5 (admin, a new-style and an old-style account).
const answer = {
  userlist: [
    {
      user: [
        { '@id': 'admin', authority_list: [null], dbauth: [null], user_auth: 'admin' },
        { '@id': 'tuser', authority_list: [{ dbc: 'no', dbo: 'yes', brk: 'yes', mon: 'no', job: 'yes', var: 'no' }], dbauth: [null], user_auth: '22' },
        { '@id': 'olduser', authority_list: [null], dbauth: [null], user_auth: '' },
      ],
    },
  ],
};

describe('ownAuthorityOf', () => {
  it('reads the bits of an account saved with them', () => {
    expect(ownAuthorityOf(answer, 'tuser')).toEqual({
      admin: false,
      bits: { dbc: false, dbo: true, brk: true, mon: false, job: true, var: false },
    });
  });

  it('reads admin', () => {
    expect(ownAuthorityOf(answer, 'admin')).toEqual({ admin: true, bits: null });
  });

  it('does not know an old-style account, one with no bit, one not in the list, or an odd answer', () => {
    expect(ownAuthorityOf(answer, 'olduser')).toEqual({ admin: false, bits: null });
    expect(ownAuthorityOf({ userlist: [{ user: [{ '@id': 'zero', user_auth: '0' }] }] }, 'zero')).toEqual({ admin: false, bits: null });
    expect(ownAuthorityOf(answer, 'nobody')).toEqual({ admin: false, bits: null });
    expect(ownAuthorityOf({}, 'tuser')).toEqual({ admin: false, bits: null });
  });
});
