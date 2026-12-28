import React from 'react';
import { Icon } from '../../ds/foundation/Icon';

/**
 * The wizard's steps in a row: done ones checked, the current one marked with
 * its name under it. `steps`: [{ key, label, icon }]; `current`: its index.
 */
export function WizardStepTrack({ steps, current, testId }) {
  return (
    <div className="mb-6" data-testid={testId}>
      <div className="flex items-center">
        {steps.map((s, idx) => {
          const isActive = idx === current;
          const isDone = idx < current;
          const isLast = idx === steps.length - 1;
          return (
            <React.Fragment key={s.key}>
              <div
                className="flex flex-col items-center shrink-0"
                style={{ minWidth: 0 }}
                data-testid={testId ? `${testId}-${s.key}` : undefined}
                data-state={isActive ? 'current' : isDone ? 'done' : 'todo'}
              >
                <div className={`relative w-9 h-9 rounded-lg flex items-center justify-center border transition-colors ${
                  isDone
                    ? 'bg-amber-500 border-amber-500 text-slate-900'
                    : isActive
                      ? 'bg-amber-500/10 border-amber-500 text-amber-500'
                      : 'bg-transparent border-slate-200 dark:border-white/10 text-slate-400 dark:text-slate-600'
                }`}
                >
                  <Icon name={isDone ? 'check' : s.icon} size={isDone ? '13px' : '15px'} weight={isDone ? 700 : 300} />
                </div>
                <div className="h-8 flex flex-col items-center justify-center mt-1.5">
                  {isActive && (
                    <span className="text-12 font-medium text-amber-600 dark:text-amber-400 text-center leading-tight px-1">{s.label}</span>
                  )}
                </div>
              </div>
              {!isLast && (
                <div className="flex-1 mx-2 mb-7">
                  <div className="relative h-px">
                    <div className="absolute inset-0 bg-slate-100 dark:bg-white/6 rounded-full" />
                    <div className={`absolute inset-y-0 left-0 rounded-full transition-all duration-600 ease-in-out ${
                      isDone ? 'right-0 bg-gradient-to-r from-amber-500/60 to-amber-400/40' : 'right-full'
                    }`}
                    />
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
