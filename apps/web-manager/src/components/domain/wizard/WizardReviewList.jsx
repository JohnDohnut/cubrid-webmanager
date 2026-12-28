import React from 'react';

/**
 * The review step's summary: what will run, one row per value.
 * `rows`: [{ key, label, value }]; a row whose value is null or '' is left out.
 * A form label's trailing colon ("Backup level:") is dropped here.
 */
const labelText = (label) => (typeof label === 'string' ? label.replace(/\s*[:：]\s*$/, '') : label);

export function WizardReviewList({ rows, testId, children }) {
  const shown = rows.filter((r) => r && r.value !== null && r.value !== undefined && r.value !== '');
  return (
    <div className="space-y-4 text-15 py-2" data-testid={testId}>
      <dl className="grid grid-cols-[170px_1fr] gap-x-4 gap-y-2 rounded-lg border border-slate-200 dark:border-white/10 px-4 py-3">
        {shown.map((r) => (
          <React.Fragment key={r.key}>
            <dt className="text-slate-500 dark:text-slate-400">{labelText(r.label)}</dt>
            <dd className="font-medium text-slate-800 dark:text-slate-100 break-all" data-testid={testId ? `${testId}-${r.key}` : undefined}>{r.value}</dd>
          </React.Fragment>
        ))}
      </dl>
      {children}
    </div>
  );
}
