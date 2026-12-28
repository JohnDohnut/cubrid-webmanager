import React, { useState, useEffect } from 'react';
import { useDispatch, useSelector, shallowEqual } from 'react-redux';
import { closeCompactDatabaseModal } from '../databaseSlice';
import { databaseJobApi } from '../databaseJobApi';
import { useCmsJob } from '../../../infrastructure/hooks/useCmsJob';
import { getCmsJobLoadingSubtitle } from '../../../infrastructure/cmsJob/cmsJobUi';

import {
  CaDialogField,
  CaDialogFieldGrid,
  CaDialogGroup,
} from '../../../components/ds/layout/CaDialogLayout';
import { Checkbox } from '../../../components/ds/forms/Checkbox';
import { Input } from '../../../components/ds/forms/Input';
import { Typography } from '../../../components/ds/foundation/Typography';
import { useActionState } from '../../../infrastructure/hooks/useActionState';
import { 
  ModalStatusLoading, 
  ModalStatusSuccess, 
  ModalStatusError 
} from '../../../components/ds/feedback/ActionStatus';
import { useCM } from '../../../constants/useCM';
import CompactResultView from './CompactResultView';
import { useResetEffect } from '../../../infrastructure/hooks/useResetEffect';
import { OperationWizard } from '../../../components/domain/wizard/OperationWizard';
import { WizardReviewList } from '../../../components/domain/wizard/WizardReviewList';
import { wizardPhase } from '../../../components/domain/wizard/wizardPhase';

export default function CompactDatabaseModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const { isCompactDatabaseModalOpen } = useSelector((state) => state.databaseUI, shallowEqual);
  const { selectedDatabase } = useSelector((state) => state.database, shallowEqual);
  const { selectedHostUid } = useSelector((state) => state.host, shallowEqual);
  const {
    error,
    startAction,
    endSuccess,
    endError,
    resetAction,
    isLoading,
    isSuccess,
    isError
  } = useActionState();
  const { runJob, background, wasBackgrounded } = useCmsJob();
  const [jobStatus, setJobStatus] = useState(null);

  const [verbose, setVerbose] = useState(false);
  // The job's output, shown as tables when Space Monitoring Details was on.
  const [resultLog, setResultLog] = useState(null);

  useResetEffect(() => {
    if (isCompactDatabaseModalOpen) {
      setVerbose(false);
      setResultLog(null);
    }
  }, [isCompactDatabaseModalOpen]);
  useEffect(() => {
    if (isCompactDatabaseModalOpen) resetAction();
  }, [isCompactDatabaseModalOpen, resetAction]);

  if (!isCompactDatabaseModalOpen) return null;

  const handleCompact = async () => {
    if (!selectedHostUid || !selectedDatabase) return;

    startAction();
    try {
      const payload = {
        verbose: verbose ? 'y' : 'n',
      };
      const job = await runJob(
        () => databaseJobApi.submitCompact(selectedHostUid, selectedDatabase, payload),
        { onProgress: (j) => setJobStatus(j.jobStatus ?? j.status) }
      );
      if (!wasBackgrounded()) {
        setResultLog(job?.result?.log ?? null);
        endSuccess();
      }
    } catch (err) {
      if (!wasBackgrounded()) endError(typeof err === 'string' ? err : err.message || CM.compactionFailed);
    }
  };

  const handleClose = () => {
    dispatch(closeCompactDatabaseModal());
    resetAction();
  };

  const optionsStep = (
    <div className="space-y-4">
      <CaDialogGroup title={CM.database}>
        <CaDialogFieldGrid labelWidth="130px">
          <CaDialogField label={CM.compactDatabaseName}>
            <Input
              value={selectedDatabase || ''}
              disabled
              icon="database"
              size="sm"
            />
          </CaDialogField>
          <CaDialogField fullWidth>
            <Checkbox
              checked={verbose}
              onChange={(e) => setVerbose(e.target.checked)}
              label={CM.verboseMonitoring}
            />
          </CaDialogField>
        </CaDialogFieldGrid>
      </CaDialogGroup>

      <CaDialogGroup title={CM.compactDescriptionInformation}>
        <Typography variant="p" className="text-14 leading-relaxed whitespace-pre-line text-slate-600 dark:text-slate-400">
          {CM.compactDatabaseDescription}
        </Typography>
      </CaDialogGroup>
    </div>
  );

  const review = (
    <WizardReviewList
      testId="compact-database-review"
      rows={[
        { key: 'database', label: CM.compactDatabaseName, value: selectedDatabase },
        { key: 'verbose', label: CM.verboseMonitoring, value: verbose ? CM.yes : CM.no },
      ]}
    />
  );

  const result = isSuccess ? (
    <ModalStatusSuccess
      title={CM.compactionComplete}
      message={selectedDatabase}
      onConfirm={handleClose}
      confirmText={CM.ok}
    >
      <CompactResultView log={resultLog} />
    </ModalStatusSuccess>
  ) : isError ? (
    <ModalStatusError
      title={CM.compactionFailed}
      error={error}
      guidance={CM.compactDbGuidance}
      onRetry={handleCompact}
      onCancel={handleClose}
      retryText={CM.retry}
      cancelText={CM.dismiss}
    />
  ) : null;

  return (
    <OperationWizard
      onClose={handleClose}
      title={CM.dynamicCompaction}
      subtitle={CM.compactDatabaseMessage}
      icon="compress"
      maxWidth={isSuccess && resultLog ? '760px' : '480px'}
      testId="compact-database"
      steps={[{ key: 'options', label: CM.options, icon: 'tune', content: optionsStep }]}
      review={{ content: review }}
      phase={wizardPhase({ isLoading, isSuccess, isError })}
      onRun={handleCompact}
      runLabel={CM.ok}
      runIcon="play_circle"
      runTestId="compact-database-run-btn"
      progress={(
        <ModalStatusLoading
          title={CM.consolidatingBlocks}
          subtitle={getCmsJobLoadingSubtitle(selectedDatabase, jobStatus, CM)}
          onBackground={() => { background(); handleClose(); }}
        />
      )}
      result={result}
      onBackToInput={resetAction}
    />
  );
}
