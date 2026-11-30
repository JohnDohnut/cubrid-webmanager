import { Test, TestingModule } from '@nestjs/testing';
import { HostService } from '@host';
import { CmsHttpsClientService } from '@cms-https-client/cms-https-client.service';
import { DatabaseUserService } from '@database/user/database-user.service';
import { HaApplyInfoService } from './ha-applyinfo.service';

describe('HaApplyInfoService (POC)', () => {
  let service: HaApplyInfoService;
  let post: jest.Mock;
  let isDbLoginActive: jest.Mock;
  const host = { uid: 'h1', id: 'admin', address: '10.0.0.1', port: 8001, token: 't', alias: 'm', dbProfiles: {} };

  beforeEach(async () => {
    post = jest.fn().mockResolvedValue({ status: 'success', note: 'none', task: 'ha_applyinfo_all', collected_at: '100', databases: [{ dbname: 'hadb', peers: [] }] });
    isDbLoginActive = jest.fn((_u, _h, db) => db === 'hadb');
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HaApplyInfoService,
        { provide: HostService, useValue: { findHostInternal: jest.fn().mockResolvedValue(host) } },
        { provide: CmsHttpsClientService, useValue: { postAuthenticated: post } },
        { provide: DatabaseUserService, useValue: { isDbLoginActive } },
      ],
    }).compile();
    service = module.get(HaApplyInfoService);
  });

  it('asks CMS only for the databases logged in to, and names the others', async () => {
    const res = await service.applyInfoAll('u', 'h1', { dbNames: ['hadb', 'hadb2'] });
    expect(post.mock.calls[0][1]).toMatchObject({ task: 'ha_applyinfo_all', dblist: 'hadb', include_replica_peers: 'no', raw: 'yes' });
    expect(post.mock.calls[0][2]).toEqual({ timeoutMs: 55000 });
    expect(res).toMatchObject({ collected_at: '100', databases: [{ dbname: 'hadb', peers: [] }], not_logged_in: ['hadb2'] });
  });

  it('does not call CMS when no database is logged in to', async () => {
    const res = await service.applyInfoAll('u', 'h1', { dbNames: ['hadb2'], includeReplicaPeers: true });
    expect(post).not.toHaveBeenCalled();
    expect(res).toEqual({ databases: [], not_logged_in: ['hadb2'] });
  });

  it('reads one pair only when logged in to its database', async () => {
    await service.applyInfoOne('u', 'h1', { dbName: 'hadb', node: 'haslave' });
    expect(post.mock.calls[0][1]).toMatchObject({ task: 'ha_applyinfo', dbname: 'hadb', node: 'haslave', raw: 'yes' });
    post.mockClear();
    expect(await service.applyInfoOne('u', 'h1', { dbName: 'hadb2', node: 'haslave' })).toEqual({ not_logged_in: ['hadb2'] });
    expect(post).not.toHaveBeenCalled();
  });
});
