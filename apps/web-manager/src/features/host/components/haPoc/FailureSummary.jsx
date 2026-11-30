import React from 'react';
import { Typography } from '../../../../components/ds/foundation/Typography';

// POC (HA node add): where a run stopped (failed or cancelled) and what it
// had changed by then. Undoing is out of the POC: this is what the user needs
// to set things right by hand. The changes, and the commands that may still
// run on a node, come from CMS (their keys follow its list once fixed).

const cell = 'py-0.5 pr-6 align-top';

/**
 * `job`: the run's status. `causes`/`sshLabels`: the cause and what to do by
 * CMS's code. Shown only for a run that ended without success.
 */
export default function FailureSummary({ job, L, causes = {}, sshLabels }) {
  const steps = Array.isArray(job.steps) ? job.steps : [];
  // The step it stopped at: the failed one, else (a cancel) the one it was on.
  const at = steps.find((s) => s.state === 'failed')
    ?? steps.find((s) => String(s.no) === String(job.step_no))
    ?? null;
  const cancelled = job.job_status === 'cancelled';
  const known = causes[job.error];
  const detail = job.detail || at?.detail || '';
  const changed = Array.isArray(job.changed) ? job.changed : [];
  const running = Array.isArray(job.remote_maybe_running) ? job.remote_maybe_running : [];
  // The changes per node, in the order they were made.
  const byNode = [];
  for (const c of changed) {
    const last = byNode.find((b) => b.node === c.node);
    if (last) last.items.push(c);
    else byNode.push({ node: c.node, items: [c] });
  }
  return (
    <div className="flex flex-col gap-3 p-3 rounded border border-rose-300 bg-rose-50 dark:bg-rose-500/10 text-13" data-testid="ha-failure">
      <Typography variant="h4">{cancelled ? L.stoppedTitle : L.failedTitle}</Typography>
      {at && (
        <span data-testid="ha-failure-step">
          {L.stoppedAt}: {L.stepOf(at.no, job.step_count || steps.length)} {at.stage ? `(${at.stage}) ` : ''}{at.title || at.id}
          {at.node ? ` · ${at.node}` : ''}{at.db ? ` · ${at.db}` : ''}
        </span>
      )}
      {(job.error || job.message) && (
        <div className="flex flex-col gap-0.5" data-testid="ha-failure-cause">
          <span className="text-rose-600 dark:text-rose-300">
            {sshLabels.cause}: {known?.cause ?? job.error}{job.message ? ` — ${job.message}` : ''}
          </span>
          {(job.error_action || known?.todo) && <span>{sshLabels.todo}: {job.error_action || known.todo}</span>}
          {detail && <span className="font-mono text-slate-600 dark:text-slate-300 break-all">{sshLabels.detail}: {detail}</span>}
        </div>
      )}
      {running.length > 0 && (
        <div className="flex flex-col gap-1 p-2 rounded border-2 border-amber-500 bg-amber-100 dark:bg-amber-500/20" data-testid="ha-failure-running">
          <span className="font-bold text-amber-800 dark:text-amber-200">{L.maybeRunningTitle}</span>
          {running.map((r) => (
            <span key={`${r.node}|${r.what}`} className="font-mono">{r.node} · {r.what}{r.detail ? ` — ${r.detail}` : ''}</span>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1" data-testid="ha-failure-changed">
        <span className="font-medium">{L.changedTitle}</span>
        {byNode.length === 0 ? (
          <span className="text-slate-500">{L.changedNone}</span>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {byNode.map((b) => b.items.map((c, i) => (
                <tr key={`${b.node}|${i}`} className={i === 0 ? 'border-t border-rose-200 dark:border-white/10' : ''} data-testid={`ha-failure-changed-${b.node}`}>
                  <td className={`${cell} font-mono font-bold`}>{i === 0 ? b.node : ''}</td>
                  <td className={`${cell} text-slate-500`}>{c.stage || ''}</td>
                  <td className={cell}>{c.kind || c.step || ''}</td>
                  <td className={`${cell} font-mono break-all`}>{c.path || ''}{c.detail ? ` ${c.detail}` : ''}</td>
                </tr>
              )))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
