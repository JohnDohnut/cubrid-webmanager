import React, { useCallback, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Modal } from '../../../../components/ds/layout/Modal';
import { Button } from '../../../../components/ds/foundation/Button';
import { useCM } from '../../../../constants/useCM';
import { setHaRunLock } from '../../../../infrastructure/haRunLock';
import { closeHaAddNodes, haRunChanged, haRunResumed, minimizeHaAddNodes, openHaAddNodes } from '../../haAddNodesSlice';
import { hostApi } from '../../hostApi';
import { isJobLive } from './haPocShared';
import HaAddNodesWizard from './HaAddNodesWizard';

// The run going on, kept in this browser so that a reload (or the app opened again) finds it: { hostUid, uuid }.
export const HA_RUN_HINT_KEY = 'cwm-ha-add-nodes-run';
const readHint = () => {
  try {
    const hint = JSON.parse(localStorage.getItem(HA_RUN_HINT_KEY));
    return hint?.hostUid && hint?.uuid ? hint : null;
  } catch {
    return null;
  }
};
const writeHint = (hint) => {
  try {
    if (hint) localStorage.setItem(HA_RUN_HINT_KEY, JSON.stringify(hint));
    else localStorage.removeItem(HA_RUN_HINT_KEY);
  } catch { /* storage unusable: a reload loses the lock */ }
};

/**
 * POC (HA node add): the wizard in a window over the app. While its run goes
 * on the window cannot be closed and requests that change anything, on any
 * host, are refused (haRunLock). It can be put aside meanwhile: the wizard
 * stays mounted (its polling goes on), a bar at the bottom brings it back,
 * and the app can be read. A run going on when the app opens (kept in this
 * browser) is locked and shown again once its host is connected.
 */
export default function HaAddNodesModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const session = useSelector((state) => state.haAddNodes?.session);
  const running = useSelector((state) => state.haAddNodes?.running);
  const minimized = useSelector((state) => Boolean(state.haAddNodes?.minimized));
  const host = useSelector((state) => (state.host.hosts ?? []).find((h) => h.uid === session?.hostUid));
  const authorizedHosts = useSelector((state) => state.host.authorizedHosts);

  // The lock follows the store, also while this window is not mounted (another page of the app): it is
  // dropped only when the run ends or the store is cleared (logout, then this mounts again without one).
  useEffect(() => { setHaRunLock(running); }, [running]);

  // Mounted again while a run goes on (back from another page): its wizard was gone with its polling, so
  // a new one picks the run up again.
  const runAtMount = useRef(running);
  useEffect(() => {
    if (runAtMount.current) dispatch(haRunResumed(runAtMount.current));
  }, [dispatch]);

  // Once per mounting, when the host of a run kept here is connected: still going on → locked and shown;
  // ended → forgotten. (A run no longer watched stays kept, so a reload or the next mounting looks again.)
  const resumeChecked = useRef(false);
  useEffect(() => {
    if (resumeChecked.current || running) return;
    const hint = readHint();
    if (!hint) {
      resumeChecked.current = true;
      return;
    }
    if (!authorizedHosts?.includes(hint.hostUid)) return;
    resumeChecked.current = true;
    hostApi.haAddNodesStatus(hint.hostUid, hint.uuid, Number.MAX_SAFE_INTEGER)
      .then((status) => {
        if (isJobLive({ ...status, uuid: hint.uuid })) dispatch(haRunResumed(hint));
        else writeHint(null);
      })
      .catch(() => { /* asked again on the next opening */ });
  }, [authorizedHosts, running, dispatch]);

  const hostUid = session?.hostUid;
  // A run that ended is forgotten; one only no longer watched ({ stillRunning }) is kept for the next look.
  const onRunChange = useCallback((uuid, { stillRunning = false } = {}) => {
    if (uuid) writeHint({ hostUid, uuid });
    else if (!stillRunning) writeHint(null);
    dispatch(haRunChanged(uuid ? { hostUid, uuid } : null));
  }, [dispatch, hostUid]);
  const onClose = useCallback(() => dispatch(closeHaAddNodes()), [dispatch]);

  if (!session) return null;
  const W = CM.haAddSlave;
  const hostName = host?.alias || host?.address || hostUid;
  return (
    <>
      <Modal
        isOpen
        hidden={minimized}
        onClose={onClose}
        title={W.tab(hostName)}
        icon="content_copy"
        maxWidth="max-w-5xl"
        showCloseButton={!running}
        footer={running ? <Button variant="secondary" onClick={() => dispatch(minimizeHaAddNodes())}>{W.minimize}</Button> : null}
        testId="ha-add-nodes"
      >
        <HaAddNodesWizard key={`${hostUid}:${session.seq}`} hostUid={hostUid} onRunChange={onRunChange} resumeUuid={session.resumeUuid} />
      </Modal>
      {minimized && (
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-1900 flex items-center gap-3 px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-bk-side dark:border-amber-500/40 shadow-lg text-13"
          role="status"
          data-testid="ha-add-nodes-bar"
        >
          <span className="text-amber-700 dark:text-amber-300">{W.runningBar(hostName)}</span>
          <Button size="sm" onClick={() => dispatch(openHaAddNodes(hostUid))}>{W.showRun}</Button>
        </div>
      )}
    </>
  );
}
