import { createSlice } from '@reduxjs/toolkit';

// POC (HA settings apply): its window and the run it started, as haAddNodesSlice for the node add.
// session: { hostUid, seq, file, saved, before, after, warnings, resumeUuid? } while the window is open
// (before/after: the file as loaded and as saved; resumeUuid: a run found going on when the app opened).
// running: { hostUid, uuid } while its run (or its undo) goes on; changes are refused meanwhile.
// minimized: the window put aside during the run (a bar at the bottom brings it back).
const initialState = { session: null, running: null, minimized: false, seq: 0 };

const haApplyConfigSlice = createSlice({
  name: 'haApplyConfig',
  initialState,
  reducers: {
    // While a run goes on, its own window opens again instead of a new one.
    openHaApplyConfig(state, action) {
      state.minimized = false;
      if (state.session && state.running) return;
      state.seq += 1;
      const { hostUid, file, saved = false, before = '', after = '', warnings = [] } = action.payload;
      state.session = { hostUid, seq: state.seq, file, saved, before, after, warnings };
    },
    closeHaApplyConfig(state) {
      if (!state.running) state.session = null;
    },
    minimizeHaApplyConfig(state) {
      if (state.session && state.running) state.minimized = true;
    },
    haApplyRunResumed(state, action) {
      const { hostUid, uuid } = action.payload;
      state.running = { hostUid, uuid };
      state.seq += 1;
      state.session = { hostUid, seq: state.seq, file: '', saved: false, before: '', after: '', warnings: [], resumeUuid: uuid };
      state.minimized = false;
    },
    haApplyRunChanged(state, action) {
      state.running = action.payload ? { hostUid: action.payload.hostUid, uuid: action.payload.uuid } : null;
      if (!state.running) state.minimized = false;
    },
  },
});

export const { openHaApplyConfig, closeHaApplyConfig, minimizeHaApplyConfig, haApplyRunResumed, haApplyRunChanged } = haApplyConfigSlice.actions;
export default haApplyConfigSlice.reducer;
