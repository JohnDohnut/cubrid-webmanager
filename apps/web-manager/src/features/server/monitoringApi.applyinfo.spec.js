import { expect, it, vi } from 'vitest';
vi.mock('../../api/apiClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
import apiClient from '../../api/apiClient';
import { HA_APPLYINFO_TIMEOUT_MS, monitoringApi } from './monitoringApi';

it('waits for the HA applyinfo reading longer than the server waits for CMS (330 s)', async () => {
  apiClient.post.mockResolvedValue({ databases: [] });
  await monitoringApi.haApplyInfoAll('h1', { dbNames: ['hadb'] });
  expect(apiClient.post).toHaveBeenCalledWith('/h1/ha/applyinfo/all', { dbNames: ['hadb'], includeReplicaPeers: false }, { timeout: HA_APPLYINFO_TIMEOUT_MS });
  expect(HA_APPLYINFO_TIMEOUT_MS).toBeGreaterThan(330_000);
});
