import React from 'react';
import { Checkbox } from '../../../../components/ds/forms/Checkbox';
import { Typography } from '../../../../components/ds/foundation/Typography';
import { rowsOf } from './haPocShared';

const cell = 'py-1 pr-6 align-top';

/**
 * POC (HA node add, HA settings apply): the HA group lock that ended jobs left on nodes (the plan's
 * stale_locks: node, holder_host, uuid, task, status), and the agreement to take it over (clear_stale_locks,
 * which the run then sends). `agreed`; `onAgree(on)`.
 */
export default function StaleLocks({ locks, W, agreed, onAgree }) {
  const rows = rowsOf(locks);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 p-3 rounded border border-amber-300 bg-amber-50 dark:bg-amber-500/10 text-13" data-testid="ha-plan-stale-locks">
      <Typography variant="h4">{W.staleLocksTitle}</Typography>
      <span className="text-amber-700 dark:text-amber-300">{W.staleLocksNote}</span>
      <table className="w-fit border-collapse">
        <thead>
          <tr className="text-left text-slate-500">
            {W.staleLocksCols.map((h) => <th key={h} className={`${cell} font-medium`}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={`${l.node}|${l.uuid}`} className="border-t border-amber-200 dark:border-white/10" data-testid={`ha-plan-stale-lock-${l.node}`}>
              <td className={`${cell} font-mono`}>{String(l.node ?? '-')}</td>
              <td className={`${cell} font-mono`}>{String(l.holder_host ?? '-')}</td>
              <td className={`${cell} font-mono`}>{String(l.uuid ?? '-')}</td>
              <td className={cell}>{W.busyTask[l.task] ?? String(l.task ?? '-')}</td>
              <td className={cell}>{String(l.status ?? '-')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Checkbox label={W.staleLocksConfirm} checked={agreed} onChange={(e) => onAgree(e.target.checked)} data-testid="ha-plan-stale-locks-confirm" />
    </div>
  );
}
