import React, { useState, useEffect, useCallback, useRef } from 'react';
import { checkIntInRange, UNLOAD_CACHED_PAGES_MIN, UNLOAD_ESTIMATED_SIZE_MIN } from '@api-interfaces';
import { useDispatch, useSelector, shallowEqual } from 'react-redux';
import { closeUnloadDatabaseModal, openUnloadResultModal, fetchDatabaseStartInfo } from '../databaseSlice';
import { databaseApi } from '../databaseApi';
import { databaseJobApi } from '../databaseJobApi';
import { useCmsJob } from '../../../infrastructure/hooks/useCmsJob';
import { getCmsJobLoadingSubtitle } from '../../../infrastructure/cmsJob/cmsJobUi';
import { useCM } from '../../../constants/useCM';
import { requestErrorText } from '../../../infrastructure/errors/serverErrorText';

import UnloadConfigSection from './unload/UnloadConfigSection';
import UnloadContentSection from './unload/UnloadContentSection';
import UnloadAdvancedOptions from './unload/UnloadAdvancedOptions';
import { unloadClassFlags } from './unload/unloadClassFlags';
import { unloadBlockedReason, unloadStepBlockedReasons } from './unload/unloadBlockedReason';

import { Icon } from '../../../components/ds/foundation/Icon';
import { useActionState } from '../../../infrastructure/hooks/useActionState';
import {
  ModalStatusLoading,
  ModalStatusError,
} from '../../../components/ds/feedback/ActionStatus';
import { useResetEffect } from '../../../infrastructure/hooks/useResetEffect';
import { OperationWizard } from '../../../components/domain/wizard/OperationWizard';
import { WizardReviewList } from '../../../components/domain/wizard/WizardReviewList';
import { wizardPhase } from '../../../components/domain/wizard/wizardPhase';

const INITIAL_FORM_DATA = {
  targetDbName: '',
  targetDirectory: '',
  dbUsername: 'dba',
  dbPassword: '',
  schemaScope: 'all', // 'all' | 'selected' | 'none'
  dataScope: 'selected', // 'selected' | 'none'
  selectedTables: [],
  useDelimitedIdentifier: false,
  includeReferencedTables: false,
  usePrefixOutputFile: false,
  prefixOutputFile: '',
  useFileForHash: false,
  fileForHash: '',
  useCachedPages: false,
  cachedPages: '',
  useEstimateInstances: false,
  estimateInstances: '',
};

// The same empty list on every render: a new one would remake every callback on it.
const NO_DATABASES = [];

export default function UnloadDatabaseModal() {
  const CM = useCM();
  const dispatch = useDispatch();
  const { isUnloadDatabaseModalOpen: isUnloadDBModalOpen } = useSelector((state) => state.databaseUI, shallowEqual);
  const { selectedDatabase, databasesByHost, activeDatabasesByHost } = useSelector((state) => state.database, shallowEqual);
  const { selectedHostUid } = useSelector((state) => state.host, shallowEqual);
  const databases = databasesByHost[selectedHostUid] || [];
  const activeDatabases = activeDatabasesByHost[selectedHostUid] || NO_DATABASES;

  const currentDb = databases.find((db) => db.dbname === selectedDatabase);

  const {
    error: actionError,
    startAction,
    endError,
    resetAction,
    isLoading,
    isError,
  } = useActionState();
  const { runJob, background, wasBackgrounded } = useCmsJob();
  const [jobStatus, setJobStatus] = useState(null);

  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [dynamicTables, setDynamicTables] = useState([]);
  const [isTablesLoading, setIsTablesLoading] = useState(false);
  // Why the table list could not be read; null when it was read (even empty).
  const [tablesError, setTablesError] = useState(null);
  // Only the latest read's result counts: one a newer read replaced is dropped.
  const tablesReadRef = useRef(0);

  const fetchTables = useCallback(async () => {
    if (!selectedHostUid || !selectedDatabase) return;
    const read = ++tablesReadRef.current;
    setIsTablesLoading(true);
    setTablesError(null);
    try {
      const status = activeDatabases.includes(selectedDatabase) ? 'on' : 'off';
      const res = await databaseApi.getClassInfo(selectedHostUid, selectedDatabase, status);
      if (read !== tablesReadRef.current) return;
      const userTables = res.userclass?.[0]?.class?.map((c) => c.classname) || [];
      setDynamicTables(userTables);
      setFormData((prev) => ({
        ...prev,
        selectedTables: prev.schemaScope === 'all' ? userTables : prev.selectedTables,
      }));
    } catch (err) {
      if (read !== tablesReadRef.current) return;
      setDynamicTables([]);
      setTablesError(requestErrorText(err));
    } finally {
      if (read === tablesReadRef.current) setIsTablesLoading(false);
    }
  }, [selectedHostUid, selectedDatabase, activeDatabases]);

  useResetEffect(() => {
    if (isUnloadDBModalOpen && selectedDatabase) {
      setFormData({
        ...INITIAL_FORM_DATA,
        targetDbName: selectedDatabase,
        targetDirectory: currentDb?.dbdir || '',
        dbUsername: 'dba',
        dbPassword: '',
        fileForHash: currentDb?.dbdir ? `${currentDb.dbdir}/hashfile` : '',
        prefixOutputFile: selectedDatabase || '',
      });
    }
  }, [isUnloadDBModalOpen, selectedDatabase, currentDb, selectedHostUid]);
  useEffect(() => {
    if (isUnloadDBModalOpen && selectedDatabase) {
      resetAction();
      // databases can be stale/empty right after a host switch (resetDatabaseState
      // clears it synchronously while the refetch is still in flight) — refetch
      // so currentDb.dbdir resolves to the real path instead of falling through
      // to a fabricated default that doesn't match this host's actual layout.
      if (selectedHostUid && !currentDb) {
        dispatch(fetchDatabaseStartInfo(selectedHostUid));
      }
      const read = async () => { await fetchTables(); };
      void read();
    }
  }, [isUnloadDBModalOpen, selectedDatabase, currentDb, selectedHostUid, dispatch, fetchTables, resetAction]);

  if (!isUnloadDBModalOpen) return null;

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSchemaScopeChange = (val) => {
    setFormData((prev) => ({
      ...prev,
      schemaScope: val,
      selectedTables: val === 'all' ? [...dynamicTables] : prev.selectedTables,
      includeReferencedTables: val === 'selected' ? prev.includeReferencedTables : false,
    }));
  };

  const handleDataScopeChange = (val) => {
    setFormData((prev) => ({
      ...prev,
      dataScope: val,
    }));
  };

  const handleTableToggle = (table) => {
    setFormData((prev) => ({
      ...prev,
      selectedTables: prev.selectedTables.includes(table)
        ? prev.selectedTables.filter((t) => t !== table)
        : [...prev.selectedTables, table],
    }));
  };

  const handleSelectAllTables = (allTables) => {
    setFormData((prev) => ({
      ...prev,
      selectedTables: prev.selectedTables.length === allTables.length ? [] : [...allTables],
    }));
  };

  // The engine's ranges (db-op-input-limits); an unchecked option is not sent.
  const numberIssues = {
    cachedPages: formData.useCachedPages ? checkIntInRange(formData.cachedPages, UNLOAD_CACHED_PAGES_MIN) : null,
    estimateInstances: formData.useEstimateInstances ? checkIntInRange(formData.estimateInstances, UNLOAD_ESTIMATED_SIZE_MIN) : null,
  };
  const tablesState = {
    tablesLoading: isTablesLoading,
    tablesFailed: Boolean(tablesError),
    noTables: dynamicTables.length === 0,
  };
  const blockedReason = unloadBlockedReason(formData, numberIssues, CM, tablesState);
  // Each step's own reason, shown while that step is the current one.
  const stepReasons = unloadStepBlockedReasons(formData, numberIssues, CM, tablesState);
  const isFormValid = !blockedReason;

  const handleUnloadDatabase = async () => {
    if (!selectedHostUid || !selectedDatabase || !isFormValid) return;

    startAction();
    try {
      const isSchemaIncluded = formData.schemaScope !== 'none';
      const isDataIncluded = formData.dataScope !== 'none';
      const { ref, classonly } = unloadClassFlags(formData);

      const payload = {
        targetdir: formData.targetDirectory,
        isSchemaIncluded,
        isDataIncluded,
        dbuser: formData.dbUsername || 'dba',
        dbpasswd: formData.dbPassword || '',
        usehash: formData.useFileForHash ? 'yes' : 'no',
        hashdir: formData.useFileForHash ? formData.fileForHash : '',
        // "all" always means unfiltered (empty class list), regardless of
        // whether selectedTables/dynamicTables happen to match in length —
        // comparing counts here raced against fetchTables() re-populating
        // both on refetch, and any mismatch sent a stale/partial class
        // filter instead of the "everything" the user actually asked for,
        // which could unload zero classes if that stale list didn't line
        // up with the database's real schema.
        class: formData.schemaScope === 'all'
          ? []
          : formData.selectedTables.map((t) => ({ classname: t })),
        ref,
        classonly,
        delimit: formData.useDelimitedIdentifier ? 'yes' : 'no',
        estimate: formData.useEstimateInstances ? String(formData.estimateInstances) : '',
        prefix: formData.usePrefixOutputFile ? formData.prefixOutputFile : '',
        cach: formData.useCachedPages ? String(formData.cachedPages) : '',
      };

      const job = await runJob(
        () => databaseJobApi.submitUnload(selectedHostUid, selectedDatabase, payload),
        { onProgress: (j) => setJobStatus(j.jobStatus ?? j.status) }
      );
      if (!wasBackgrounded()) {
        resetAction();
        dispatch(closeUnloadDatabaseModal());
        dispatch(openUnloadResultModal({ result: job.result ?? {}, warnings: job.warnings ?? [] }));
      }
    } catch (err) {
      if (!wasBackgrounded()) endError(typeof err === 'string' ? err : (err.message || CM.failure));
    }
  };

  const handleClose = () => {
    dispatch(closeUnloadDatabaseModal());
    setFormData(INITIAL_FORM_DATA);
    setDynamicTables([]);
    setTablesError(null);
    resetAction();
  };

  // Waiting for the table list is not a mistake: it is not shown as one.
  const reasonNode = (reason) => (reason ? (
    <span className={`min-w-0 text-12 flex items-center gap-1 font-semibold ${reason === CM.unloadTablesLoading ? 'text-slate-500 dark:text-slate-400' : 'text-rose-600 dark:text-rose-400'}`}>
      {reason !== CM.unloadTablesLoading && <Icon name="error" size="13px" className="shrink-0" />}
      <span data-testid="unload-database-blocked-reason">{reason}</span>
    </span>
  ) : undefined);

  const scopeText = { all: CM.all, selected: CM.selectedTables, none: CM.notInclude };
  const usesTables = formData.schemaScope === 'selected' || formData.dataScope === 'selected';
  const review = (
    <WizardReviewList
      testId="unload-database-review"
      rows={[
        { key: 'database', label: CM.targetDbName, value: formData.targetDbName },
        { key: 'directory', label: CM.targetDirectory, value: formData.targetDirectory },
        { key: 'user', label: CM.userName, value: formData.dbUsername },
        { key: 'schema', label: CM.schema, value: scopeText[formData.schemaScope] },
        { key: 'data', label: CM.data, value: scopeText[formData.dataScope] },
        { key: 'tables', label: CM.selectedTables, value: usesTables ? formData.selectedTables.join(', ') : null },
        { key: 'delimited', label: CM.useDelimitedIdentifier, value: formData.useDelimitedIdentifier ? CM.yes : null },
        { key: 'referenced', label: CM.includeReferencedTables, value: formData.includeReferencedTables ? CM.yes : null },
        { key: 'prefix', label: CM.prefixOutputFiles, value: formData.usePrefixOutputFile ? formData.prefixOutputFile : null },
        { key: 'hash', label: CM.fileForHash, value: formData.useFileForHash ? formData.fileForHash : null },
        { key: 'cached-pages', label: CM.numCachedPages, value: formData.useCachedPages ? String(formData.cachedPages) : null },
        { key: 'estimate', label: CM.estimatedInstances, value: formData.useEstimateInstances ? String(formData.estimateInstances) : null },
      ]}
    />
  );

  // An unload that ends well is shown in its own result window: only a failure ends here.
  const result = isError ? (
    <ModalStatusError
      title={CM.failure}
      message={actionError}
      onRetry={handleUnloadDatabase}
      onCancel={handleClose}
      cancelText={CM.close}
    />
  ) : null;

  return (
    <OperationWizard
      onClose={handleClose}
      title={CM.unloadDatabase}
      subtitle={CM.unloadDatabaseMsg}
      icon={{ input: 'upload', error: 'upload_file' }}
      maxWidth="740px"
      testId="unload-database"
      steps={[
        {
          key: 'config',
          label: CM.grpDbInfo,
          icon: 'database',
          content: <UnloadConfigSection formData={formData} handleInputChange={handleInputChange} />,
          canNext: !stepReasons.config,
          blockedReason: reasonNode(stepReasons.config),
        },
        {
          key: 'target',
          label: CM.unloadTarget,
          icon: 'unfold_more',
          content: (
            <UnloadContentSection
              formData={formData}
              handleSchemaScopeChange={handleSchemaScopeChange}
              handleDataScopeChange={handleDataScopeChange}
              handleTableToggle={handleTableToggle}
              handleSelectAllTables={handleSelectAllTables}
              dynamicTables={dynamicTables}
              isTablesLoading={isTablesLoading}
              tablesError={tablesError}
              onRetryTables={fetchTables}
            />
          ),
          canNext: !stepReasons.target,
          blockedReason: reasonNode(stepReasons.target),
        },
        {
          key: 'options',
          label: CM.unloadOption,
          icon: 'tune',
          content: <UnloadAdvancedOptions formData={formData} handleInputChange={handleInputChange} numberIssues={numberIssues} />,
          canNext: !stepReasons.options,
          blockedReason: reasonNode(stepReasons.options),
        },
      ]}
      review={{ content: review, blockedReason: reasonNode(blockedReason) }}
      phase={wizardPhase({ isLoading, isError })}
      onRun={handleUnloadDatabase}
      runLabel={CM.ok}
      runIcon="upload"
      runDisabled={!isFormValid}
      runTestId="unload-database-run-btn"
      progress={(
        <ModalStatusLoading
          title={CM.unloadDatabase}
          subtitle={getCmsJobLoadingSubtitle(selectedDatabase, jobStatus, CM)}
          onBackground={() => { background(); handleClose(); }}
        />
      )}
      result={result}
      onBackToInput={resetAction}
    />
  );
}
