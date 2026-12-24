import type { CarnivalGame } from './registry';

/** The part of the LaunchDarkly client the carnival uses. */
export interface FlagClient {
  boolVariation(key: string, defaultValue: boolean): boolean;
  on(event: 'change', listener: () => void): void;
}

export interface Flags {
  isOn(key: string): boolean;
  /** Calls the listener when any flag value arrives or changes. */
  onChange(listener: () => void): void;
}

/**
 * Reads flags through the client it is given. Without a client, every flag is
 * off, so a fork with no LaunchDarkly set up still runs.
 */
export function createFlags(client?: FlagClient): Flags {
  return {
    // The default is always false: if LaunchDarkly can't answer, new work stays closed.
    isOn: (key) => client?.boolVariation(key, false) ?? false,
    onChange: (listener) => client?.on('change', listener),
  };
}

export function isOpen(game: CarnivalGame, flags: Flags): boolean {
  return game.flag === undefined || flags.isOn(game.flag);
}

export function openGames(games: readonly CarnivalGame[], flags: Flags): CarnivalGame[] {
  return games.filter((game) => isOpen(game, flags));
}
