import React from 'react';
import { State } from './haParts';
import { isFullRestartStep, isPromoteStep, stateVariant, stepTitle } from './haPocShared';

// The script's stages (S1..S21) in their groups, as the design's step table
// has them; the promotion (S4..S8) is there only for a single server. R3 (after
// the checks, before the backup) removes what an earlier node of the same name left.
const GROUP_OF_STAGE = {
  S1: 'precheck', S2: 'precheck', S3: 'precheck',
  R3: 'oldRecords',
  S4: 'promote', S5: 'promote', S6: 'promote', S7: 'promote', S8: 'promote',
  S9: 'backup', S10: 'backup',
  S11: 'newConfig',
  S12: 'restore', S13: 'restore', S14: 'restore',
  S15: 'newStart', S16: 'newStart',
  S17: 'existing', S18: 'existing',
  S19: 'verify', S20: 'verify', S21: 'verify',
};

// The full restart (S18 full_*: stop every node, start from the old master) is a group of its own.
// With it, the new nodes' first log copy comes from the restarted master inside it (first_copylog at S18).
const inFullRestart = (step) => isFullRestartStep(step) || (step.id === 'first_copylog' && step.stage === 'S18');
const groupOf = (step) => (inFullRestart(step) ? 'fullRestart' : GROUP_OF_STAGE[step.stage] ?? (isPromoteStep(step) ? 'promote' : ''));

/**
 * Steps (the plan's or a job's) under their group names, each with its stage,
 * node and database; with `states`, each step's state and detail too.
 * `promoting`: a single server's promotion is shown; on an HA host its steps
 * are left out. `groups`: the group names.
 */
export default function StageSteps({ steps, groups, titles, promoting, states = false, testId }) {
  const shown = (steps ?? []).filter((step) => promoting || groupOf(step) !== 'promote');
  const blocks = [];
  for (const step of shown) {
    const group = groupOf(step);
    const last = blocks[blocks.length - 1];
    if (last && last.group === group) last.steps.push(step);
    else blocks.push({ group, steps: [step] });
  }
  const cols = states ? 'grid-cols-[36px_44px_minmax(0,1fr)_120px_110px_170px]' : 'grid-cols-[36px_44px_minmax(0,1fr)_120px_110px]';
  return (
    <div className="flex flex-col text-14 text-slate-800 dark:text-slate-200" data-testid={testId}>
      {blocks.map((block) => (
        <div key={`${block.group}-${block.steps[0].no}`} data-testid={`ha-stage-group-${block.group || 'other'}`}>
          {block.group && (
            <div className="border-b border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-3 py-1.5 text-13 font-bold text-slate-700 dark:text-slate-300">{groups[block.group]}</div>
          )}
          <ol>
            {block.steps.map((step) => (
              <li key={step.no} className={`grid ${cols} items-center gap-x-2 border-b border-slate-100 dark:border-white/5 px-3 py-1.5`} data-no={step.no} data-state={step.state ?? ''} data-testid={testId ? `${testId}-${step.no}` : undefined}>
                <span className="text-slate-600 dark:text-slate-400">{step.no}</span>
                <span className="text-slate-600 dark:text-slate-400">{step.stage || ''}</span>
                <span>{stepTitle(step, titles)}</span>
                <span className="font-mono break-all">{step.node || ''}</span>
                <span className="font-mono break-all">{step.db || ''}</span>
                {states && step.state && <State variant={stateVariant(step.state)} label={step.state} pulse={step.state === 'running'} />}
                {states && step.detail && <span className="col-span-4 col-start-3 text-13 break-all">{step.detail}</span>}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
