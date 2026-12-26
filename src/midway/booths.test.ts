import { describe, expect, it } from 'vitest';
import { createFlags, type CarnivalGame, type FlagClient } from '../carnival';
import { boothInfo, gameForLink } from './booths';

const always: CarnivalGame = {
  id: 'water-cannon',
  name: 'Water Cannon',
  description: 'Hit the targets.',
  start: () => () => {},
};
const flagged: CarnivalGame = {
  id: 'ring-toss',
  name: 'Ring Toss',
  description: 'Land the rings.',
  flag: 'release-ring-toss',
  start: () => () => {},
};
const games = [flagged, always];

function flagsServing(on: boolean) {
  const client: FlagClient = {
    boolVariation: (key, defaultValue) => (key === flagged.flag ? on : defaultValue),
    stringVariation: (_key, defaultValue) => defaultValue,
    on: () => {},
  };
  return createFlags(client);
}

describe('boothInfo', () => {
  it('names the game and its flag while the flag keeps it closed', () => {
    expect(boothInfo(flagged, flagsServing(false))).toEqual({
      status: 'flagged',
      title: 'Ring Toss',
      description: 'Land the rings.',
      flag: 'release-ring-toss',
    });
  });

  it('shows a flagged game as closed when LaunchDarkly has no answer', () => {
    expect(boothInfo(flagged, createFlags()).status).toBe('flagged');
  });

  it('tells an empty booth apart from one closed by its flag', () => {
    const empty = boothInfo(undefined, createFlags());
    expect(empty.status).toBe('empty');
    expect(empty.title).toBe('Coming soon');
    expect(empty.flag).toBeUndefined();
  });

  it('opens a flagged game once its flag is on, and stops showing the flag', () => {
    const info = boothInfo(flagged, flagsServing(true));
    expect(info.status).toBe('open');
    expect(info.flag).toBeUndefined();
  });

  it('shows a game with no flag as open', () => {
    expect(boothInfo(always, createFlags()).status).toBe('open');
  });
});

describe('gameForLink', () => {
  it("doesn't open a direct link to a game closed by its flag", () => {
    expect(gameForLink('#/play/ring-toss', games, flagsServing(false))).toBeUndefined();
    expect(gameForLink('#/play/ring-toss', games, createFlags())).toBeUndefined();
  });

  it('opens a direct link once the flag is on', () => {
    expect(gameForLink('#/play/ring-toss', games, flagsServing(true))).toBe(flagged);
  });

  it('opens a direct link to a game with no flag', () => {
    expect(gameForLink('#/play/water-cannon', games, createFlags())).toBe(always);
  });

  it('opens nothing for the midway or a game that is not there', () => {
    expect(gameForLink('', games, createFlags())).toBeUndefined();
    expect(gameForLink('#/play/whack-a-mole', games, createFlags())).toBeUndefined();
  });
});
