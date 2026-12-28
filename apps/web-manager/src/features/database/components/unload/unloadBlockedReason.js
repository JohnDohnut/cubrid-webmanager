import { inputIssueText } from '../../inputIssueText';

/**
 * Why each input step of the unload cannot be left yet (null when it can):
 * `config` (the target directory), `target` (what to unload: with no table
 * chosen, it says the table list is still being read (`tablesLoading`), could
 * not be read (`tablesFailed`) or has no table to choose (`noTables`) before
 * asking for one) and `options` (the numbers).
 */
export function unloadStepBlockedReasons(formData, numberIssues, CM, { tablesLoading = false, tablesFailed = false, noTables = false } = {}) {
  const target = () => {
    if (formData.schemaScope === 'none' && formData.dataScope === 'none') return CM.unloadNeedsScope;
    const hasSelectedScope = formData.schemaScope === 'selected' || formData.dataScope === 'selected';
    if (hasSelectedScope && formData.selectedTables.length === 0) {
      if (tablesLoading) return CM.unloadTablesLoading;
      if (tablesFailed) return CM.tableListLoadFailed;
      if (noTables) return CM.unloadNoTables;
      return CM.unloadNeedsTables;
    }
    return null;
  };
  const options = () => {
    if (numberIssues?.cachedPages) return `${CM.numCachedPages}: ${inputIssueText(numberIssues.cachedPages, CM)}`;
    if (numberIssues?.estimateInstances) return `${CM.estimatedInstances}: ${inputIssueText(numberIssues.estimateInstances, CM)}`;
    return null;
  };
  return {
    config: formData.targetDirectory ? null : CM.unloadNeedsTargetDirectory,
    target: target(),
    options: options(),
  };
}

/**
 * The first reason the unload cannot run yet, in the order the run button
 * checks them (what to unload, the target directory, the numbers); null when
 * it can run.
 */
export function unloadBlockedReason(formData, numberIssues, CM, tables) {
  const reasons = unloadStepBlockedReasons(formData, numberIssues, CM, tables);
  return reasons.target ?? reasons.config ?? reasons.options;
}
