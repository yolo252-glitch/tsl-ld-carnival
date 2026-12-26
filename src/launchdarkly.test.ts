import { describe, expect, it } from 'vitest';
import { isOpen } from './carnival';
import { ringToss } from './games/ring-toss/game';
import { waterCannon } from './games/water-cannon/game';
import { BETA_GROUP, connectFlags, visitorContext, type VisitorClient } from './launchdarkly';

/**
 * Stands in for LaunchDarkly, with `release-ring-toss` on and one targeting rule:
 * `group` is `beta-testers`. Everyone else gets false.
 */
function fakeLaunchDarkly(status: 'completed' | 'timeout' = 'completed') {
  const contexts: unknown[] = [];
  const listeners: (() => void)[] = [];
  let group: unknown;
  const client: VisitorClient = {
    start: () => Promise.resolve(),
    identify: async (context) => {
      contexts.push(context);
      if (status === 'timeout') return { status, timeout: 5 };
      group = (context as { group?: unknown }).group;
      for (const listener of listeners) listener();
      return { status };
    },
    boolVariation: (key, fallback) =>
      key === 'release-ring-toss' ? group === BETA_GROUP : fallback,
    stringVariation: (_key, fallback) => fallback,
    on: (_event, listener) => void listeners.push(listener),
  };
  return { client, contexts };
}

describe('visitorContext', () => {
  it('sends the group and nothing personal for a beta tester', () => {
    expect(visitorContext(true)).toEqual({ kind: 'user', anonymous: true, group: 'beta-testers' });
  });

  it('sends no group for everyone else', () => {
    expect(visitorContext(false)).toEqual({ kind: 'user', anonymous: true });
  });
});

describe('the beta tester switch', () => {
  it('opens Ring Toss for beta testers only, and closes it again', async () => {
    const { client, contexts } = fakeLaunchDarkly();
    const { flags, setBetaTester } = connectFlags('client-side-id', () => client);
    const seen: boolean[] = [];
    flags.onChange(() => seen.push(isOpen(ringToss, flags)));
    expect(isOpen(ringToss, flags)).toBe(false);

    expect(await setBetaTester!(true)).toBe(true);
    expect(await setBetaTester!(false)).toBe(true);
    expect(seen).toEqual([true, false]);
    expect(contexts).toEqual([visitorContext(true), visitorContext(false)]);
  });

  it('says so, and opens nothing, when LaunchDarkly does not answer', async () => {
    const { client } = fakeLaunchDarkly('timeout');
    const { flags, setBetaTester } = connectFlags('client-side-id', () => client);
    expect(await setBetaTester!(true)).toBe(false);
    expect(isOpen(ringToss, flags)).toBe(false);
  });

  it('has nothing to switch when LaunchDarkly is not set up', () => {
    const { flags, setBetaTester } = connectFlags(undefined);
    expect(setBetaTester).toBeUndefined();
    expect(isOpen(ringToss, flags)).toBe(false);
    expect(isOpen(waterCannon, flags)).toBe(true);
  });
});
