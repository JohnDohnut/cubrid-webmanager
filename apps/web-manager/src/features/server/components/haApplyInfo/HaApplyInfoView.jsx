import React, { Fragment, useEffect, useRef, useState } from 'react';
import { useSelector, shallowEqual } from 'react-redux';
import { monitoringApi } from '../../monitoringApi';
import { dbKey } from '../../../database/dbKey';
import { Checkbox } from '../../../../components/ds/forms/Checkbox';
import { Button } from '../../../../components/ds/foundation/Button';
import { Typography } from '../../../../components/ds/foundation/Typography';
import { useCM } from '../../../../constants/useCM';
import { useLatestRef } from '../../../../infrastructure/hooks/useLatestRef';
import { delayLevel, estimateDelays, lsaPage, pairKey, sectionRows } from './applyInfoCalc';

// POC (HA applyinfo): the HA copy and apply state of this host's HA databases
// against each peer node (cubrid applyinfo -v, through CMS ha_applyinfo_all):
// host → database → peer. Only the databases logged in to are asked for; the
// others show "log in first". It refreshes only while this tab is the one in
// view, the next request after the last one ends.

const INTERVALS = [0, 5, 10, 30, 60];
const NONE = [];
const LEVEL_STYLE = { ok: '', warn: 'text-amber-600 font-medium', bad: 'text-rose-600 font-bold' };
const RESULT_STYLE = { ok: 'text-emerald-600', partial: 'text-amber-600', failed: 'text-rose-600', timeout: 'text-rose-600', not_run: 'text-slate-500' };
const cell = 'py-1 pr-4 align-top whitespace-nowrap';

const secText = (sec, W) => {
  if (sec === null || sec === undefined) return W.notYet;
  if (sec === Infinity) return W.stalled;
  return W.seconds(sec < 10 ? sec.toFixed(1) : Math.round(sec));
};

export default function HaApplyInfoView({ hostUid }) {
  const CM = useCM();
  const W = CM.haApplyInfo;
  const host = useSelector((state) => (state.host.hosts ?? []).find((h) => h.uid === hostUid));
  const haDbNames = useSelector((state) => state.database.haDbNamesByHost?.[hostUid] ?? NONE);
  const loggedIn = useSelector((state) => state.database.loggedInDatabases ?? NONE, shallowEqual);
  const activeMainTab = useSelector((state) => state.layout.activeMainTab);
  const isActive = activeMainTab === `ha_applyinfo:${hostUid}`;

  const [intervalSec, setIntervalSec] = useState(10);
  const [withReplicas, setWithReplicas] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState({});
  const [rawOpen, setRawOpen] = useState({});
  // The answer before this one, for the estimated delays (two answers apart).
  const prevRef = useRef(null);
  const [estimates, setEstimates] = useState({});

  const loggedDbs = haDbNames.filter((name) => loggedIn.includes(dbKey(hostUid, name)));
  const notLogged = haDbNames.filter((name) => !loggedIn.includes(dbKey(hostUid, name)));
  // What to ask for: read through a ref; askKey restarts the reading when it changes.
  const askKey = `${loggedDbs.join(',')}|${withReplicas}`;
  const askRef = useLatestRef({ dbNames: loggedDbs, includeReplicaPeers: withReplicas });

  useEffect(() => {
    if (!isActive || askRef.current.dbNames.length === 0) return undefined;
    let stopped = false;
    let timer = null;
    const read = async () => {
      if (stopped || document.visibilityState !== 'visible') {
        if (!stopped && intervalSec > 0) timer = setTimeout(read, intervalSec * 1000);
        return;
      }
      setLoading(true);
      try {
        const res = await monitoringApi.haApplyInfoAll(hostUid, askRef.current);
        if (stopped) return;
        const prev = prevRef.current;
        const seconds = prev ? Number(res?.collected_at) - Number(prev.collected_at) : 0;
        const next = {};
        for (const db of res?.databases ?? []) {
          for (const peer of db.peers ?? []) {
            const before = prev?.databases?.find((d) => d.dbname === db.dbname)?.peers?.find((p) => p.node === peer.node);
            next[pairKey(db.dbname, peer.node)] = estimateDelays(before, peer, seconds);
          }
        }
        prevRef.current = res;
        setEstimates(next);
        setAnswer(res);
        setError(null);
      } catch (err) {
        if (!stopped) setError(err?.response?.data?.message || err?.message || String(err));
      } finally {
        if (!stopped) {
          setLoading(false);
          if (intervalSec > 0) timer = setTimeout(read, intervalSec * 1000);
        }
      }
    };
    read();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [hostUid, isActive, intervalSec, askKey, askRef]);

  const hostInfo = answer?.host ?? {};
  const byDb = Object.fromEntries((answer?.databases ?? []).map((d) => [d.dbname, d]));
  const toggle = (setter, key) => setter((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="flex-1 overflow-auto p-6 flex flex-col gap-4 text-13" data-testid="ha-applyinfo">
      <div className="flex items-center gap-4 flex-wrap">
        <Typography variant="h3">{W.title(host?.alias || host?.address || hostUid)}</Typography>
        <label className="flex items-center gap-2">
          <span>{W.refresh}</span>
          <select
            className="border rounded px-1 py-0.5 bg-transparent"
            value={intervalSec}
            onChange={(e) => setIntervalSec(Number(e.target.value))}
            data-testid="ha-applyinfo-interval"
          >
            {INTERVALS.map((s) => <option key={s} value={s}>{s === 0 ? W.refreshOff : W.seconds(s)}</option>)}
          </select>
        </label>
        <Checkbox label={W.withReplicas} checked={withReplicas} onChange={(e) => setWithReplicas(e.target.checked)} />
        {loading && <span className="text-slate-500">{W.reading}</span>}
      </div>

      {answer && (
        <span className="text-slate-600 dark:text-slate-300" data-testid="ha-applyinfo-host">
          {W.hostLine(hostInfo.current_node ?? '-', hostInfo.current_node_state ?? '-', hostInfo.heartbeat ?? '-')}
          {' · '}{W.collectedAt(answer.collected_at ? new Date(Number(answer.collected_at) * 1000).toLocaleTimeString() : '-', answer.elapsed_ms ?? '-')}
        </span>
      )}
      {hostInfo.current_node_state === 'master' && <span className="text-slate-500">{W.masterNote}</span>}
      {error && <span className="text-rose-600">{error}</span>}
      {haDbNames.length === 0 && <span className="text-slate-500">{W.noHaDb}</span>}

      {haDbNames.length > 0 && (
        <table className="border-collapse" data-testid="ha-applyinfo-table">
          <thead>
            <tr className="text-left text-slate-500">
              <th className={cell}>{W.colDb}</th>
              <th className={cell}>{W.colPeer}</th>
              <th className={cell}>{W.colResult}</th>
              <th className={cell}>{W.colProcesses}</th>
              <th className={cell}>{W.colApplied}</th>
              <th className={cell}>{W.colCopyDelay}</th>
              <th className={cell}>{W.colApplyDelay}</th>
              <th className={cell}>{W.colLogPos}</th>
              <th className={cell}>{W.colPeerState}</th>
              <th className={cell} />
            </tr>
          </thead>
          <tbody>
            {haDbNames.map((dbname) => {
              if (notLogged.includes(dbname)) {
                return (
                  <tr key={dbname} className="border-t border-slate-100 dark:border-white/5" data-testid={`ha-applyinfo-db-${dbname}`}>
                    <td className={`${cell} font-mono font-bold`}>{dbname}</td>
                    <td className={`${cell} text-amber-700 dark:text-amber-300`} colSpan={9}>{W.loginFirst}</td>
                  </tr>
                );
              }
              const db = byDb[dbname];
              const peers = db?.peers ?? [];
              if (peers.length === 0) {
                return (
                  <tr key={dbname} className="border-t border-slate-100 dark:border-white/5" data-testid={`ha-applyinfo-db-${dbname}`}>
                    <td className={`${cell} font-mono font-bold`}>{dbname}</td>
                    <td className={`${cell} text-slate-500`} colSpan={9}>{answer ? W.noPeers : W.reading}</td>
                  </tr>
                );
              }
              return peers.map((peer, i) => {
                const key = pairKey(dbname, peer.node);
                const est = estimates[key] ?? { copySec: null, applySec: null };
                const a = peer.applied;
                const copyLevel = delayLevel(peer.copy_delay, est.copySec);
                const applyLevel = delayLevel(peer.apply_delay, est.applySec);
                return (
                  <Fragment key={key}>
                    <tr className={i === 0 ? 'border-t border-slate-200 dark:border-white/10' : ''} data-testid={`ha-applyinfo-pair-${key}`}>
                      <td className={`${cell} font-mono font-bold`}>{i === 0 ? `${dbname}${db?.server_state ? ` (${db.server_state})` : ''}` : ''}</td>
                      <td className={cell}>
                        <span className="font-mono">{peer.node}</span>
                        <span className="text-slate-500"> {peer.node_state}{peer.kind === 'replica' ? ` · ${W.replica}` : ''}</span>
                        {peer.applies ? <span className="ml-1 text-emerald-600">{W.applies}</span> : <span className="ml-1 text-slate-400">{W.reference}</span>}
                      </td>
                      <td className={`${cell} ${RESULT_STYLE[peer.result] ?? ''}`}>{peer.result}{peer.errors?.length ? ` (${peer.errors.length})` : ''}</td>
                      <td className={cell}>{`${peer.copylogdb?.state ?? '-'} / ${peer.applylogdb?.state ?? '-'}`}</td>
                      <td className={`${cell} font-mono`}>
                        {a ? W.counts(a.insert_count, a.update_count, a.delete_count, a.commit_count, a.fail_count) : '-'}
                      </td>
                      <td className={`${cell} ${LEVEL_STYLE[copyLevel]}`} data-testid={`ha-applyinfo-copy-${key}`}>
                        {W.delay(peer.copy_delay?.delayed_log_page_count ?? '-', secText(est.copySec, W))}
                      </td>
                      <td className={`${cell} ${LEVEL_STYLE[applyLevel]}`} data-testid={`ha-applyinfo-apply-${key}`}>
                        {W.delay(peer.apply_delay?.delayed_log_page_count ?? '-', secText(est.applySec, W))}
                      </td>
                      <td className={`${cell} font-mono`}>
                        {`${lsaPage(peer.active?.append_lsa) ?? '-'} / ${lsaPage(peer.copied_active?.eof_lsa) ?? '-'} / ${lsaPage(a?.last_committed_lsa) ?? '-'}`}
                      </td>
                      <td className={cell}>{peer.active?.ha_server_state ?? '-'}</td>
                      <td className={cell}>
                        <Button size="sm" variant="ghost" onClick={() => toggle(setOpen, key)}>{open[key] ? W.hide : W.details}</Button>
                      </td>
                    </tr>
                    {open[key] && (
                      <tr data-testid={`ha-applyinfo-detail-${key}`}>
                        <td />
                        <td colSpan={9} className="pb-3">
                          <PairDetail peer={peer} W={W} rawShown={Boolean(rawOpen[key])} onRaw={() => toggle(setRawOpen, key)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              });
            })}
          </tbody>
        </table>
      )}
      <span className="text-slate-500">{W.legend}</span>
    </div>
  );
}

/** A pair's -v values by section, its errors, and the raw output on request. */
function PairDetail({ peer, W, rawShown, onRaw }) {
  const sections = [
    ['applied', W.secApplied, peer.applied],
    ['replica', W.secReplica, peer.replica],
    ['copied_active', W.secCopied, peer.copied_active],
    ['copied_archive', W.secArchive, peer.copied_archive],
    ['active', W.secActive, peer.active],
    ['copy_delay', W.colCopyDelay, peer.copy_delay],
    ['apply_delay', W.colApplyDelay, peer.apply_delay],
  ].filter(([, , value]) => value);
  return (
    <div className="flex flex-col gap-2 p-3 rounded bg-slate-50 dark:bg-white/5">
      <span className="font-mono text-slate-500">{peer.copy_log_path}{peer.elapsed_ms !== undefined ? ` · ${peer.elapsed_ms} ms` : ''}</span>
      {(peer.errors ?? []).map((e, i) => (
        <span key={i} className="text-rose-600">{e.section} · {W.errorCodes[e.code] ?? e.code}: <span className="font-mono">{e.message}</span></span>
      ))}
      <div className="grid grid-cols-2 gap-3">
        {sections.map(([id, title, value]) => (
          <div key={id}>
            <span className="font-medium">{title}</span>
            <table className="border-collapse">
              <tbody>
                {sectionRows(value).map(([k, v]) => (
                  <tr key={k}><td className="pr-3 text-slate-500">{k}</td><td className="font-mono break-all">{v}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      {Array.isArray(peer.unparsed) && peer.unparsed.length > 0 && (
        <span className="text-amber-700">{W.unparsed}: <span className="font-mono">{peer.unparsed.join(' | ')}</span></span>
      )}
      <div>
        <Button size="sm" variant="ghost" onClick={onRaw}>{rawShown ? W.rawHide : W.rawShow}</Button>
      </div>
      {rawShown && (
        <pre className="font-mono text-12 bg-slate-900 text-slate-100 p-3 rounded max-h-80 overflow-auto whitespace-pre-wrap" data-testid="ha-applyinfo-raw">
          {peer.raw_stdout}{peer.raw_stderr ? `\n--- stderr ---\n${peer.raw_stderr}` : ''}
        </pre>
      )}
    </div>
  );
}
