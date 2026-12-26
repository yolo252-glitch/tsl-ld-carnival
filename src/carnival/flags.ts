import type { CarnivalGame } from './registry';

/** The part of the LaunchDarkly client the carnival uses. */
export interface FlagClient {
  boolVariation(key: string, defaultValue: boolean): boolean;
  stringVariation(key: string, defaultValue: string): string;
  on(event: 'change', listener: () => void): void;
}

export interface Flags {
  isOn(key: string): boolean;
  /**
   * Reads a flag that has a set list of values. Gives the fallback if the flag
   * is missing, unreachable or has a value that isn't on the list.
   */
  choice<T extends string>(key: string, allowed: readonly T[], fallback: T): T;
  /** Calls the listener when any flag value arrives or changes. */
  onChange(listener: () => void): void;
}

/**
 * Reads flags through the client it is given. Without a client, every on/off flag
 * is off and every other flag has its fallback value, so a fork with no
 * LaunchDarkly set up still runs.
 */
export function createFlags(client?: FlagClient): Flags {
  return {
    // The default is always false: if LaunchDarkly can't answer, new work stays closed.
    isOn: (key) => client?.boolVariation(key, false) ?? false,
    choice: (key, allowed, fallback) => {
      const value = client?.stringVariation(key, fallback);
      return allowed.find((option) => option === value) ?? fallback;
    },
    onChange: (listener) => client?.on('change', listener),
  };
}

export function isOpen(game: CarnivalGame, flags: Flags): boolean {
  return game.flag === undefined || flags.isOn(game.flag);
}

export function openGames(games: readonly CarnivalGame[], flags: Flags): CarnivalGame[] {
  return games.filter((game) => isOpen(game, flags));
}
