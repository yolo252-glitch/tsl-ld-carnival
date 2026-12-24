import { basicLogger, createClient } from '@launchdarkly/js-client-sdk';
import { createFlags, type Flags } from './carnival';

/**
 * Connects to LaunchDarkly with a client-side ID, which is public by design:
 * it ships in the page. Never pass an SDK key or an API access token here.
 */
export function connectFlags(clientSideId: string | undefined): Flags {
  if (!clientSideId) return createFlags();

  // Anonymous: the SDK makes up a key for each browser, so no personal data is sent.
  const client = createClient(
    clientSideId,
    { kind: 'user', anonymous: true },
    { fetchGoals: false, logger: basicLogger({ level: 'warn' }) },
  );
  const flags = createFlags(client);
  void client.start();
  return flags;
}
