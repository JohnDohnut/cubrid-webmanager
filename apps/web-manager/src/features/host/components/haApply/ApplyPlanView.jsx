import React from 'react';
import { Checkbox } from '../../../../components/ds/forms/Checkbox';
import { Button } from '../../../../components/ds/foundation/Button';
import { Typography } from '../../../../components/ds/foundation/Typography';
import FullRestartBox from '../haPoc/FullRestartBox';

const cell = 'py-1 pr-6 align-top';

/**
 * POC (HA settings apply): what ha_apply_config's plan says: what each value that differs needs
 * (reload, node restart, full restart, or refused), per node, in which order; the choice between
 * applying now (with the restarts agreed) and later by hand. `later`: the user chose later.
 * `agreed`: the confirmation keys given; `onAgree(key, on)`; `onChoose(later)`.
 */
export default function ApplyPlanView({ plan, A, W, L, later, onChoose, agreed, onAgree }) {
  const changes = Array.isArray(plan.changes) ? plan.changes : [];
  const nodes = Array.isArray(plan.nodes) ? plan.nodes : [];
  const order = Array.isArray(plan.order) ? plan.order : [];
  const required = Array.isArray(plan.confirm_required) ? plan.confirm_required : [];
  const refused = plan.overall === 'refused';
  const nothing = plan.overall === 'none';
  const roleName = { master: W.roleMaster, slave: W.roleSlave, replica: W.roleReplica };
  return (
    <div className="flex flex-col gap-4 text-13" data-testid="ha-apply-plan">
      <span data-testid="ha-apply-overall">
        {A.overallLabel}: <b className={refused ? 'text-rose-500' : ''}>{A.overall[plan.overall] ?? plan.overall ?? '-'}</b>
      </span>
      {refused && (
        <div className="flex flex-col gap-1 p-3 rounded border border-rose-300 bg-rose-50 dark:bg-rose-500/10" data-testid="ha-apply-refused">
          <Typography variant="h4">{A.refusedTitle}</Typography>
          {changes.filter((c) => c.needed === 'refuse').map((c) => (
            <span key={`${c.host}|${c.file}|${c.key}`}><b className="font-mono">{c.host} · {c.key}</b>{c.reason ? `: ${c.reason}` : ''}</span>
          ))}
          <span>{A.refusedNote}</span>
        </div>
      )}
      {nothing && <span className="text-emerald-600" data-testid="ha-apply-nothing">{A.nothingNote}</span>}

      {changes.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="ha-apply-changes">
          <Typography variant="h4">{A.changesTitle}</Typography>
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left text-slate-500">
                {[A.colNode, A.colFile, A.colKey, A.colRunning, A.colFileValue, A.colDetected, A.colNeeded, A.colReason].map((h) => (
                  <th key={h} className={`${cell} font-medium`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={`${c.host}|${c.file}|${c.key}`} className="border-t border-slate-100 dark:border-white/5" data-testid={`ha-apply-change-${c.host}-${c.key}`}>
                  <td className={`${cell} font-mono`}>{c.host}</td>
                  <td className={`${cell} font-mono`}>{c.file}</td>
                  <td className={`${cell} font-mono`}>{c.key}</td>
                  <td className={`${cell} font-mono break-all`}>{c.running_value || W.notSet}</td>
                  <td className={`${cell} font-mono break-all`}>{c.file_value || W.notSet}</td>
                  <td className={cell}>{A.detectedBy[c.detected_by] ?? c.detected_by ?? '-'}</td>
                  <td className={`${cell} ${c.needed === 'refuse' ? 'text-rose-500' : ''}`}>{A.needed[c.needed] ?? c.needed ?? '-'}</td>
                  <td className={`${cell} text-slate-500 break-all`}>{c.reason || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {nodes.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="ha-apply-nodes">
          <Typography variant="h4">{A.nodesTitle}</Typography>
          <table className="w-fit border-collapse">
            <thead>
              <tr className="text-left text-slate-500">
                {[A.colNode, A.colRole, A.colNeeded, A.colKeys].map((h) => <th key={h} className={`${cell} font-medium`}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {nodes.map((n) => (
                <tr key={n.host} className="border-t border-slate-100 dark:border-white/5" data-testid={`ha-apply-node-${n.host}`}>
                  <td className={`${cell} font-mono`}>{n.host}</td>
                  <td className={cell}>{roleName[n.role] ?? n.role ?? '-'}</td>
                  <td className={cell}>{A.needed[n.needed] ?? A.overall[n.needed] ?? n.needed ?? '-'}</td>
                  <td className={`${cell} font-mono`}>{Array.isArray(n.why) && n.why.length ? n.why.join(', ') : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {order.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="ha-apply-order">
          <Typography variant="h4">{A.orderTitle}</Typography>
          <ol className="flex flex-col gap-0.5 list-decimal pl-5">
            {order.map((o, i) => (
              <li key={`${o.host}|${o.action}|${i}`}><span className="font-mono">{o.host}</span>: {A.action[o.action] ?? o.action}</li>
            ))}
          </ol>
        </div>
      )}

      {!refused && !nothing && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Button size="sm" variant={later ? 'secondary' : 'primary'} onClick={() => onChoose(false)} data-testid="ha-apply-now">{A.applyNow}</Button>
            <Button size="sm" variant={later ? 'primary' : 'secondary'} onClick={() => onChoose(true)} data-testid="ha-apply-later">{A.applyLater}</Button>
          </div>
          {later && <span data-testid="ha-apply-later-note">{A.applyLaterNote}</span>}
          {!later && (
            <>
              <FullRestartBox
                fullRestart={plan.full_restart}
                masterHost={plan.full_restart?.start_order?.[0]}
                W={W}
                L={L}
                later={false}
                chooser={false}
                note={A.fullRestartNote}
                startNote={A.fullRestartStartNote}
                agreed={agreed.includes('confirm_full_restart')}
                onAgree={(on) => onAgree('confirm_full_restart', on)}
              />
              {required.includes('confirm_node_restart') && (
                <Checkbox
                  label={A.nodeRestartConfirm}
                  checked={agreed.includes('confirm_node_restart')}
                  onChange={(e) => onAgree('confirm_node_restart', e.target.checked)}
                  data-testid="ha-apply-node-restart-confirm"
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
