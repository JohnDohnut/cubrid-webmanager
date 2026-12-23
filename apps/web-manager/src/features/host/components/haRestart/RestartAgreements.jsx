import React from 'react';
import { Checkbox } from '../../../../components/ds/forms/Checkbox';
import { Typography } from '../../../../components/ds/foundation/Typography';
import StaleLocks from '../haPoc/StaleLocks';

const STOP_ROLES = ['replica', 'slave', 'master'];

/**
 * What a checked restart asks before it runs: the HA group lock other jobs left (taken over only when agreed,
 * as the plan asks: `lockKeys`), the order of the full restart with its agreement (every node stops: Replica,
 * then Slave, then Master; the old Master starts first, the others once it is active), and the automatic
 * start of the stopped nodes again on a failure or cancel. `fullRestart`: the plan's order ({ stop_order,
 * start_order, nodes: [{ host, role }] }), shown as CMS will run it; without it, `self`, `peers`: the group's
 * nodes ({ name, role }) as the heartbeat list gave them when the window opened. `agreed`: the keys agreed;
 * `onAgree(key, on)`.
 */
export default function RestartAgreements({ self, peers, fullRestart, staleLocks, lockKeys, A, W, agreed, onAgree, autoRollback, onAutoRollback }) {
  const roleName = { master: W.roleMaster, slave: W.roleSlave, replica: W.roleReplica };
  const named = (n) => `${n.name} (${roleName[n.role] ?? n.role})`;
  const planned = planOrder(fullRestart);
  let stopOrder, startOrder, master;
  if (planned) {
    ({ master } = planned);
    stopOrder = planned.stop.map(named).join(' → ');
    // The first of the start order alone; the others together once it is active (no order among them).
    const others = planned.start.slice(1).map(named).join(', ');
    startOrder = [named(planned.start[0]), others].filter(Boolean).join(' → ');
  } else {
    const nodes = [self, ...(Array.isArray(peers) ? peers : [])].filter((n) => n?.name);
    stopOrder = STOP_ROLES.flatMap((role) => nodes.filter((n) => n.role === role)).map(named).join(' → ');
    master = nodes.find((n) => n.role === 'master');
    // The old Master first; the others together once it is active (no order among them).
    const others = nodes.filter((n) => n !== master).map(named).join(', ');
    startOrder = master ? [named(master), others].filter(Boolean).join(' → ') : others;
  }
  return (
    <div className="flex flex-col gap-4 text-13" data-testid="ha-restart-agreements">
      <StaleLocks locks={staleLocks} required={lockKeys} W={W} agreed={agreed} onAgree={onAgree} />
      <div className="flex flex-col gap-2 p-3 rounded border border-amber-300 bg-amber-50 dark:bg-amber-500/10" data-testid="ha-restart-order">
        <Typography variant="h4">{A.orderTitle}</Typography>
        <span className="text-amber-700 dark:text-amber-300">{A.orderNote}</span>
        <span data-testid="ha-restart-stop-order">{W.fullRestartStopOrder(stopOrder)}</span>
        <span className="text-slate-500">{W.fullRestartStopEach}</span>
        <span data-testid="ha-restart-start-order">{W.fullRestartStartOrder(startOrder)}</span>
        <span className="text-slate-500">{A.startNote(master?.name ?? '-')}</span>
        <Checkbox
          label={A.fullRestartConfirm}
          checked={agreed.includes('confirm_full_restart')}
          onChange={(e) => onAgree('confirm_full_restart', e.target.checked)}
          data-testid="ha-restart-full-restart-confirm"
        />
      </div>
      <Checkbox
        label={A.autoRollback}
        checked={autoRollback}
        onChange={(e) => onAutoRollback(e.target.checked)}
        data-testid="ha-restart-auto-rollback"
      />
    </div>
  );
}

/** The plan's stop and start order as nodes ({ name, role } from the plan's nodes), its master the first to start; null without both orders. */
function planOrder(fullRestart) {
  const stop = fullRestart?.stop_order;
  const start = fullRestart?.start_order;
  if (!Array.isArray(stop) || !Array.isArray(start) || stop.length === 0 || start.length === 0) return null;
  const roles = new Map((Array.isArray(fullRestart.nodes) ? fullRestart.nodes : []).filter((n) => n?.host).map((n) => [n.host, n.role]));
  const node = (host) => ({ name: host, role: roles.get(host) ?? '' });
  const startNodes = start.map(node);
  return { stop: stop.map(node), start: startNodes, master: startNodes[0] };
}
