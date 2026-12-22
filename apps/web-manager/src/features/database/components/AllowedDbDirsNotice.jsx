import React, { useEffect, useSyncExternalStore } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useCM } from '../../../constants/useCM';
import { Icon } from '../../../components/ds/foundation/Icon';
import { fetchAllowedDbDirs } from '../../host/fetchAllowedDbDirs';
import {
  hostChecksAllowedDbDirs,
  hideAllowedDbDirsNotice,
  isAllowedDbDirsNoticeHidden,
  subscribeAllowedDbDirsNotice,
} from '../allowedDbDirs';

/**
 * One line in a DB action modal that takes a path (create, add volume,
 * rename, copy, backup, restore, unload, load, backup plan): CMS 11.5.0 and later
 * refuses paths outside allowed_db_dirs of its cm.conf. Shows the list as
 * written in cm.conf. Not shown for an older CMS, when cm.conf cannot be
 * read, or after "Don't show again".
 */
export default function AllowedDbDirsNotice({ hostUid, className = '' }) {
  const CM = useCM();
  const dispatch = useDispatch();
  const cubridVer = useSelector((state) => state.host?.hostEnvs?.[hostUid]?.CUBRIDVER);
  const dirs = useSelector((state) => state.host?.allowedDbDirs?.[hostUid]);
  const hidden = useSyncExternalStore(subscribeAllowedDbDirsNotice, isAllowedDbDirsNoticeHidden);
  const applies = Boolean(hostUid) && hostChecksAllowedDbDirs(cubridVer);

  useEffect(() => {
    if (applies && !hidden && dirs === undefined) dispatch(fetchAllowedDbDirs(hostUid));
  }, [applies, hidden, dirs, hostUid, dispatch]);

  if (!applies || hidden || !Array.isArray(dirs)) return null;

  return (
    <div
      role="note"
      data-testid="allowed-db-dirs-notice"
      className={`flex items-start gap-2 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/5 text-12 text-slate-600 dark:text-slate-300 ${className}`}
    >
      <Icon name="folder" size="14px" weight={300} className="text-amber-500 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0 break-words">
        {CM.allowedDbDirsNotice}{' '}
        {dirs.map((dir, i) => (
          <React.Fragment key={`${i}:${dir}`}>
            {i > 0 && '; '}
            <code className="font-mono text-slate-800 dark:text-slate-100">{dir}</code>
          </React.Fragment>
        ))}
      </div>
      <button
        type="button"
        data-testid="allowed-db-dirs-notice-hide"
        onClick={hideAllowedDbDirsNotice}
        className="shrink-0 text-12 text-slate-500 dark:text-slate-400 underline underline-offset-2 hover:text-amber-600 dark:hover:text-amber-400"
      >
        {CM.dontShowAgain}
      </button>
    </div>
  );
}
