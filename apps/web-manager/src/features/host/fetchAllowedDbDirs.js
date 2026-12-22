import { createAsyncThunk } from '@reduxjs/toolkit';
import { hostApi } from './hostApi';
import { parseAllowedDbDirs } from '../database/allowedDbDirs';

// allowed_db_dirs of the host's cm.conf, read once per host for the path
// notice of the DB action modals (see AllowedDbDirsNotice); hostSlice keeps
// the result in `allowedDbDirs`. Kept apart from hostSlice so the notice
// does not load the whole slice.
export const fetchAllowedDbDirs = createAsyncThunk(
  'host/fetchAllowedDbDirs',
  async (hostUid, { rejectWithValue }) => {
    try {
      const response = await hostApi.getHostConfig(hostUid, 'cmconf');
      const lines = response?.conflist?.[0]?.confdata;
      if (!Array.isArray(lines)) return rejectWithValue('no cm.conf lines');
      return { hostUid, dirs: parseAllowedDbDirs(lines) };
    } catch (err) {
      // Not shown: the notice is left out when cm.conf cannot be read.
      return rejectWithValue(err?.message ?? String(err));
    }
  },
  {
    // One read per host: not again while a read runs, after a read ended, or after it failed.
    condition: (hostUid, { getState }) => getState().host?.allowedDbDirs?.[hostUid] === undefined,
  }
);
