import React, { useCallback, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Modal } from '../../../../components/ds/layout/Modal';
import { Button } from '../../../../components/ds/foundation/Button';
import { useCM } from '../../../../constants/useCM';
import { setHaRunLock } from '../../../../infrastructure/haRunLock';
import { closeHaAddNodes, haRunChanged, minimizeHaAddNodes, openHaAddNodes } from '../../haAddNodesSlice';
import HaAddNodesWizard from './HaAddNodesWizard';

/**
 * POC (HA node add): the wizard in a window over the app. While its run goes
 * on the window cannot be closed and requests that change anything, on any
 * host, are refused (haRunLock). It can be put aside meanwhile: the wizard
 * stays mounted (its polling goes on), a bar at the bottom brings it back,
 * and the app can be read.
 */
export default function HaAddNodesModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const session = useSelector((state) => state.haAddNodes?.session);
  const running = useSelector((state) => state.haAddNodes?.running);
  const minimized = useSelector((state) => Boolean(state.haAddNodes?.minimized));
  const host = useSelector((state) => (state.host.hosts ?? []).find((h) => h.uid === session?.hostUid));

  useEffect(() => { setHaRunLock(running); }, [running]);
  // The app's last word on leaving: no lock left behind.
  useEffect(() => () => setHaRunLock(null), []);

  const hostUid = session?.hostUid;
  const onRunChange = useCallback((uuid) => {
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
        <HaAddNodesWizard key={`${hostUid}:${session.seq}`} hostUid={hostUid} onRunChange={onRunChange} />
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
