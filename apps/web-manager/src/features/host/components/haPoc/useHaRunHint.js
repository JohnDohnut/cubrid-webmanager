import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { isJobGone, isJobLive } from './haPocShared';

// The waits between the automatic re-asks after a status that could not be read (then only on request).
export const HINT_RETRY_MS = [5000, 15000, 30000];
// How often a run kept by another tab (or a closed one) is asked about while this tab is locked by it.
export const HINT_WATCH_MS = 30000;

const readHint = (key) => {
  try {
    const hint = JSON.parse(localStorage.getItem(key));
    return hint?.hostUid && hint?.uuid ? { hostUid: hint.hostUid, uuid: hint.uuid } : null;
  } catch {
    return null;
  }
};
const writeHint = (key, hint) => {
  try {
    if (hint) localStorage.setItem(key, JSON.stringify({ hostUid: hint.hostUid, uuid: hint.uuid }));
    else localStorage.removeItem(key);
  } catch { /* storage unusable: a reload or another tab does not see the run */ }
};

/**
 * POC (HA node add, HA settings apply): the run kept in this browser (`key` in localStorage:
 * { hostUid, uuid }), so that a reload, the app opened again, or another tab of it knows of a run that
 * may still go on. While one is kept and this tab does not watch it (`running` empty), it is locked
 * (`pending`) until CMS says it ended; it is dropped only then, or when the tab that ran it forgets it
 * (a storage event). Its host must be one of this user's; its status is asked once that host is
 * connected: at mounting (a run going on then is shown: `onLive`), and again on request (`recheck`).
 * A status that cannot be read is asked again a few times (HINT_RETRY_MS), then only on request; the
 * lock stays meanwhile. A run kept by another tab is locked and offered (the bar), not opened by itself.
 * A run CMS no longer has (gone) is dropped like an ended one and told once (`onGone`, here only: the
 * other tabs drop it with the storage event). A run another tab keeps is asked about when it appears and
 * then every HINT_WATCH_MS while the page is in view, so the lock goes once it ended even when that tab
 * was closed. An ask dropped before its answer came (an effect run again, as StrictMode does) is sent again.
 * An ask still waiting when the next one is sent, or when the page closes, is ended: two never wait at once.
 */
export function useHaRunHint({ key, running, fetchStatus, onLive, onGone }) {
  const hosts = useSelector((state) => state.host.hosts);
  const authorizedHosts = useSelector((state) => state.host.authorizedHosts);
  const [hint, setHint] = useState(() => readHint(key));
  // How the next status answer is taken: open the run when it goes on (at mounting, on request) or only keep the lock.
  const [ask, setAsk] = useState({ seq: 1, open: true });
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(0);
  // The ask last sent. Without a run kept at mounting, the mounting's ask is spent: a run this tab stops
  // watching later is not opened again by itself.
  const asked = useRef(hint ? 0 : 1);
  const toldGone = useRef(null);
  // Kept out of the status ask's dependencies: a new callback must not drop an answer on its way.
  const onGoneRef = useRef(onGone);
  useEffect(() => { onGoneRef.current = onGone; }, [onGone]);

  // Another tab started a run or forgot one: the same key, seen here at once.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== key && e.key !== null) return;
      setHint(readHint(key));
      setFailed(0);
      // Asked about at once (only to keep or drop the lock; not opened here).
      setAsk((prev) => ({ seq: prev.seq + 1, open: false }));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const known = Boolean(hint) && (hosts ?? []).some((h) => h.uid === hint.hostUid);
  const pending = !running && known ? hint : null;
  const connected = Boolean(pending) && (authorizedHosts ?? []).includes(pending.hostUid);

  /** This tab's run goes on ({ hostUid, uuid }) or ended (null): kept for the other tabs and the next opening. */
  const remember = useCallback((next) => {
    writeHint(key, next);
    setHint(next ? { hostUid: next.hostUid, uuid: next.uuid } : null);
    setFailed(0);
  }, [key]);

  /** Asks CMS again now; a run still going on is shown. */
  const recheck = useCallback(() => {
    setFailed(0);
    setAsk((prev) => ({ seq: prev.seq + 1, open: true }));
  }, []);

  useEffect(() => {
    if (!pending || !connected || asked.current === ask.seq) return undefined;
    const before = asked.current;
    asked.current = ask.seq;
    let cancelled = false;
    let answered = false;
    const controller = new AbortController();
    setChecking(true);
    const { hostUid, uuid } = pending;
    const open = ask.open;
    fetchStatus(hostUid, uuid, Number.MAX_SAFE_INTEGER, { signal: controller.signal })
      .then((status) => {
        if (cancelled) return;
        answered = true;
        setFailed(0);
        if (isJobGone(status) && toldGone.current !== uuid) {
          toldGone.current = uuid;
          onGoneRef.current?.({ hostUid, uuid });
        }
        if (!isJobLive({ ...status, uuid })) remember(null);
        else if (open) onLive({ hostUid, uuid });
      })
      .catch(() => {
        if (cancelled) return;
        answered = true;
        setFailed((n) => n + 1);
      })
      .finally(() => { if (!cancelled) setChecking(false); });
    return () => {
      cancelled = true;
      controller.abort();
      // Overtaken (the run shown, the hint gone): the button is free again, unless a next ask is sent at once
      // (it shows the check again); the ended ask's own end does not touch it.
      setChecking(false);
      // Its answer is dropped: the same ask is sent again when the effect runs next.
      if (!answered && asked.current === ask.seq) asked.current = before;
    };
  }, [pending, connected, ask, fetchStatus, onLive, remember]);

  // While locked by a run kept here and not watched: asked about now and then (only while the page is in
  // view), until it ends; not after the re-asks of an unreadable status ran out (then only on request).
  useEffect(() => {
    if (!pending || !connected || failed) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setAsk((prev) => ({ seq: prev.seq + 1, open: false }));
    }, HINT_WATCH_MS);
    return () => clearInterval(timer);
  }, [pending, connected, failed]);

  // A status that could not be read: asked again after a while, a few times (the lock stays).
  useEffect(() => {
    if (!failed || failed > HINT_RETRY_MS.length || !pending) return undefined;
    const timer = setTimeout(() => setAsk((prev) => ({ seq: prev.seq + 1, open: prev.open })), HINT_RETRY_MS[failed - 1]);
    return () => clearTimeout(timer);
  }, [failed, pending]);

  return { pending, checking, failed: failed > HINT_RETRY_MS.length, remember, recheck };
}
