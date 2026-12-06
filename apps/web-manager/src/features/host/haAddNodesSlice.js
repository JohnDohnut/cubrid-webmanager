import { createSlice } from '@reduxjs/toolkit';

// POC (HA node add): the wizard's window and the run it started.
// session: { hostUid, seq } while the window is open (seq: a new wizard per opening).
// running: { hostUid, uuid } while its run (or the run's undo) goes on; changes are refused meanwhile.
const initialState = { session: null, running: null, seq: 0 };

const haAddNodesSlice = createSlice({
  name: 'haAddNodes',
  initialState,
  reducers: {
    // While a run goes on, its own window opens again instead of a new one.
    openHaAddNodes(state, action) {
      if (state.session && state.running) return;
      state.seq += 1;
      state.session = { hostUid: state.running?.hostUid ?? action.payload, seq: state.seq };
    },
    closeHaAddNodes(state) {
      if (!state.running) state.session = null;
    },
    // { hostUid, uuid } when a run goes live, null when it ends.
    haRunChanged(state, action) {
      state.running = action.payload ? { hostUid: action.payload.hostUid, uuid: action.payload.uuid } : null;
    },
  },
});

export const { openHaAddNodes, closeHaAddNodes, haRunChanged } = haAddNodesSlice.actions;
export default haAddNodesSlice.reducer;
