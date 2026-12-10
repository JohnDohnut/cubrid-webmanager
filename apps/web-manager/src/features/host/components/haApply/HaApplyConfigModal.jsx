import React, { useCallback, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Modal } from '../../../../components/ds/layout/Modal';
import { Button } from '../../../../components/ds/foundation/Button';
import { useCM } from '../../../../constants/useCM';
import { setHaRunLock } from '../../../../infrastructure/haRunLock';
import { closeHaApplyConfig, haApplyRunChanged, haApplyRunResumed, minimizeHaApplyConfig, openHaApplyConfig } from '../../haApplyConfigSlice';
import { hostApi } from '../../hostApi';
import { isJobLive } from '../haPoc/haPocShared';
import HaApplyConfigPanel from './HaApplyConfigPanel';

export const HA_APPLY_HINT_KEY = 'cwm-ha-apply-config-run';
const readHint = () => {
  try {
    const hint = JSON.parse(localStorage.getItem(HA_APPLY_HINT_KEY));
    return hint?.hostUid && hint?.uuid ? hint : null;
  } catch {
    return null;
  }
};
const writeHint = (hint) => {
  try {
    if (hint) localStorage.setItem(HA_APPLY_HINT_KEY, JSON.stringify(hint));
    else localStorage.removeItem(HA_APPLY_HINT_KEY);
  } catch { /* storage unusable: a reload loses the lock */ }
};

/**
 * POC (HA settings apply): the apply in a window over the app, as the node add's (HaAddNodesModal):
 * while its run goes on the window cannot be closed and changes on any host are refused (haRunLock);
 * it can be put aside (a bar brings it back); a run going on when the app opens (kept in this browser)
 * is locked and shown again once its host is connected.
 */
export default function HaApplyConfigModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const session = useSelector((state) => state.haApplyConfig?.session);
  const running = useSelector((state) => state.haApplyConfig?.running);
  const minimized = useSelector((state) => Boolean(state.haApplyConfig?.minimized));
  const host = useSelector((state) => (state.host.hosts ?? []).find((h) => h.uid === session?.hostUid));
  const authorizedHosts = useSelector((state) => state.host.authorizedHosts);

  useEffect(() => { setHaRunLock(running, 'applyConfig'); }, [running]);

  const runAtMount = useRef(running);
  useEffect(() => {
    if (runAtMount.current) dispatch(haApplyRunResumed(runAtMount.current));
  }, [dispatch]);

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
    hostApi.haApplyConfigStatus(hint.hostUid, hint.uuid, Number.MAX_SAFE_INTEGER)
      .then((status) => {
        if (isJobLive({ ...status, uuid: hint.uuid })) dispatch(haApplyRunResumed(hint));
        else writeHint(null);
      })
      .catch(() => { /* asked again on the next opening */ });
  }, [authorizedHosts, running, dispatch]);

  const hostUid = session?.hostUid;
  const onRunChange = useCallback((uuid, { stillRunning = false } = {}) => {
    if (uuid) writeHint({ hostUid, uuid });
    else if (!stillRunning) writeHint(null);
    dispatch(haApplyRunChanged(uuid ? { hostUid, uuid } : null));
  }, [dispatch, hostUid]);
  const onClose = useCallback(() => dispatch(closeHaApplyConfig()), [dispatch]);

  if (!session) return null;
  const A = CM.haApplyConfig;
  const W = CM.haAddSlave;
  const hostName = host?.alias || host?.address || hostUid;
  return (
    <>
      <Modal
        isOpen
        hidden={minimized}
        onClose={onClose}
        title={A.title(hostName)}
        icon="published_with_changes"
        maxWidth="max-w-5xl"
        showCloseButton={!running}
        footer={running ? <Button variant="secondary" onClick={() => dispatch(minimizeHaApplyConfig())}>{W.minimize}</Button> : null}
        testId="ha-apply-config"
      >
        <HaApplyConfigPanel
          key={`${hostUid}:${session.seq}`}
          hostUid={hostUid}
          file={session.file}
          saved={session.saved}
          before={session.before}
          after={session.after}
          warnings={session.warnings}
          resumeUuid={session.resumeUuid}
          onRunChange={onRunChange}
        />
      </Modal>
      {minimized && (
        <div
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-1900 flex items-center gap-3 px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-bk-side dark:border-amber-500/40 shadow-lg text-13"
          role="status"
          data-testid="ha-apply-config-bar"
        >
          <span className="text-amber-700 dark:text-amber-300">{A.runningBar(hostName)}</span>
          <Button size="sm" onClick={() => dispatch(openHaApplyConfig({ hostUid }))}>{W.showRun}</Button>
        </div>
      )}
    </>
  );
}
