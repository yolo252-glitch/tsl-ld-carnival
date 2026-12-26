import { describe, expect, it } from 'vitest';
import { createFlags, isOpen, openGames, type FlagClient } from './flags';
import type { CarnivalGame } from './registry';

const game = (id: string, flag?: string): CarnivalGame => ({
  id,
  name: id,
  description: `The ${id} game`,
  flag,
  start: () => () => {},
});

function fakeClient(values: Record<string, boolean>) {
  const listeners: (() => void)[] = [];
  const client: FlagClient = {
    boolVariation: (key, defaultValue) => values[key] ?? defaultValue,
    on: (_event, listener) => void listeners.push(listener),
  };
  const set = (key: string, value: boolean) => {
    values[key] = value;
    for (const listener of listeners) listener();
  };
  return { client, set };
}

describe('flags', () => {
  const always = game('water-cannon');
  const flagged = game('ring-toss', 'release-ring-toss');

  it('always opens a game that has no flag', () => {
    expect(isOpen(always, createFlags())).toBe(true);
  });

  it('opens a flagged game while its flag is on', () => {
    const { client } = fakeClient({ 'release-ring-toss': true });
    expect(openGames([always, flagged], createFlags(client))).toEqual([always, flagged]);
  });

  it('keeps a flagged game closed while its flag is off', () => {
    const { client } = fakeClient({ 'release-ring-toss': false });
    expect(openGames([always, flagged], createFlags(client))).toEqual([always]);
  });

  it('keeps a flagged game closed when the flag is unknown', () => {
    expect(isOpen(flagged, createFlags(fakeClient({}).client))).toBe(false);
  });

  it('keeps a flagged game closed when there is no LaunchDarkly client', () => {
    expect(isOpen(flagged, createFlags())).toBe(false);
  });

  it('tells listeners when a flag changes, so a booth can close again', () => {
    const { client, set } = fakeClient({ 'release-ring-toss': true });
    const flags = createFlags(client);
    const seen: boolean[] = [];
    flags.onChange(() => seen.push(isOpen(flagged, flags)));
    set('release-ring-toss', false);
    expect(seen).toEqual([false]);
  });
});
