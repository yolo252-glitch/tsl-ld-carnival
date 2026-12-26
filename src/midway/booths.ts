import { isOpen, type CarnivalGame, type Flags } from '../carnival';

/**
 * - `open`: a game people can play.
 * - `flagged`: a game that is built, but closed by its LaunchDarkly flag.
 * - `empty`: no game yet.
 */
export type BoothStatus = 'open' | 'flagged' | 'empty';

/** What a booth tells the visitor standing at it. */
export interface BoothInfo {
  status: BoothStatus;
  title: string;
  description: string;
  /** The flag keeping the booth closed. Only set when the status is `flagged`. */
  flag?: string;
}

/** Describes a booth for the midway. Pass no game for an empty booth. */
export function boothInfo(game: CarnivalGame | undefined, flags: Flags): BoothInfo {
  if (!game) {
    return {
      status: 'empty',
      title: 'Coming soon',
      description: 'This booth is waiting for a game. Build one and it opens here.',
    };
  }
  const { name: title, description, flag } = game;
  if (isOpen(game, flags)) return { status: 'open', title, description };
  return { status: 'flagged', title, description, flag };
}

/** The game a link such as `#/play/ring-toss` opens, or undefined if it's closed or unknown. */
export function gameForLink(
  hash: string,
  games: readonly CarnivalGame[],
  flags: Flags,
): CarnivalGame | undefined {
  const id = hash.match(/^#\/play\/([\w-]+)$/)?.[1];
  const game = games.find((g) => g.id === id);
  return game && isOpen(game, flags) ? game : undefined;
}
