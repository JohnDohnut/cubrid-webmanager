import React, { useState } from 'react';
import { useCM } from '../../../../constants/useCM';
import { DataTable, Group, Notice, Pairs } from './haParts';
import { stepTitle, todoLines, undoneResult } from './haPocShared';
import HaSubViewTabs from './HaSubViewTabs';

// POC (HA node add job): where a run stopped (failed or
// cancelled), what its automatic undo did (and where an undo failed), and
// without one what it had changed by then (what the user needs to set things
// right by hand). CMS gives: failure{no, stage, step, node, command, cause,
// stderr, action}, changes[] (in the order made; kind file, folder or process;
// written only when the run stopped without an undo), remote_maybe_running[],
// undone, auto_rollback, auto_rollback_result, auto_rollback_note and
// rollback_failed_node / _command / _output.

// The automatic undo ran (whole or in part): no change list comes, and a cancel's "nothing was undone" no longer holds.
const UNDO_RAN = new Set(['yes', 'failed', 'blocked']);

/**
 * `job`: the run's status. `causes`/`sshLabels`: the cause and what to do by
 * CMS's code. Shown only for a run that ended without success. `part`: all of it by default; 'summary' where it
 * stopped and why (the changes only counted; the command, the detail and, when the undo is blocked with its own
 * to-do, the to-do left for the details), 'details' those and what it had changed, one node at a time.
 */
export default function FailureSummary({ job, L, causes = {}, sshLabels, part = 'all' }) {
  const W = useCM().haAddSlave;
  const steps = Array.isArray(job.steps) ? job.steps : [];
  // CMS fills failure only when the run stopped without an undo; after an automatic one it comes with no step
  // (no 0, step ''), which is taken as none.
  const f = job.failure && typeof job.failure === 'object' && (Number(job.failure.no) > 0 || job.failure.step) ? job.failure : null;
  // The step it stopped at: CMS's failure, else the failed step, else (a cancel) the one it was on.
  const stepAt = steps.find((s) => s.state === 'failed') ?? steps.find((s) => String(s.no) === String(job.step_no)) ?? null;
  const at = f
    ? { no: f.no, stage: f.stage, title: stepAt && String(stepAt.no) === String(f.no) ? stepAt.title : f.step, id: f.step, node: f.node, db: stepAt?.db }
    : stepAt;
  const cancelled = job.job_status === 'cancelled';
  const known = causes[job.error];
  // failure.cause is a code like the top-level error: its words first.
  const cause = causes[f?.cause]?.cause || known?.cause || f?.cause || job.error;
  const undone = undoneResult(job);
  const autoUndone = UNDO_RAN.has(undone);
  const { todo, cms: cmsTodo } = cancelled && autoUndone ? { todo: '', cms: '' } : todoLines(known, job.error_action || f?.action, sshLabels);
  // The detail only when it says more than the message beside the cause.
  const rawDetail = f?.stderr || job.detail || stepAt?.detail || '';
  const detail = rawDetail && rawDetail !== job.message ? rawDetail : '';
  // No list at all (a CMS that does not report it) is not "nothing changed".
  const reported = Array.isArray(job.changes);
  const changed = reported ? job.changes : [];
  const running = Array.isArray(job.remote_maybe_running) ? job.remote_maybe_running : [];
  // The changes per node, in the order they were made.
  const byNode = [];
  for (const c of changed) {
    const last = byNode.find((b) => b.node === c.node);
    if (last) last.items.push(c);
    else byNode.push({ node: c.node, items: [c] });
  }
  const [nodePicked, setNodePicked] = useState(null);
  const nodes = byNode.map((b) => b.node);
  const nodeShown = part === 'details' && nodes.length > 1 ? (nodes.includes(nodePicked) ? nodePicked : nodes[0]) : null;
  const changedRows = byNode.filter((b) => !nodeShown || b.node === nodeShown).flatMap((b) => b.items.map((c, n) => ({ ...c, rowKey: `${b.node}|${n}`, first: n === 0 })));
  const changedList = !autoUndone && (
    <Group title={L.changedTitle} data-testid="ha-failure-changed">
      {nodeShown && (
        <HaSubViewTabs view={nodeShown} onView={setNodePicked} views={nodes} labels={Object.fromEntries(nodes.map((n) => [n, n]))} testId="ha-failure-node" />
      )}
      {!reported ? (
        <span>{L.changedUnknown}</span>
      ) : byNode.length === 0 ? (
        <span>{L.changedNone}</span>
      ) : (
        <div data-testid="ha-failure-changed-list">
          <DataTable
            maxRows={part === 'details' ? 6 : undefined}
            columns={[
              { header: W.colNode, accessor: 'node', cellClassName: 'font-mono', render: (node, c) => <span data-testid={`ha-failure-changed-${node}`}>{c.first ? node : ''}</span> },
              { header: L.steps, accessor: 'stage', render: (stage) => stage || '' },
              { header: W.colItem, accessor: 'kind', render: (kind, c) => `${L.changeKind[kind] ?? kind ?? ''}${c.step ? ` · ${c.step}` : ''}` },
              {
                header: W.planTabs.paths,
                accessor: 'path',
                cellClassName: 'break-all',
                render: (path, c) => (
                  <>
                    <span className="font-mono">{path || ''}</span>
                    {c.detail && <span className="block text-13">{c.detail}</span>}
                  </>
                ),
              },
            ]}
            data={changedRows}
          />
        </div>
      )}
    </Group>
  );
  // On the summary the cause alone (the undo blocked says what to do itself); the rest on the details.
  const brief = part === 'summary';
  const undoBlocked = job.job_status === 'rollback_blocked';
  const why = Boolean(job.error || job.message);
  const small = 'block text-13 break-all';
  const commandRow = f?.command && [L.failedCommand, <span className="font-mono break-all">{f.command}</span>];
  const todoRow = (todo || cmsTodo) && [sshLabels.todo, (
    <>
      {todo}
      {cmsTodo && <span className={small} data-testid="ha-failure-cms-todo">{cmsTodo}</span>}
    </>
  )];
  const detailRow = detail && [sshLabels.detail, <span className="font-mono text-13 break-all">{detail}</span>];
  if (part === 'details') {
    // The to-do on the details only when the summary leaves it out (an undo blocked); the command and the detail always.
    const more = why ? [commandRow, undoBlocked && todoRow, detailRow].filter(Boolean) : [];
    return changedList || more.length > 0 ? (
      <div className="flex flex-col gap-4" data-testid="ha-failure-details">
        {more.length > 0 && (
          <Group title={cancelled ? L.stoppedTitle : L.failedTitle} data-testid="ha-failure-cause-details"><Pairs width="150px" rows={more} /></Group>
        )}
        {changedList}
      </div>
    ) : null;
  }
  const rows = [
    at && [L.stoppedAt, (
      <span data-testid="ha-failure-step">
        {L.stepOf(at.no, job.step_count || steps.length)} {at.stage ? `(${at.stage}) ` : ''}{stepTitle(at, L.stepTitles)}
        {at.node ? ` · ${at.node}` : ''}{at.db ? ` · ${at.db}` : ''}
      </span>
    )],
    job.rollback_failed_node && [L.rollbackFailedAt, (
      <span data-testid="ha-failure-undo-failed">
        <b className="font-mono">{job.rollback_failed_node}</b>
        {job.rollback_failed_command ? <> · <code className="font-mono break-all">{job.rollback_failed_command}</code></> : null}
        {job.rollback_failed_output && <span className={`${small} font-mono`}>{job.rollback_failed_output}</span>}
      </span>
    )],
    why && [sshLabels.cause, (
      <>
        {cause}
        {job.message && <span className="block text-13 break-words">{job.message}</span>}
      </>
    )],
    why && !brief && commandRow,
    why && !(brief && undoBlocked) && todoRow,
    why && !brief && detailRow,
    running.length > 0 && [L.maybeRunningTitle, (
      <span data-testid="ha-failure-running">
        {running.map((x) => <span key={`${x.node}|${x.what}`} className="block font-mono">{x.node} · {x.what}{x.detail ? ` — ${x.detail}` : ''}</span>)}
      </span>
    )],
  ].filter(Boolean);
  return (
    <Notice variant="danger" title={cancelled ? L.stoppedTitle : L.failedTitle} data-testid="ha-failure">
      {undone && (
        <span data-testid="ha-failure-undone" data-undone={undone}>
          {undone === 'no' ? L.notUndone : L.undone[undone]}
          {undone !== 'no' && job.auto_rollback_note ? <span className="block text-13 break-words">{job.auto_rollback_note}</span> : null}
        </span>
      )}
      {rows.length > 0 && <div data-testid="ha-failure-cause"><Pairs width="190px" rows={rows} /></div>}
      {part === 'all' && changedList}
      {brief && !autoUndone && reported && changed.length > 0 && (
        <span data-testid="ha-failure-changed-count">{L.changedInDetails(changed.length)}</span>
      )}
      {brief && !autoUndone && !(reported && changed.length > 0) && changedList}
    </Notice>
  );
}
