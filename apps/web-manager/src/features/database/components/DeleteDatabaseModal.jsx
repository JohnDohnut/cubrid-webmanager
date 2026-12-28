import { useState, useEffect } from 'react';
import { useDispatch, useSelector, shallowEqual } from 'react-redux';
import { closeDeleteDatabaseModal, fetchDatabaseStartInfo } from '../databaseSlice';
import { clearDatabaseLogin } from '../databaseCoreSlice';
import { databaseApi } from '../databaseApi';
import { databaseJobApi } from '../databaseJobApi';
import { volumeDirectory } from '../volumePath';
import { pageCount, volumePageSize } from '../volumePages';
import { useCmsJob } from '../../../infrastructure/hooks/useCmsJob';
import { JobWarnings } from '../../../infrastructure/cmsJob/JobWarnings';
import { getCmsJobLoadingSubtitle } from '../../../infrastructure/cmsJob/cmsJobUi';

import { Icon } from '../../../components/ds/foundation/Icon';
import { OperationWizard } from '../../../components/domain/wizard/OperationWizard';
import { wizardPhase } from '../../../components/domain/wizard/wizardPhase';
import { WizardReviewList } from '../../../components/domain/wizard/WizardReviewList';
import { Input } from '../../../components/ds/forms/Input';
import { Toggle } from '../../../components/ds/forms/Toggle';
import { Typography } from '../../../components/ds/foundation/Typography';
import { SectionHeader } from '../../../components/ds/foundation/SectionHeader';
import { InfoBanner } from '../../../components/ds/foundation/InfoBanner';
import { StatusBadge } from '../../../components/ds/foundation/StatusBadge';
import { Spinner } from '../../../components/ds/foundation/Spinner';
import { useActionState } from '../../../infrastructure/hooks/useActionState';
import { ModalStatusLoading,
  ModalStatusSuccess, 
  ModalStatusError 
} from '../../../components/ds/feedback/ActionStatus';
import { useCM } from '../../../constants/useCM';
import { useResetEffect } from '../../../infrastructure/hooks/useResetEffect';
import { useLatestRef } from '../../../infrastructure/hooks/useLatestRef';

// view states
const VIEW_FORM    = 'form';
const VIEW_LOADING = 'loading';
const VIEW_SUCCESS = 'success';
const VIEW_ERROR   = 'error';

export default function DeleteDatabaseModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const { isDeleteDatabaseModalOpen: isDeleteDBModalOpen } = useSelector((state) => state.databaseUI, shallowEqual);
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
  // What the job's follow-up could not do (cubrid.conf, stored login); the
  // copy or delete itself succeeded.
  const [warnings, setWarnings] = useState([]);
  // The database being deleted, for the loading and success views: a
  // successful delete refreshes start-info, which clears selectedDatabase.
  const [deletingDb, setDeletingDb] = useState('');

  const [deleteBackup, setDeleteBackup] = useState(false);
  const [volumeInfo, setVolumeInfo] = useState([]);
  const [fetchingVolumes, setFetchingVolumes] = useState(false);
  const [dbId, setDbId] = useState('dba');
  const [password, setPassword] = useState('');

  // Only when the modal opens: a successful delete clears selectedDatabase,
  // and re-running this then would reset the success view to the form.
  useResetEffect(({ selectedDatabase, selectedHostUid }) => {
    if (isDeleteDBModalOpen && selectedDatabase && selectedHostUid) {
      setDbId('dba');
      setPassword('');
      setDeleteBackup(false);
      setJobStatus(null);
      setDeletingDb('');
      setWarnings([]);
      setFetchingVolumes(true);
    }
  }, [isDeleteDBModalOpen], { selectedDatabase, selectedHostUid });
  // The database and host as they are when the modal opens: a successful
  // delete clears selectedDatabase, and this must not run again then.
  const atOpen = useLatestRef({ selectedDatabase, selectedHostUid });
  useEffect(() => {
    const { selectedDatabase: dbname, selectedHostUid: hostUid } = atOpen.current;
    if (isDeleteDBModalOpen && dbname && hostUid) {
      resetAction();
      databaseApi.getVolumeInfo(hostUid, dbname)
        .then(res => {
          if (res?.spaceinfo) {
            setVolumeInfo(
              res.spaceinfo.map(item => {
                // A log volume's pages are logpagesize: CMS counts them so.
                const pageSize = parseInt(volumePageSize(item, res) || res.pagesize || 0);
                // Page counts may come with thousands separators ("3,904"), or as "-".
                const totalPages = pageCount(item?.totalpage);
                const freePages = pageCount(item?.freepage);
                return {
                  name: item?.name || item?.spacename || '—',
                  type: item?.type || '—',
                  path: item?.path || volumeDirectory(item) || '—',
                  sizeMB: totalPages
                    ? ((totalPages * pageSize) / (1024 * 1024)).toFixed(1)
                    : '—',
                  // Free pages as a size like the volume's (log volumes have none: blank from CMS).
                  free: freePages !== null
                    ? `${((freePages * pageSize) / (1024 * 1024)).toFixed(1)} M`
                    : '—',
                };
              })
            );
          }
        })
        .catch(() => {})
        .finally(() => setFetchingVolumes(false));
    }
  }, [isDeleteDBModalOpen, resetAction, atOpen]);

  if (!isDeleteDBModalOpen) return null;

  const handleDelete = async () => {
    startAction();
    setJobStatus(null);
    const hostUid = selectedHostUid;
    const dbname = selectedDatabase;
    setDeletingDb(dbname);
    // wasBackgrounded() is about the last runJob call; a failed login never
    // reaches one, so its error must show regardless.
    let submitted = false;
    try {
      const loginRes = await databaseApi.loginDatabase(hostUid, dbname, {
        id: dbId, password,
      });
      if (!(loginRes.success || loginRes.status === 'success' || (!loginRes.error && !loginRes.code))) {
        throw loginRes;
      }
      submitted = true;
      const job = await runJob(
        () => databaseJobApi.submitDelete(hostUid, dbname, { delbackup: deleteBackup ? 'y' : 'n' }),
        { onProgress: (j) => setJobStatus(j.jobStatus ?? j.status) }
      );
      // Mirrors the backend forgetting the deleted database's stored login
      // (DatabaseLifecycleService.forgetDeletedDatabase). Runs even if
      // backgrounded — it uses the names captured at submit time above.
      dispatch(clearDatabaseLogin({ hostUid, dbname }));
      dispatch(fetchDatabaseStartInfo(hostUid));
      // A backgrounded job's outcome belongs to the job panel, not this
      // modal, which may already be open for another database.
      if (!wasBackgrounded()) {
        setWarnings(job?.warnings ?? []);
        endSuccess(CM.databaseDeletedMsg(dbname));
      }
    } catch (err) {
      if (!submitted || !wasBackgrounded()) {
        endError(typeof err === 'string' ? err : (err?.message || err?.note || CM.authOrOperationFailedMsg));
      }
    }
  };

  const handleClose = () => dispatch(closeDeleteDatabaseModal());

  const typeColors = {
    'Data': 'text-sky-500 bg-sky-500/8 border-sky-500/20',
    'Index': 'text-violet-500 bg-violet-500/8 border-violet-500/20',
    'Temp': 'text-amber-500 bg-amber-500/8 border-amber-500/20',
    'Active_log': 'text-emerald-500 bg-emerald-500/8 border-emerald-500/20',
    'Archive_log': 'text-slate-400 bg-slate-400/8 border-slate-400/20',
  };

  const getTypeStyle = (type) =>
    typeColors[type] || 'text-slate-400 bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10';

  const targetStep = (
        <div className="space-y-4 animate-in fade-in duration-200">
          <div>
            <SectionHeader title={CM.targetSelection} icon="database" badge={CM.permanent} />
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-rose-500/5 border border-rose-500/20">
              <div className="w-8 h-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                <Icon name="database" size="sm" weight={300} className="text-rose-500" />
              </div>
              <div className="flex-1 min-w-0">
                <Typography variant="p" className="text-slate-800 dark:text-slate-100 font-bold text-16 leading-none truncate">{selectedDatabase}</Typography>
              </div>
              <StatusBadge label={CM.destructiveAction} variant="rose" pulse={true} className="rounded-full" />
            </div>
          </div>

          <InfoBanner title={CM.criticalWarning} variant="warning">
            {CM.deleteDatabaseWarningDesc}
          </InfoBanner>

          <div>
            <SectionHeader 
              title={CM.volumesToDelete} 
              icon="hard_drive" 
              badge={volumeInfo.length > 0 ? CM.assetsCountLabel(volumeInfo.length) : null}
            />
            <div className="rounded-xl border border-slate-100 dark:border-white/5 overflow-hidden">

            {fetchingVolumes ? (
              <div className="flex items-center justify-center gap-2.5 py-10 text-slate-400 dark:text-slate-500">
                <Spinner size="xs" />
                <Typography variant="caption" className="font-bold tracking-widest uppercase">{CM.fetchingAssets}</Typography>
              </div>
            ) : volumeInfo.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-slate-400 dark:text-slate-500 gap-2">
                <Icon name="hard_drive" size="lg" weight={100} className="opacity-20" />
                <Typography variant="caption" className="font-bold uppercase tracking-widest">{CM.noVolumesDetected}</Typography>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/5 max-h-[220px] overflow-y-auto custom-scrollbar">
                {volumeInfo.map((v, i) => (
                  <div key={i} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-slate-50/50 dark:hover:bg-white/2 transition-colors">
                    <Icon name="hard_drive" size="sm" weight={300} className="text-slate-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-13 font-bold text-slate-700 dark:text-slate-200 leading-none mb-0.5">{v.name}</p>
                      <p className="text-11 text-slate-400 font-medium truncate">{v.path}</p>
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-11 font-black border uppercase tracking-wider ${getTypeStyle(v.type)}`}>
                      {v.type}
                    </span>
                    <div className="shrink-0 text-right min-w-[60px]">
                      <p className="text-13 font-mono font-bold text-slate-700 dark:text-slate-200 leading-none tabular-nums">{v.sizeMB} M</p>
                      <p className="text-11 text-slate-400 font-medium tabular-nums">{CM.freeSpaceLabel(v.free)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

          <div>
            <SectionHeader title={CM.recoveryCleanup} icon="folder_delete" />
            <div 
              className={`flex items-center gap-4 p-4 border rounded-2xl transition-all duration-200 cursor-pointer select-none
                ${deleteBackup
                  ? 'bg-rose-500/5 border-rose-500/25 shadow-[0_2px_16px_rgba(244,63,94,0.04)]'
                  : 'bg-white dark:bg-white/2 border-slate-100 dark:border-white/5 hover:border-slate-200 dark:hover:border-white/10'}`}
              onClick={() => setDeleteBackup(!deleteBackup)}
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all shrink-0
                ${deleteBackup ? 'bg-rose-500/10 border-rose-500/20 text-rose-500' : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/5 text-slate-400'}`}>
                <Icon name="folder_delete" size="xs" weight={300} />
              </div>
              <div className="flex-1 min-w-0">
                <Typography variant="p" className={`font-bold text-13 tracking-tight transition-colors ${deleteBackup ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
                  {CM.purgeLinkedBackups}
                </Typography>
                <Typography variant="caption" className="text-slate-400 dark:text-slate-500 font-medium mt-0.5 leading-snug">
                  {CM.purgeLinkedBackupsDesc}
                </Typography>
              </div>
              <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                <Toggle 
                  variant="danger"
                  checked={deleteBackup}
                  onChange={setDeleteBackup}
                />
              </div>
            </div>
          </div>
        </div>
  );

  const authStep = (
    <div className="space-y-5">
      <WizardReviewList
        testId="delete-database-review"
        rows={[
          { key: 'database', label: CM.databaseName, value: selectedDatabase },
          { key: 'volumes', label: CM.volumesToDelete, value: volumeInfo.length > 0 ? CM.assetsCountLabel(volumeInfo.length) : null },
          { key: 'delbackup', label: CM.purgeLinkedBackups, value: deleteBackup ? CM.yes : CM.no },
        ]}
      />
        <div className="space-y-5 py-2 animate-in fade-in duration-200 max-w-[400px] mx-auto">
          <InfoBanner title={CM.authorizationPointTitle}>
            {CM.confirmCredentialsToDeleteDesc(selectedDatabase)}
          </InfoBanner>

          <div className="space-y-3">
            <Input
              data-testid="delete-database-dba-id-input"
              label={CM.userName}
              value={dbId}
              onChange={e => setDbId(e.target.value)}
              placeholder="dba"
              icon="person"
              autoFocus
            />
            <Input
              data-testid="delete-database-dba-password-input"
              type="password"
              label={CM.password}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              icon="key"
            />
          </div>

          <Typography variant="caption" className="text-slate-400 dark:text-slate-500 font-medium text-center leading-relaxed block px-2">
            {CM.finalDeleteStepDesc}
          </Typography>
        </div>
    </div>
  );

  const result = isSuccess ? (
    <ModalStatusSuccess
      title={CM.success}
      message={deletingDb}
      onConfirm={handleClose}
      confirmText={CM.ok}
    >
      <JobWarnings warnings={warnings} />
    </ModalStatusSuccess>
  ) : isError ? (
    <ModalStatusError
      title={CM.failure}
      error={error}
      guidance={CM.deleteDbGuidance}
      onRetry={handleDelete}
      onCancel={handleClose}
      retryText={CM.retry}
      cancelText={CM.dismiss}
    />
  ) : null;

  return (
    <OperationWizard
      onClose={handleClose}
      title={{ input: CM.deleteDatabase, running: CM.dbaConfirm, success: CM.deleteSuccessful, error: CM.executionError }}
      subtitle={CM.deleteDatabaseConfirm}
      icon="delete_forever"
      iconVariant={{ input: 'danger' }}
      maxWidth="600px"
      testId="delete-database"
      steps={[{ key: 'target', label: CM.targetSelection, icon: 'database', content: targetStep }]}
      review={{ label: CM.dbaConfirm, icon: 'admin_panel_settings', content: authStep }}
      phase={wizardPhase({ isLoading, isSuccess, isError })}
      onRun={handleDelete}
      runLabel={CM.confirmDelete}
      runIcon="delete_forever"
      runVariant="danger"
      closable={!isLoading}
      cancelTestId="delete-database-cancel-btn"
      nextTestId="delete-database-confirm-btn"
      runTestId="delete-database-confirm-btn"
      progress={(
        <ModalStatusLoading
          title={CM.deletingDatabase}
          subtitle={getCmsJobLoadingSubtitle(deletingDb, jobStatus, CM)}
          variant="danger"
          onBackground={jobStatus ? () => { background(); handleClose(); } : undefined}
        />
      )}
      result={result}
      onBackToInput={resetAction}
    />
  );
}
