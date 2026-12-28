import React, { useState, useEffect } from 'react';
import { freeSpaceText } from '../volumePages';
import { useDispatch, useSelector, shallowEqual } from 'react-redux';
import { closeAddVolumeModal, fetchDatabaseSpaceInfo, volumesChanged } from '../databaseSlice';
import { databaseJobApi } from '../databaseJobApi';
import { useCmsJob } from '../../../infrastructure/hooks/useCmsJob';
import { getCmsJobLoadingSubtitle } from '../../../infrastructure/cmsJob/cmsJobUi';
import { databaseApi } from '../databaseApi';
import { useCM } from '../../../constants/useCM';

import { Icon } from '../../../components/ds/foundation/Icon';
import { Input } from '../../../components/ds/forms/Input';
import { FormField } from '../../../components/ds/forms/FormField';
import { Typography } from '../../../components/ds/foundation/Typography';
import { SectionHeader } from '../../../components/ds/foundation/SectionHeader';
import { InfoBanner } from '../../../components/ds/foundation/InfoBanner';
import { useActionState } from '../../../infrastructure/hooks/useActionState';
import { ModalStatusLoading,
  ModalStatusSuccess, 
  ModalStatusError 
} from '../../../components/ds/feedback/ActionStatus';
import { checkPositiveNumber } from '@api-interfaces';
import { inputIssueText } from '../inputIssueText';
import { useResetEffect } from '../../../infrastructure/hooks/useResetEffect';
import { OperationWizard } from '../../../components/domain/wizard/OperationWizard';
import { WizardReviewList } from '../../../components/domain/wizard/WizardReviewList';
import { wizardPhase } from '../../../components/domain/wizard/wizardPhase';

const PURPOSE_OPTIONS = [
  {
    value: 'data',
    labelKey: 'volumeTypeData',
    icon: 'database',
  },
  {
    value: 'temp',
    labelKey: 'volumeTypeTemp',
    icon: 'timer',
  },
];

const SIZE_PRESETS = [
  { label: '128 M', mb: 128 },
  { label: '256 M', mb: 256 },
  { label: '512 M', mb: 512 },
  { label: '1 G', mb: 1024 },
  { label: '4 G', mb: 4096 },
  { label: '10 G', mb: 10240 },
  { label: '20 G', mb: 20480 },
];

export default function AddVolumeModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const { isAddVolumeModalOpen } = useSelector((state) => state.databaseUI, shallowEqual);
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

  const [volStatus, setVolStatus] = useState({ freespace: '', volpath: '' });
  const [purpose, setPurpose] = useState('data');
  const [path, setPath] = useState('');
  const [sizeMB, setSizeMB] = useState(512);
  const [sizeUnit, setSizeUnit] = useState('M');
  const [fetchingStatus, setFetchingStatus] = useState(false);

  // Custom-capacity input displays/accepts whichever unit is selected, but
  // sizeMB itself (used for numberOfPages/payload/presets) always stays in MiB.
  const displaySize = sizeUnit === 'G' ? parseFloat((sizeMB / 1024).toFixed(3)) : sizeMB;
  const handleDisplaySizeChange = (value) => {
    const parsed = parseFloat(value) || 0;
    setSizeMB(sizeUnit === 'G' ? parsed * 1024 : parsed);
  };

  const numberOfPages = Math.floor(sizeMB * 1024 / 16);
  // addvoldb refuses 0 or less (util_cs.c addvoldb); there is no upper limit.
  const sizeIssue = checkPositiveNumber(sizeMB);
  useEffect(() => {
    if (isAddVolumeModalOpen && selectedHostUid && selectedDatabase) {
      resetAction();
      const fetchStatus = async () => {
        setFetchingStatus(true);
        try {
          const response = await databaseApi.getAddVolStatus(selectedHostUid, selectedDatabase);
          setVolStatus(response);
          setPath(response.volpath || '');
        } catch (err) {
          console.error('Failed to fetch add volume status:', err);
        } finally {
          setFetchingStatus(false);
        }
      };
      fetchStatus();
    }
  }, [isAddVolumeModalOpen, selectedHostUid, selectedDatabase, resetAction]);
  useResetEffect(() => {
    if (isAddVolumeModalOpen && selectedHostUid && selectedDatabase) {
      setPurpose('data');
      setSizeMB(512);
    }
  }, [isAddVolumeModalOpen, selectedHostUid, selectedDatabase]);

  if (!isAddVolumeModalOpen) return null;

  const handleAdd = async () => {
    if (!selectedHostUid || !selectedDatabase) return;
    
    startAction();

    try {
      const payload = {
        volname: '',
        purpose,
        path,
        numberofpages: numberOfPages.toString(),
        size_need_mb: `${sizeMB.toFixed(3)}(MB)`
      };
      const hostUid = selectedHostUid;
      const dbname = selectedDatabase;
      await runJob(
        () => databaseJobApi.submitAddVol(hostUid, dbname, payload),
        { onProgress: (j) => setJobStatus(j.jobStatus ?? j.status) }
      );
      // The database has a new volume: re-read its space info (DB dashboard,
      // space and volume screens) and the host dashboard's volume table,
      // also when this job was backgrounded.
      dispatch(fetchDatabaseSpaceInfo({ hostUid, dbname }));
      dispatch(volumesChanged(hostUid));
      // This job may have been backgrounded (and the modal reopened for a
      // different database) by the time it settles — its outcome then
      // belongs to the global job tray, not this now-reused modal instance.
      if (!wasBackgrounded()) endSuccess();
    } catch (err) {
      if (!wasBackgrounded()) endError(typeof err === 'string' ? err : err.message || CM.failure);
    }
  };

  const handleClose = () => {
    dispatch(closeAddVolumeModal());
    resetAction();
  };
  // The database and its free space, above every input step.
  const target = (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/4 px-4 py-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <Icon name="database" size="16px" weight={300} className="text-amber-500 shrink-0" />
        <Typography title={selectedDatabase} variant="p" className="text-14 font-medium text-slate-700 dark:text-slate-200 font-mono truncate">{selectedDatabase}</Typography>
      </div>
      <Typography variant="p" className="text-14 font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
        {fetchingStatus ? CM.calculating : `${CM.availableSpace}: ${freeSpaceText(volStatus.freespace)}`}
      </Typography>
    </div>
  );
  const step = (content) => (
    <div className="space-y-7 animate-in fade-in duration-200">
      {target}
      {content}
    </div>
  );
  const typeStep = step(
    <div className="space-y-4">
       <SectionHeader title={CM.volumeType} icon="category" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label={CM.volumeType}>
        {PURPOSE_OPTIONS.map((opt) => {
          const isActive = purpose === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPurpose(opt.value)}
              role="radio"
              aria-checked={isActive}
              className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-colors
                ${isActive
                  ? 'bg-amber-500/8 border-amber-500/40'
                  : 'bg-slate-50 dark:bg-white/4 border-slate-200 dark:border-white/10 hover:border-amber-500/40'
                }`}
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0
                ${isActive ? 'bg-amber-500/10 border-amber-500/25' : 'bg-white dark:bg-white/5 border-transparent'}`}
              >
                <Icon name={opt.icon} size="14px" weight={300} className={isActive ? 'text-amber-500' : 'text-slate-400'} />
              </div>
              <Typography variant="p" className="flex-1 text-14 font-medium text-slate-700 dark:text-slate-200">
                {CM[opt.labelKey]}
              </Typography>
              <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${isActive ? 'border-amber-500/40' : 'border-slate-300 dark:border-white/20'}`}>
                {isActive && <div className="w-2 h-2 rounded-full bg-amber-500" />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
  const sizeStep = step(
    <div className="space-y-5">
       <SectionHeader title={CM.volumeSize} icon="straighten" />

      <div className="flex flex-wrap gap-1.5 px-0.5">
        {SIZE_PRESETS.map((preset) => (
          <button
            key={preset.mb}
            type="button"
            onClick={() => setSizeMB(preset.mb)}
            className={`px-3 py-1.5 rounded-lg border text-13 font-medium transition-colors
              ${sizeMB === preset.mb
                ? 'bg-amber-500/10 border-amber-500/40 text-amber-500 shadow-xs'
                : 'bg-white dark:bg-white/2 border-slate-100 dark:border-white/5 text-slate-400 hover:border-amber-500/30 hover:text-amber-500'
              }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          type="number"
          label={CM.customCapacity}
          value={displaySize}
          onChange={(e) => handleDisplaySizeChange(e.target.value)}
          min={0}
          error={inputIssueText(sizeIssue, CM)}
          data-testid="add-volume-size-input"
          icon="memory"
          suffix={
            <button
              type="button"
              onClick={() => setSizeUnit((u) => (u === 'M' ? 'G' : 'M'))}
              className="text-12 font-medium text-slate-400 dark:text-slate-500 hover:text-amber-500 tracking-widest bg-slate-100 dark:bg-white/5 hover:bg-amber-500/10 px-2 py-0.5 rounded-md border border-slate-200/50 dark:border-white/5 hover:border-amber-500/30 transition-all cursor-pointer"
              title={CM.switchUnit}
            >
              {sizeUnit}
            </button>
          }
          min={0}
        />
        <FormField label={CM.blocksAllocated} labelId="add-volume-page-count-label">
          <output
            aria-labelledby="add-volume-page-count-label"
            className="h-10 px-4 flex items-center justify-between bg-slate-50/50 dark:bg-white/2 border border-slate-100 dark:border-white/5 rounded-xl"
          >
            <span className="text-15 font-medium font-mono text-slate-700 dark:text-slate-200 tabular-nums">{numberOfPages.toLocaleString()}</span>
            <span className="text-12 text-slate-400 dark:text-slate-500">{CM.pagesLabel}</span>
          </output>
        </FormField>
      </div>
    </div>
  );
  const pathStep = step(
    <div className="space-y-4">
       <SectionHeader title={CM.volumeDir} icon="folder_zip" />
      <div className="grid grid-cols-1 gap-4">
        <Input label={CM.volumeDir} value={path} onChange={(e) => setPath(e.target.value)} placeholder="/var/lib/cubrid/volumes" icon="folder_zip" className="font-mono!" required />
      </div>
    </div>
  );

  const review = (
    <WizardReviewList
      testId="add-volume-review"
      rows={[
        { key: 'database', label: CM.databaseName, value: selectedDatabase },
        { key: 'type', label: CM.volumeType, value: CM[PURPOSE_OPTIONS.find((opt) => opt.value === purpose)?.labelKey] },
        { key: 'size', label: CM.customCapacity, value: `${displaySize} ${sizeUnit}` },
        { key: 'pages', label: CM.blocksAllocated, value: numberOfPages.toLocaleString() },
        { key: 'path', label: CM.volumeDir, value: path },
      ]}
    >
    <InfoBanner title={CM.privilegedOperation} icon="shield_lock">
      {CM.addVolumeNote}
    </InfoBanner>
    </WizardReviewList>
  );

  const result = isSuccess ? (
    <ModalStatusSuccess
      title={CM.storageExpanded}
      message={CM.addVolumeSuccessMessage('', selectedDatabase)}
      onConfirm={handleClose}
      confirmText={CM.ok}
    />
  ) : isError ? (
    <ModalStatusError
      title={CM.scalingFailed}
      error={error}
      guidance={CM.addVolumeGuidance}
      onRetry={handleAdd}
      onCancel={handleClose}
      retryText={CM.retryAddVolume}
      cancelText={CM.dismiss}
    />
  ) : null;

  const cannotRun = !path || Boolean(sizeIssue) || fetchingStatus;
  return (
    <OperationWizard
      onClose={handleClose}
      title={{ input: CM.provisionVolume, running: CM.volumeAllocation, success: CM.allocationSuccessful, error: CM.allocationInterrupted }}
      subtitle={CM.extendDiskCapacity(selectedDatabase)}
      icon={{ input: 'add_to_drive', running: 'add_box', success: 'add_box', error: 'add_box' }}
      maxWidth="560px"
      testId="add-volume"
      closable={{ running: false }}
      steps={[
        { key: 'type', label: CM.volumeType, icon: 'category', content: typeStep },
        { key: 'size', label: CM.volumeSize, icon: 'straighten', content: sizeStep, canNext: !sizeIssue },
        { key: 'path', label: CM.volumeDir, icon: 'folder_zip', content: pathStep, canNext: Boolean(path) && !fetchingStatus },
      ]}
      review={{ content: review }}
      phase={wizardPhase({ isLoading, isSuccess, isError })}
      onRun={handleAdd}
      runLabel={CM.addVolume}
      runIcon="add_to_drive"
      runDisabled={cannotRun}
      runTestId="add-volume-save-btn"
      progress={(
        <ModalStatusLoading
          title={CM.scalingFoundation}
          subtitle={getCmsJobLoadingSubtitle(selectedDatabase, jobStatus, CM)}
          onBackground={() => { background(); handleClose(); }}
        />
      )}
      result={result}
      onBackToInput={resetAction}
    />
  );
}
