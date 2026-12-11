import React from 'react';
import { Typography } from '../../../../components/ds/foundation/Typography';
import { rowsOf } from './haPocShared';

const cell = 'py-1 pr-6 align-top';

/**
 * POC (HA node add): the replication records an earlier node of the same name left (CMS stale_records with
 * stale_copy_folder / stale_apply_info: [{ node, role, kind, db, path, deletable }]). A row (db_ha_apply_info)
 * can be deleted only where the database takes writes; elsewhere a role change is needed first.
 */
export default function StaleRecords({ rows: given, L, testId = 'ha-stale-records' }) {
  const rows = rowsOf(given).filter((r) => r && r.node);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <Typography variant="h4">{L.staleRecordsTitle}</Typography>
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-left text-slate-500">
            <th className={`${cell} font-medium`}>{L.staleCols.node}</th>
            <th className={`${cell} font-medium`}>{L.staleCols.role}</th>
            <th className={`${cell} font-medium`}>{L.staleCols.kind}</th>
            <th className={`${cell} font-medium`}>{L.staleCols.path}</th>
            <th className={`${cell} font-medium`}>{L.staleCols.deletable}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.node}|${r.kind}|${r.db}|${r.path}`} className="border-t border-slate-100 dark:border-white/5" data-testid={`${testId}-${r.node}-${r.kind}`}>
              <td className={`${cell} font-mono`}>{r.node}</td>
              <td className={cell}>{L.staleRoles[r.role] ?? r.role}</td>
              <td className={cell}>{L.staleKinds[r.kind] ?? r.kind}{r.db ? <span className="font-mono"> · {r.db}</span> : null}</td>
              <td className={`${cell} font-mono break-all`}>{r.path}</td>
              <td className={r.deletable === false ? `${cell} text-rose-600 dark:text-rose-300` : cell}>
                {r.deletable === false ? L.staleNotDeletable : L.staleDeletable}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
