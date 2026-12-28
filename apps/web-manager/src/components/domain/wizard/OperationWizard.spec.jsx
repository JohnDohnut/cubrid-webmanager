import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { OperationWizard } from './OperationWizard';
import { wizardPhase } from './wizardPhase';

let container;
let root;
const store = configureStore({ reducer: { user: () => ({ preferences: { uiLocale: 'en' } }) } });

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

const byTestId = (id) => container.querySelector(`[data-testid="${id}"]`);
const click = (el) => act(async () => el.click());
const stateOf = (key) => byTestId(`op-wizard-wizard-steps-${key}`).dataset.state;

const TITLE = { input: 'Do it', running: 'Doing it', success: 'Done', error: 'Failed' };
const RUN_LABEL = 'Run it';
const LABEL_A = 'First';
const LABEL_B = 'Second';

function Harness({ onRun, onBackToInput, onClose, initialPhase = 'input' }) {
  const [phase, setPhase] = useState(initialPhase);
  const [ok, setOk] = useState(false);
  return (
    <>
      <button data-testid="set-ok" onClick={() => setOk(true)} />
      <button data-testid="set-running" onClick={() => setPhase('running')} />
      <button data-testid="set-success" onClick={() => setPhase('success')} />
      <button data-testid="set-error" onClick={() => setPhase('error')} />
      <OperationWizard
        onClose={onClose}
        title={TITLE}
        icon="bolt"
        testId="op-wizard"
        steps={[
          { key: 'a', label: LABEL_A, icon: 'looks_one', content: <div data-testid="step-a" />, canNext: ok },
          { key: 'b', label: LABEL_B, icon: 'looks_two', content: <div data-testid="step-b" /> },
        ]}
        review={{ content: <div data-testid="review" /> }}
        phase={phase}
        onRun={onRun}
        runLabel={RUN_LABEL}
        progress={<div data-testid="progress" />}
        result={<div data-testid="result" />}
        onBackToInput={onBackToInput && (() => { onBackToInput(); setPhase('input'); })}
      />
    </>
  );
}

const render = (props = {}) => act(async () => root.render(<Provider store={store}><Harness {...props} /></Provider>));

it('goes through the input steps with Next and Back, each step holding Next until it is ready', async () => {
  const onRun = vi.fn();
  await render({ onRun });
  expect(byTestId('step-a')).not.toBeNull();
  expect(byTestId('op-wizard-wizard-back')).toBeNull();
  expect(byTestId('op-wizard-wizard-next').disabled).toBe(true);
  expect(stateOf('a')).toBe('current');

  await click(byTestId('set-ok'));
  await click(byTestId('op-wizard-wizard-next'));
  expect(byTestId('step-b')).not.toBeNull();
  expect(stateOf('a')).toBe('done');

  await click(byTestId('op-wizard-wizard-back'));
  expect(byTestId('step-a')).not.toBeNull();

  await click(byTestId('op-wizard-wizard-next'));
  await click(byTestId('op-wizard-wizard-next'));
  expect(byTestId('review')).not.toBeNull();
  expect(byTestId('op-wizard-wizard-next')).toBeNull();
  expect(onRun).not.toHaveBeenCalled();
  await click(byTestId('op-wizard-wizard-run'));
  expect(onRun).toHaveBeenCalledTimes(1);
});

it('shows the progress and then the result by the phase, with no way back once it runs', async () => {
  await render({ onRun: vi.fn() });
  await click(byTestId('set-running'));
  expect(byTestId('progress')).not.toBeNull();
  expect(stateOf('progress')).toBe('current');
  expect(container.textContent).toContain('Doing it');
  expect(byTestId('op-wizard-wizard-back')).toBeNull();
  expect(byTestId('op-wizard-cancel-btn')).toBeNull();

  await click(byTestId('set-success'));
  expect(byTestId('result')).not.toBeNull();
  expect(stateOf('result')).toBe('current');
  expect(container.textContent).toContain('Done');
  expect(byTestId('op-wizard-wizard-back-to-input')).toBeNull();
});

it('offers the first input step again after a failure when the caller allows it', async () => {
  const onBackToInput = vi.fn();
  await render({ onRun: vi.fn(), onBackToInput });
  await click(byTestId('set-ok'));
  await click(byTestId('op-wizard-wizard-next'));
  await click(byTestId('op-wizard-wizard-next'));
  await click(byTestId('set-error'));
  expect(container.textContent).toContain('Failed');

  await click(byTestId('op-wizard-wizard-back-to-input'));
  expect(onBackToInput).toHaveBeenCalledTimes(1);
  expect(byTestId('step-a')).not.toBeNull();
});

it('has no back-to-input button on a failure when the caller does not allow it', async () => {
  await render({ onRun: vi.fn() });
  await click(byTestId('set-error'));
  expect(byTestId('result')).not.toBeNull();
  expect(byTestId('op-wizard-wizard-back-to-input')).toBeNull();
});

it('cancels from the input steps', async () => {
  const onClose = vi.fn();
  await render({ onRun: vi.fn(), onClose });
  await click(byTestId('op-wizard-cancel-btn'));
  expect(onClose).toHaveBeenCalled();
});

it('reads the phase from an action state', () => {
  expect(wizardPhase({})).toBe('input');
  expect(wizardPhase({ isLoading: true })).toBe('running');
  expect(wizardPhase({ isSuccess: true })).toBe('success');
  expect(wizardPhase({ isError: true })).toBe('error');
});

it('shows the current step blocked reason at the footer, and hides the X in the phases the caller says', async () => {
  const BLOCKED = 'Fill in the name';
  await act(async () => root.render(
    <Provider store={store}>
      <OperationWizard
        onClose={() => {}}
        title={TITLE}
        testId="op-wizard"
        steps={[{ key: 'a', label: LABEL_A, icon: 'looks_one', content: <div />, canNext: false, blockedReason: <span data-testid="why">{BLOCKED}</span> }]}
        review={{ content: <div /> }}
        phase="running"
        closable={{ running: false }}
        runLabel={RUN_LABEL}
        progress={<div data-testid="progress" />}
      />
    </Provider>
  ));
  expect(byTestId('op-wizard-modal-close')).toBeNull();
  await act(async () => root.render(
    <Provider store={store}>
      <OperationWizard
        onClose={() => {}}
        title={TITLE}
        testId="op-wizard"
        steps={[{ key: 'a', label: LABEL_A, icon: 'looks_one', content: <div />, canNext: false, blockedReason: <span data-testid="why">{BLOCKED}</span> }]}
        review={{ content: <div /> }}
        closable={{ running: false }}
        runLabel={RUN_LABEL}
      />
    </Provider>
  ));
  expect(byTestId('op-wizard-modal-close')).not.toBeNull();
  expect(byTestId('why').textContent).toBe(BLOCKED);
});
