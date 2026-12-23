import { useEffect } from 'react';
import { hostApi } from '../../hostApi';
import { useLatestRef } from '../../../../infrastructure/hooks/useLatestRef';
import { causeOnlyText, isJobLive } from './haPocShared';

const POLL_MS = 1000;

/**
 * Polls a job (plan or run) for its state, its steps, the plan and the log
 * after `offset` while it is live. `job` is the caller's state: { uuid,
 * job_status, phase, steps, log, offset, ... }; each answer is merged into it.
 * A failed poll is counted (pollFailures, pollError) until one succeeds again.
 *
 * One request at a time: the next is asked for a second after the last one
 * ended, so the answers come in order (no log read twice, no state going
 * back). It reads on from the log the caller already holds (a job opened
 * again from the list, an undo started after the run); a log CMS started
 * again (shorter than what was read) is read again from its start.
 * `fetchStatus(hostUid, uuid, offset)`: the job's task (node add by default).
 */
export function useHaJobPolling(hostUid, job, setJob, fetchStatus = hostApi.haAddNodesStatus) {
  const live = isJobLive(job);
  const uuid = job?.uuid;
  const jobRef = useLatestRef(job);
  useEffect(() => {
    if (!live || !uuid) return undefined;
    let stopped = false;
    let timer = null;
    const held = jobRef.current;
    const heldOffset = Number(held?.offset);
    let offset = held?.uuid === uuid && typeof held.log === 'string' && held.log !== '' && Number.isFinite(heldOffset) && heldOffset > 0
      ? heldOffset
      : 0;
    const poll = async () => {
      const asked = offset;
      try {
        const res = await fetchStatus(hostUid, uuid, asked);
        if (stopped || !res) return;
        const chunk = typeof res.output === 'string' ? res.output : '';
        const next = Number(res.next_offset);
        const restarted = Number.isFinite(next) && next < asked;
        offset = restarted ? 0 : (Number.isFinite(next) ? next : asked + chunk.length);
        setJob((prev) => (prev?.uuid === uuid
          ? {
            ...prev,
            ...res,
            steps: Array.isArray(res.steps) ? res.steps : prev.steps,
            log: restarted ? '' : (prev.log ?? '') + chunk,
            offset,
            pollFailures: 0,
            pollError: null,
          }
          : prev));
      } catch (err) {
        if (!stopped) {
          setJob((prev) => (prev?.uuid === uuid
            ? { ...prev, pollFailures: (prev.pollFailures || 0) + 1, pollError: causeOnlyText(err) }
            : prev));
        }
      } finally {
        if (!stopped) timer = setTimeout(poll, POLL_MS);
      }
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [live, uuid, hostUid, setJob, jobRef, fetchStatus]);
}
