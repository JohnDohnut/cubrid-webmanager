import React, { useCallback, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Modal } from '../../../../components/ds/layout/Modal';
import { useCM } from '../../../../constants/useCM';
import { setHaRunLock } from '../../../../infrastructure/haRunLock';
import { closeHaAddNodes, haRunChanged } from '../../haAddNodesSlice';
import HaAddNodesWizard from './HaAddNodesWizard';

/**
 * POC (HA node add): the wizard in a window over the app. While its run goes
 * on the window cannot be closed and requests that change anything, on any
 * host, are refused (haRunLock).
 */
export default function HaAddNodesModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const session = useSelector((state) => state.haAddNodes?.session);
  const running = useSelector((state) => state.haAddNodes?.running);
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
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={CM.haAddSlave.tab(host?.alias || host?.address || hostUid)}
      icon="content_copy"
      maxWidth="max-w-5xl"
      showCloseButton={!running}
      testId="ha-add-nodes"
    >
      <HaAddNodesWizard key={`${hostUid}:${session.seq}`} hostUid={hostUid} onRunChange={onRunChange} />
    </Modal>
  );
}
