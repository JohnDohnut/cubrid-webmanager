import { Test, TestingModule } from '@nestjs/testing';
import { HostService } from '@host';
import { CmsHttpsClientService } from '@cms-https-client/cms-https-client.service';
import { DatabaseUserService } from '@database/user/database-user.service';
import { APPLYINFO_TIMEOUT_MS, HaApplyInfoService, pairsByDatabase } from './ha-applyinfo.service';

describe('HaApplyInfoService (POC)', () => {
  let service: HaApplyInfoService;
  let post: jest.Mock;
  let isDbLoginActive: jest.Mock;
  const host = { uid: 'h1', id: 'admin', address: '10.0.0.1', port: 8001, token: 't', alias: 'm', dbProfiles: {} };

  beforeEach(async () => {
    post = jest.fn().mockResolvedValue({
      status: 'success', note: 'none', task: 'gethaapplyinfo', collected_at: '100', host: { name: 'hamaster' }, elapsed_ms: 900,
      pairs: [{ dbname: 'hadb', remotehostname: 'haslave', copylogpath: '/logs/hadb_haslave', kind: 'node', node_state: 'slave', server_state: 'active', result: 'ok', errors: [], applied: { committed_lsa: '10|0' } }],
    });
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

  it('asks CMS once (gethaapplyinfo all) for the databases logged in to only, and names the others', async () => {
    const res = await service.applyInfoAll('u', 'h1', { dbNames: ['hadb', 'hadb2'] });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toMatchObject({ task: 'gethaapplyinfo', all: 'yes', dblist: 'hadb', include_replica_peers: 'no', detail: 'yes', raw: 'yes' });
    expect(post.mock.calls[0][1]).not.toHaveProperty('dbname');
    // Longer than CMS's 300 s for all the pairs.
    expect(APPLYINFO_TIMEOUT_MS).toBeGreaterThanOrEqual(310_000);
    expect(post.mock.calls[0][2]).toEqual({ timeoutMs: APPLYINFO_TIMEOUT_MS });
    expect(res).toEqual({
      collected_at: '100', host: { name: 'hamaster' }, elapsed_ms: 900, not_logged_in: ['hadb2'],
      databases: [{ dbname: 'hadb', server_state: 'active', peers: [{ node: 'haslave', copy_log_path: '/logs/hadb_haslave', kind: 'node', node_state: 'slave', result: 'ok', errors: [], applied: { committed_lsa: '10|0' } }] }],
    });
  });

  it('lists every database logged in to, and asks for replica peers when told', async () => {
    isDbLoginActive.mockReturnValue(true);
    await service.applyInfoAll('u', 'h1', { dbNames: ['hadb', 'hadb2'], includeReplicaPeers: true });
    expect(post.mock.calls[0][1]).toMatchObject({ dblist: 'hadb,hadb2', include_replica_peers: 'yes' });
  });

  it('does not call CMS when no database is logged in to', async () => {
    const res = await service.applyInfoAll('u', 'h1', { dbNames: ['hadb2'], includeReplicaPeers: true });
    expect(post).not.toHaveBeenCalled();
    expect(res).toEqual({ databases: [], not_logged_in: ['hadb2'] });
  });

  it('groups the pairs by database in the order asked for, a database without a pair with none', () => {
    const pairs = [
      { dbname: 'b', remotehostname: 'n2', copylogpath: '/l/b_n2', server_state: 'active', result: 'ok' },
      { dbname: 'a', remotehostname: 'n1', copylogpath: '/l/a_n1', server_state: null, result: 'timeout' },
      { dbname: 'b', remotehostname: 'n3', copylogpath: '', kind: 'replica', server_state: 'active', result: 'not_run' },
      { remotehostname: 'x' },
    ];
    expect(pairsByDatabase(pairs, ['a', 'b', 'c'])).toEqual([
      { dbname: 'a', server_state: null, peers: [{ node: 'n1', copy_log_path: '/l/a_n1', result: 'timeout' }] },
      { dbname: 'b', server_state: 'active', peers: [{ node: 'n2', copy_log_path: '/l/b_n2', result: 'ok' }, { node: 'n3', copy_log_path: '', kind: 'replica', result: 'not_run' }] },
      { dbname: 'c', server_state: null, peers: [] },
    ]);
    expect(pairsByDatabase(undefined, ['a'])).toEqual([{ dbname: 'a', server_state: null, peers: [] }]);
  });
});
