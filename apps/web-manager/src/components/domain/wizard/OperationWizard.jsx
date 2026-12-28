import React, { useState } from 'react';
import { Modal } from '../../ds/layout/Modal';
import { Button } from '../../ds/foundation/Button';
import { useCM } from '../../../constants/useCM';
import { WizardStepTrack } from './WizardStepTrack';

/**
 * A server job in steps, in one window: the input steps (Previous / Next, each
 * step's own check before Next), a review of what will run (Run), then the
 * job's progress and its result. The job's phase picks the last two:
 * 'running' shows `progress`, 'success' and 'error' show `result`; 'input'
 * shows the steps. Only the input steps are gone back to: a failed job offers
 * them again (`onBackToInput`, the values kept), a finished one closes.
 *
 * `steps`: [{ key, label, icon, content, canNext = true }]; `review`: { label,
 * icon, content } (the step that runs). `title` and `icon`: one value, or one
 * per phase ({ input, running, success, error }); `iconVariant` (one value or
 * per phase) overrides the phase's own, e.g. 'warning' for a success with
 * warnings, 'danger' for a delete. `runVariant`: the run button's variant.
 * `closable` (one value or per phase) false hides the window's X (e.g. while
 * a login runs). A step's (or the review's) `blockedReason` shows at the
 * footer's left while it is the current step.
 *
 * The step is the wizard's own unless the caller holds it: `index` (0 = the
 * first input step, steps.length = the review) with `onIndexChange(next)`.
 *
 * The window, its title, its buttons and its step track are the same for every
 * job; the steps' content, the progress and the result are the caller's.
 */
export function OperationWizard({
  isOpen = true,
  onClose,
  title,
  subtitle,
  icon,
  iconVariant,
  maxWidth = '640px',
  testId,
  steps,
  review,
  phase = 'input',
  onRun,
  runLabel,
  runIcon = 'play_arrow',
  runDisabled = false,
  runVariant = 'primary',
  closable = true,
  progress,
  result,
  onBackToInput,
  cancelTestId,
  backTestId,
  nextTestId,
  runTestId,
  index: heldIndex,
  onIndexChange,
}) {
  const CM = useCM();
  const [ownIndex, setOwnIndex] = useState(0);
  const held = heldIndex !== undefined;
  const index = held ? heldIndex : ownIndex;
  const setIndex = (to) => {
    const value = typeof to === 'function' ? to(index) : to;
    if (held) onIndexChange?.(value);
    else setOwnIndex(value);
  };
  const last = steps.length;
  const atReview = index >= last;
  const current = atReview ? null : steps[index];
  const canNext = current ? current.canNext !== false : false;

  const perPhase = (v) => (v && typeof v === 'object' ? v[phase] ?? v.input : v);
  const variantOf = iconVariant && typeof iconVariant === 'object' ? iconVariant[phase] : iconVariant;
  const closableNow = closable && typeof closable === 'object' ? closable[phase] ?? true : closable;
  const blockedReason = (atReview ? review : current)?.blockedReason;
  const trackIndex = phase === 'running' ? last + 1 : phase === 'success' || phase === 'error' ? last + 2 : Math.min(index, last);
  const track = [
    ...steps.map((s) => ({ key: s.key, label: s.label, icon: s.icon })),
    { key: 'review', label: review.label ?? CM.wizardReview, icon: review.icon ?? 'fact_check' },
    { key: 'progress', label: CM.wizardProgress, icon: 'progress_activity' },
    { key: 'result', label: CM.result, icon: phase === 'error' ? 'report_problem' : 'flag' },
  ];

  const next = () => { if (canNext) setIndex((i) => Math.min(i + 1, last)); };
  const back = () => setIndex((i) => Math.max(i - 1, 0));
  const backToInput = () => {
    onBackToInput?.();
    setIndex(0);
  };

  let footer = null;
  if (phase === 'input') {
    footer = (
      <div className="flex w-full items-center justify-end gap-2">
        {blockedReason && <div className="mr-auto min-w-0 text-13 text-rose-600 dark:text-rose-400">{blockedReason}</div>}
        <Button data-testid={cancelTestId ?? (testId ? `${testId}-cancel-btn` : undefined)} variant="ghost" onClick={onClose}>{CM.cancel}</Button>
        {index > 0 && (
          <Button data-testid={backTestId ?? (testId ? `${testId}-wizard-back` : undefined)} variant="outline" onClick={back}>{CM.back}</Button>
        )}
        {atReview ? (
          <Button
            data-testid={runTestId ?? (testId ? `${testId}-wizard-run` : undefined)}
            variant={runVariant}
            onClick={onRun}
            disabled={runDisabled}
            icon={runIcon}
            className="min-w-[140px]"
          >
            {runLabel}
          </Button>
        ) : (
          <Button
            data-testid={nextTestId ?? (testId ? `${testId}-wizard-next` : undefined)}
            variant="primary"
            onClick={next}
            disabled={!canNext}
            icon="chevron_right"
            iconPosition="right"
            className="min-w-[140px]"
          >
            {CM.next}
          </Button>
        )}
      </div>
    );
  } else if (phase === 'error' && onBackToInput) {
    footer = (
      <div className="flex w-full items-center justify-end">
        <Button data-testid={testId ? `${testId}-wizard-back-to-input` : undefined} variant="outline" onClick={backToInput} icon="edit">{CM.wizardBackToInput}</Button>
      </div>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={perPhase(title)}
      subtitle={phase === 'input' ? subtitle : undefined}
      icon={perPhase(icon)}
      showCloseButton={closableNow}
      iconVariant={variantOf ?? (phase === 'success' ? 'success' : phase === 'error' ? 'danger' : 'primary')}
      maxWidth={maxWidth}
      testId={testId}
      onSubmit={phase === 'input' ? (atReview ? onRun : next) : undefined}
      submitDisabled={atReview ? runDisabled : !canNext}
      footer={footer}
    >
      <div className="flex flex-col">
        <WizardStepTrack steps={track} current={trackIndex} testId={testId ? `${testId}-wizard-steps` : undefined} />
        {phase === 'input' && (atReview ? review.content : current.content)}
        {phase === 'running' && progress}
        {(phase === 'success' || phase === 'error') && result}
      </div>
    </Modal>
  );
}
