import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { HaJobRegistry } from './ha-job-registry';

let mockDir = '';
jest.mock('@util', () => ({ getStoragePath: () => mockDir }));
// The registry's reads, counted.
jest.mock('fs/promises', () => {
  const actual = jest.requireActual('fs/promises');
  return { ...actual, readFile: jest.fn((...args: unknown[]) => actual.readFile(...args)) };
});

describe('HaJobRegistry', () => {
  beforeEach(() => {
    mockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ha-job-registry-'));
  });
  afterEach(() => {
    fs.rmSync(mockDir, { recursive: true, force: true });
  });

  const record = (uuid: string) => ({ uuid, action: 'run', startedAt: 't', newNodes: [], existingNodes: [] });

  it('keeps the newest runs first, per user and host, and only 20', async () => {
    const reg = new HaJobRegistry();
    expect(await reg.list('u', 'h')).toEqual([]);
    for (let i = 0; i < 22; i += 1) await reg.add('u', 'h', record(`j${i}`));
    const list = await reg.list('u', 'h');
    expect(list).toHaveLength(20);
    expect(list[0].uuid).toBe('j21');
    expect(await reg.list('u', 'other')).toEqual([]);
    expect(await reg.list('v', 'h')).toEqual([]);
  });

  it('keeps the HA restart runs apart from the node add runs', async () => {
    const reg = new HaJobRegistry();
    await reg.add('u', 'h', record('add1'));
    await reg.add('u', 'h', record('rs1'), 'restart');
    expect((await reg.list('u', 'h')).map((r) => r.uuid)).toEqual(['add1']);
    expect((await reg.list('u', 'h', 'restart')).map((r) => r.uuid)).toEqual(['rs1']);
  });

  it('reads a file for the recent runs again only when it changed', async () => {
    const reg = new HaJobRegistry();
    const now = new Date().toISOString();
    await reg.add('u', 'h1', { ...record('j1'), startedAt: now });
    await reg.add('u', 'h2', { ...record('j2'), startedAt: now });
    const reads = fsp.readFile as unknown as jest.Mock;
    reads.mockClear();
    expect((await reg.recent('u', 0)).map((k) => k.record.uuid).sort()).toEqual(['j1', 'j2']);
    expect(reads).toHaveBeenCalledTimes(2);
    await reg.recent('u', 0);
    expect(reads).toHaveBeenCalledTimes(2);
    // Written through the registry: read again.
    await reg.add('u', 'h1', { ...record('j3'), startedAt: now });
    reads.mockClear();
    expect((await reg.recent('u', 0)).map((k) => k.record.uuid).sort()).toEqual(['j1', 'j2', 'j3']);
    expect(reads.mock.calls.filter(([f]) => String(f).endsWith('h1.json'))).toHaveLength(1);
    // Changed by another hand (another server process): read again too.
    const file = path.join(mockDir, 'ha-poc-jobs', fs.readdirSync(path.join(mockDir, 'ha-poc-jobs'))[0], 'h2.json');
    fs.writeFileSync(file, JSON.stringify([{ ...record('j2'), startedAt: now }, { ...record('j4'), startedAt: now }]));
    expect((await reg.recent('u', 0)).map((k) => k.record.uuid).sort()).toEqual(['j1', 'j2', 'j3', 'j4']);
  });

  it('marks a run CMS no longer has, keeps it listed, and leaves it out of the recent runs', async () => {
    const reg = new HaJobRegistry();
    const now = new Date().toISOString();
    await reg.add('u', 'h', { ...record('j1'), startedAt: now });
    await reg.add('u', 'h', { ...record('j2'), startedAt: now });
    expect(await reg.markGone('u', 'h', 'j1')).toBe(true);
    expect(await reg.markGone('u', 'h', 'j1')).toBe(false);
    expect(await reg.markGone('u', 'h', 'none')).toBe(false);
    expect((await reg.list('u', 'h')).find((r) => r.uuid === 'j1')?.gone).toEqual(expect.any(String));
    expect((await reg.recent('u', 0)).map((k) => k.record.uuid)).toEqual(['j2']);
    // A restart run in its own records.
    await reg.add('u', 'h', { ...record('a1'), startedAt: now }, 'restart');
    expect(await reg.markGone('u', 'h', 'a1')).toBe(false);
    expect(await reg.markGone('u', 'h', 'a1', 'restart')).toBe(true);
    expect((await reg.recent('u', 0)).map((k) => k.record.uuid)).toEqual(['j2']);
  });

  it('reads the HA restart runs as such, and not the files of the settings apply runs (removed)', async () => {
    const reg = new HaJobRegistry();
    const now = new Date().toISOString();
    await reg.add('u', 'h', { ...record('j1'), startedAt: now });
    const dir = path.join(mockDir, 'ha-poc-jobs');
    const userDir = path.join(dir, fs.readdirSync(dir)[0]);
    fs.writeFileSync(path.join(userDir, 'h.restart.json'), JSON.stringify([{ ...record('r1'), startedAt: now }]));
    fs.writeFileSync(path.join(userDir, 'h.apply-config.json'), JSON.stringify([{ ...record('a1'), startedAt: now }]));
    const found = await reg.recent('u', 0);
    expect(found.map((k) => [k.hostUid, k.kind, k.record.uuid]).sort()).toEqual([['h', 'add-nodes', 'j1'], ['h', 'restart', 'r1']]);
  });
});
