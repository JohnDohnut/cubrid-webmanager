import React, { useState } from 'react';
import { Modal } from '../../../../components/ds/layout/Modal';
import { Button } from '../../../../components/ds/foundation/Button';
import { Checkbox } from '../../../../components/ds/forms/Checkbox';

/**
 * POC (HA node add, HA settings apply): the HA lock of a stopped job let go by force (CMS force_unlock), agreed
 * first: HA is started by hand after it; nothing of the job is undone; only this host's lock lines go.
 */
export default function ForceUnlockModal({ L, onCancel, onConfirm }) {
  const [agreed, setAgreed] = useState(false);
  const go = () => { if (agreed) onConfirm(); };
  return (
    <Modal
      isOpen
      title={L.forceUnlockTitle}
      icon="lock_open"
      onClose={onCancel}
      onSubmit={go}
      submitDisabled={!agreed}
      testId="ha-force-unlock"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>{L.relogCancel}</Button>
          <Button onClick={go} disabled={!agreed} data-testid="ha-force-unlock-go">{L.forceUnlockGo}</Button>
        </div>
      )}
    >
      <div className="flex flex-col gap-3 text-13">
        <span className="text-rose-600 dark:text-rose-300" data-testid="ha-force-unlock-note">{L.forceUnlockNote}</span>
        <span data-testid="ha-force-unlock-others">{L.forceUnlockOthers}</span>
        <span>{L.forceUnlockScope}</span>
        <Checkbox label={L.forceUnlockConfirm} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} data-testid="ha-force-unlock-confirm" />
      </div>
    </Modal>
  );
}
