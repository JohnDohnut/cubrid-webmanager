import { userListWithoutPasswords } from './cms-user-list';

describe('userListWithoutPasswords', () => {
  it('drops each account\'s password and keeps the rest (CMS 11.4 getdbmtuserinfo shape)', () => {
    const list = [
      {
        user: [
          { '@id': 'admin', '@passwd': 'admin', casauth: 'admin', dbauth: null, dbcreate: 'admin', statusmonitorauth: 'admin' },
          { '@id': 'tuser', '@passwd': 'tpass', casauth: 'none', dbauth: [{ auth_info: [{ dbname: 'demodb', dbid: 'dba' }] }], dbcreate: 'none', statusmonitorauth: 'monitor' },
        ],
      },
    ];
    expect(userListWithoutPasswords(list)).toEqual([
      {
        user: [
          { '@id': 'admin', casauth: 'admin', dbauth: null, dbcreate: 'admin', statusmonitorauth: 'admin' },
          { '@id': 'tuser', casauth: 'none', dbauth: [{ auth_info: [{ dbname: 'demodb', dbid: 'dba' }] }], dbcreate: 'none', statusmonitorauth: 'monitor' },
        ],
      },
    ]);
  });

  it('takes a list without passwords, a flat list and a missing list', () => {
    expect(userListWithoutPasswords([{ user: [{ '@id': 'a' }] }])).toEqual([{ user: [{ '@id': 'a' }] }]);
    expect(userListWithoutPasswords([{ '@id': 'a', '@passwd': 'x' }])).toEqual([{ '@id': 'a' }]);
    expect(userListWithoutPasswords(undefined)).toEqual([]);
  });
});
