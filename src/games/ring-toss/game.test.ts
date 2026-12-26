import { describe, expect, it } from 'vitest';
import { createFlags, isOpen } from '../../carnival';
import { FLIGHT_SECONDS, RINGS, caughtBottle, createState, ringToss, step, toss } from './game';

const clientServing = (value: boolean | undefined) =>
  createFlags({
    boolVariation: (_key, fallback) => value ?? fallback,
    stringVariation: (_key, fallback) => fallback,
    on: () => {},
  });

describe('ring toss', () => {
  it('starts with every ring and no score', () => {
    const state = createState();
    expect(state.ringsLeft).toBe(RINGS);
    expect(state.score).toBe(0);
    expect(state.phase).toBe('playing');
  });

  it('throws one ring at a time', () => {
    const state = createState();
    expect(toss(state, 0, 0)).toBe(true);
    expect(toss(state, 0, 0)).toBe(false);
    expect(state.ringsLeft).toBe(RINGS - 1);
  });

  it('scores a ring that lands on a neck, more for the back row', () => {
    const scoreFor = (index: number) => {
      const state = createState();
      const bottle = state.bottles[index];
      bottle.swayPerSecond = 0;
      toss(state, bottle.homeX, bottle.y);
      step(state, FLIGHT_SECONDS);
      return state.score;
    };
    const lastIndex = createState().bottles.length - 1;
    expect(scoreFor(0)).toBe(30);
    expect(scoreFor(lastIndex)).toBe(10);
  });

  it('scores nothing for a miss', () => {
    const state = createState();
    toss(state, 0, 0);
    step(state, FLIGHT_SECONDS);
    expect(state.score).toBe(0);
    expect(state.ring).toBeUndefined();
  });

  it('cannot ring the same bottle twice', () => {
    const [bottle] = createState().bottles;
    expect(caughtBottle([bottle], bottle.x, bottle.y)).toBe(bottle);
    expect(caughtBottle([{ ...bottle, ringed: true }], bottle.x, bottle.y)).toBeUndefined();
  });

  it('ends once the last ring has landed', () => {
    const state = createState();
    state.ringsLeft = 1;
    toss(state, 0, 0);
    step(state, FLIGHT_SECONDS / 2);
    expect(state.phase).toBe('playing');
    step(state, FLIGHT_SECONDS / 2);
    expect(state.phase).toBe('over');
  });
});

describe('ring toss release', () => {
  it('opens when its flag is on', () => {
    expect(isOpen(ringToss, clientServing(true))).toBe(true);
  });

  it('stays closed when its flag is off', () => {
    expect(isOpen(ringToss, clientServing(false))).toBe(false);
  });

  it('stays closed when LaunchDarkly has no answer', () => {
    expect(isOpen(ringToss, clientServing(undefined))).toBe(false);
    expect(isOpen(ringToss, createFlags())).toBe(false);
  });
});
