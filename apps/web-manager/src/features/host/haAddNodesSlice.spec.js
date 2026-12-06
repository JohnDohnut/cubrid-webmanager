import { expect, it } from 'vitest';
import reducer, { closeHaAddNodes, haRunChanged, openHaAddNodes } from './haAddNodesSlice';

const start = reducer(undefined, { type: '@@init' });

it('opens a new wizard per opening, and closes it', () => {
  const a = reducer(start, openHaAddNodes('h1'));
  expect(a.session).toEqual({ hostUid: 'h1', seq: 1 });
  const b = reducer(reducer(a, closeHaAddNodes()), openHaAddNodes('h1'));
  expect(b.session).toEqual({ hostUid: 'h1', seq: 2 });
});

it('keeps the window of a run open, and opens it again rather than another host', () => {
  let s = reducer(start, openHaAddNodes('h1'));
  s = reducer(s, haRunChanged({ hostUid: 'h1', uuid: 'r1' }));
  expect(s.running).toEqual({ hostUid: 'h1', uuid: 'r1' });
  s = reducer(s, closeHaAddNodes());
  expect(s.session).toEqual({ hostUid: 'h1', seq: 1 });
  s = reducer(s, openHaAddNodes('h2'));
  expect(s.session).toEqual({ hostUid: 'h1', seq: 1 });
  s = reducer(s, haRunChanged(null));
  expect(s.running).toBeNull();
  s = reducer(s, closeHaAddNodes());
  expect(s.session).toBeNull();
});
