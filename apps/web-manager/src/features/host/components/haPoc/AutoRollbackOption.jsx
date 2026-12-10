import React from 'react';
import { Checkbox } from '../../../../components/ds/forms/Checkbox';

/**
 * POC (HA node add, HA settings apply): the run's automatic undo (auto_rollback), off by default. When on:
 * that the undo restarts the group once more when the plan says so (`restartsGroup`, the plan's
 * full_restart.rollback_restarts_group), and that a master that does not become active is not undone
 * (`masterRestart`: the run restarts the master).
 */
export default function AutoRollbackOption({ checked, onChange, restartsGroup = false, masterRestart = false, W, disabled = false }) {
  return (
    <div className="flex flex-col gap-1 text-13" data-testid="ha-auto-rollback">
      <Checkbox
        label={W.autoRollback}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        data-testid="ha-auto-rollback-check"
      />
      {checked && restartsGroup && (
        <span className="text-amber-700 dark:text-amber-300" data-testid="ha-auto-rollback-group">{W.autoRollbackGroupNote}</span>
      )}
      {checked && masterRestart && (
        <span className="text-slate-500" data-testid="ha-auto-rollback-stalled">{W.autoRollbackStalledNote}</span>
      )}
    </div>
  );
}
