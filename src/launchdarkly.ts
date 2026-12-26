import {
  basicLogger,
  createClient,
  type LDContext,
  type LDIdentifyResult,
} from '@launchdarkly/js-client-sdk';
import { createFlags, type FlagClient, type Flags } from './carnival';

/** The value of the `group` attribute that a LaunchDarkly targeting rule can match. */
export const BETA_GROUP = 'beta-testers';

/** The part of the LaunchDarkly client that `connectFlags` uses. */
export interface VisitorClient extends FlagClient {
  start(): Promise<unknown>;
  identify(context: LDContext): Promise<LDIdentifyResult>;
}

export interface FlagConnection {
  flags: Flags;
  /**
   * Tells LaunchDarkly whether this visitor is pretending to be a beta tester.
   * Resolves to false if LaunchDarkly didn't answer. Undefined when LaunchDarkly
   * isn't set up.
   */
  setBetaTester?: (on: boolean) => Promise<boolean>;
}

/**
 * Everything the carnival tells LaunchDarkly about a visitor. It's anonymous: the
 * SDK makes up a random key for each browser, so no personal data is sent.
 */
export function visitorContext(betaTester: boolean): LDContext {
  const visitor = { kind: 'user', anonymous: true } as const;
  return betaTester ? { ...visitor, group: BETA_GROUP } : visitor;
}

function createVisitorClient(clientSideId: string): VisitorClient {
  return createClient(clientSideId, visitorContext(false), {
    fetchGoals: false,
    logger: basicLogger({ level: 'warn' }),
    // Don't remember flag values between visits. Otherwise a beta tester's open
    // booth could show for an ordinary visitor after a reload.
    maxCachedContexts: 0,
  });
}

/**
 * Connects to LaunchDarkly with a client-side ID, which is public by design:
 * it ships in the page. Never pass an SDK key or an API access token here.
 */
export function connectFlags(
  clientSideId: string | undefined,
  create: (clientSideId: string) => VisitorClient = createVisitorClient,
): FlagConnection {
  if (!clientSideId) return { flags: createFlags() };

  const client = create(clientSideId);
  const flags = createFlags(client);
  void client.start();
  return {
    flags,
    setBetaTester: async (on) => {
      const { status } = await client.identify(visitorContext(on));
      return status === 'completed';
    },
  };
}
