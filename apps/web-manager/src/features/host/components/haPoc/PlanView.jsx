import React from 'react';
import { Checkbox } from '../../../../components/ds/forms/Checkbox';
import { Typography } from '../../../../components/ds/foundation/Typography';
import StageSteps from './StageSteps';
import { isPromoteStep } from './haPocShared';

// POC (HA node add): what CMS's plan (ha_add_nodes, action plan) says it
// will do, shown before run: the nodes and their roles, the promotion to HA
// master (single server), the backup source when it is not the master, the other databases on the new nodes, each new
// node's paths, what changes in which file, the sizes, the replication
// processes added, the warnings, and the steps run will follow.
// Nothing has changed yet when it is shown.

const cell = 'py-1 pr-6 align-top';

const megabytes = (bytes) => {
  const n = Number(bytes);
  return Number.isFinite(n) ? `${(n / 1024 / 1024).toFixed(1)} MB` : '-';
};

/**
 * `plan`: the status response's plan. `agreed`: the confirmation keys the
 * user gave (here or in the first step); `onAgree(key, on)`.
 */
export default function PlanView({ plan, W, L, agreed, onAgree }) {
  const list = (names) => (Array.isArray(names) && names.length ? names.join(', ') : W.none);
  const roleName = { master: W.roleMaster, slave: W.roleSlave, replica: W.roleReplica };
  const required = Array.isArray(plan.confirm_required) ? plan.confirm_required : [];
  const confirmLabel = {
    confirm_master_restart: W.singleConfirm,
    confirm_other_db_restart: W.otherConfirm,
    confirm_new_node_db_restart: W.newNodeDbConfirm,
  };
  const steps = plan.steps ?? [];
  const newNodeDbs = (plan.new_node_databases ?? []).filter((n) => (n.running?.length ?? 0) + (n.staying_single?.length ?? 0) > 0);
  const paths = plan.node_paths ?? [];
  const pkChecks = plan.primary_key_check ?? [];
  const pkStatus = { ok: W.pkOk, partial: W.pkPartial, failed: W.pkFailed, not_logged_in: W.pkNotLoggedIn };
  const pkStyle = { ok: 'text-emerald-600', partial: 'text-amber-600', failed: 'text-rose-500', not_logged_in: 'text-slate-500' };
  return (
    <div className="flex flex-col gap-4 text-13" data-testid="ha-plan">
      <span>{W.planLocal(plan.local?.host ?? '-', plan.local?.state ?? '-')} · {W.planMaster(plan.master_host ?? '-')}</span>
      {plan.backup_source?.host && plan.backup_source.state !== 'master' && (
        <span data-testid="ha-plan-backup-source">
          {W.planBackupSource(plan.backup_source.host, roleName[plan.backup_source.state] ?? plan.backup_source.state, plan.master_host ?? '-')}
        </span>
      )}
      <span>{W.colDatabase}: {list(plan.db_names)}</span>

      <Typography variant="h4">{W.haNodes}</Typography>
      <table className="w-fit border-collapse">
        <thead>
          <tr className="text-left text-slate-500">
            <th className={`${cell} font-medium`}>{W.colNode}</th>
            <th className={`${cell} font-medium`}>{W.role}</th>
            <th className={`${cell} font-medium`}>{W.colVersion}</th>
          </tr>
        </thead>
        <tbody>
          {(plan.nodes ?? []).map((node) => (
            <tr key={node.host} className="border-t border-slate-100 dark:border-white/5" data-testid={`ha-plan-node-${node.host}`}>
              <td className={`${cell} font-mono`}>{node.host}{node.local ? ` (${W.thisHost})` : ''}</td>
              <td className={cell}>{roleName[node.role] ?? node.role}{node.new ? ` · ${W.planNew}` : ''}</td>
              <td className={cell}>{node.version ?? '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {plan.convert && (
        <div className="flex flex-col gap-1 p-3 rounded border border-amber-300 bg-amber-50 dark:bg-amber-500/10" data-testid="ha-plan-convert">
          <Typography variant="h4">{W.promoteTitle}</Typography>
          <span className="text-amber-700 dark:text-amber-300">{W.singleWarning}</span>
          <span>{W.haList} <b>{list(plan.convert.ha_databases)}</b></span>
          <span>{W.restartList} <b>{list(plan.convert.restart_databases)}</b></span>
          <span>{W.otherRestartList} {list(plan.convert.other_running_databases)}</span>
          <span>{W.singleStayList} {list(plan.convert.single_databases)}</span>
        </div>
      )}
      {newNodeDbs.length > 0 && (
        <div className="flex flex-col gap-1 p-3 rounded border border-amber-300 bg-amber-50 dark:bg-amber-500/10" data-testid="ha-plan-new-node-dbs">
          <Typography variant="h4">{W.newNodeDbsTitle}</Typography>
          <span className="text-amber-700 dark:text-amber-300">{W.newNodeDbsNote}</span>
          {newNodeDbs.map((n) => (
            <span key={n.host} data-testid={`ha-plan-new-node-dbs-${n.host}`}>
              <b className="font-mono">{n.host}</b>: {W.newNodeDbsRunning} {list(n.running)} · {W.newNodeDbsSingle} {list(n.staying_single)}
            </span>
          ))}
        </div>
      )}
      {required.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="ha-plan-confirm">
          {required.map((key) => (
            <Checkbox key={key} label={confirmLabel[key] ?? key} checked={agreed.includes(key)} onChange={(e) => onAgree(key, e.target.checked)} />
          ))}
        </div>
      )}

      {pkChecks.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="ha-plan-pk">
          <Typography variant="h4">{W.pkTitle}</Typography>
          <span className="text-slate-500">{W.pkNote}</span>
          <table className="w-fit border-collapse">
            <tbody>
              {pkChecks.map((c) => (
                <tr key={c.db} className="border-t border-slate-100 dark:border-white/5" data-testid={`ha-plan-pk-${c.db}`}>
                  <td className={`${cell} font-mono`}>{c.db}</td>
                  <td className={`${cell} ${pkStyle[c.status] ?? ''}`}>{pkStatus[c.status] ?? c.status}</td>
                  <td className={`${cell} font-mono break-all`}>
                    {Array.isArray(c.tables) && c.tables.length > 0 ? W.pkTables(c.tables.join(', ')) : (c.status === 'ok' ? W.pkNone : '')}
                    {c.message ? ` ${c.message}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {Array.isArray(plan.warnings) && plan.warnings.length > 0 && (
        <div className="flex flex-col gap-1 text-amber-700 dark:text-amber-300" data-testid="ha-plan-warnings">
          {plan.warnings.map((text) => <span key={text}>{text}</span>)}
        </div>
      )}

      <span>{W.planSizes(megabytes(plan.backup_bytes), megabytes(plan.transfer_bytes))}</span>
      {Array.isArray(plan.process_increase) && plan.process_increase.length > 0 && (
        <span>{W.planProcesses}: {plan.process_increase.map((p) => `${p.host} +${p.copylogdb ?? 0}/+${p.applylogdb ?? 0}`).join(', ')}</span>
      )}

      {paths.length > 0 && (
        <>
          <Typography variant="h4">{W.planPaths}</Typography>
          <table className="w-full border-collapse" data-testid="ha-plan-paths">
            <thead>
              <tr className="text-left text-slate-500">
                <th className={`${cell} font-medium`}>{W.colNode}</th>
                <th className={`${cell} font-medium`}>{W.colDatabase}</th>
                <th className={`${cell} font-medium`}>{W.colVol}</th>
                <th className={`${cell} font-medium`}>{W.colLog}</th>
                <th className={`${cell} font-medium`}>{W.colLob}</th>
                <th className={`${cell} font-medium`}>{W.colReplLog}</th>
                <th className={`${cell} font-medium`}>{W.colReceive}</th>
              </tr>
            </thead>
            <tbody>
              {paths.map((p) => (
                <tr key={`${p.host}|${p.db}`} className="border-t border-slate-100 dark:border-white/5">
                  <td className={`${cell} font-mono`}>{p.host}</td>
                  <td className={`${cell} font-mono`}>{p.db}</td>
                  {['vol', 'log', 'lob', 'repl_log_home', 'receive'].map((key) => (
                    <td key={key} className={`${cell} font-mono break-all`}>{p[key] || '-'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <Typography variant="h4">{W.planChanges}</Typography>
      <table className="w-full border-collapse" data-testid="ha-plan-changes">
        <thead>
          <tr className="text-left text-slate-500">
            <th className={`${cell} font-medium`}>{W.colNode}</th>
            <th className={`${cell} font-medium`}>{W.colFile}</th>
            <th className={`${cell} font-medium`}>{W.colKey}</th>
            <th className={`${cell} font-medium`}>{W.colBefore}</th>
            <th className={`${cell} font-medium`}>{W.colAfter}</th>
          </tr>
        </thead>
        <tbody>
          {(plan.changes ?? []).map((c) => (
            <tr key={`${c.host}|${c.file}|${c.key}`} className="border-t border-slate-100 dark:border-white/5">
              <td className={`${cell} font-mono`}>{c.host}</td>
              <td className={`${cell} font-mono`}>{c.file}</td>
              <td className={`${cell} font-mono`}>{c.key}</td>
              <td className={`${cell} font-mono text-slate-500 break-all`}>{c.before || '-'}</td>
              <td className={`${cell} font-mono break-all`}>{c.after || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <Typography variant="h4">{W.planSteps(steps.filter((step) => plan.convert || !isPromoteStep(step)).length)}</Typography>
      <StageSteps steps={steps} groups={L.stageGroups} promoting={Boolean(plan.convert)} testId="ha-plan-steps" />
    </div>
  );
}
