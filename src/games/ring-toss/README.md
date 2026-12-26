# Ring Toss

Land rings on the swaying bottles before you run out.

## How to play

- Click where you want a ring to land. It takes 0.6 seconds to get there, so aim
  where the bottle will be.
- You have 10 rings and throw one at a time. A bottle holds one ring.
- The round ends when the last ring has landed. Click again to play another.

## Scoring

| Row    | Points |
| ------ | ------ |
| Back   | 30     |
| Middle | 20     |
| Front  | 10     |

Your final score is saved to the carnival's score board when the round ends.

## Release

The booth opens when the LaunchDarkly flag `release-ring-toss` is on. While it's
off, or LaunchDarkly can't be reached, the booth stays closed. A targeting rule on
the flag can open it for beta testers only: see
[Open new games with LaunchDarkly](../../../README.md#open-new-games-with-launchdarkly).

## Files

- `game.ts`: the game logic (`createState`, `toss`, `step`, `caughtBottle`) and the
  `ringToss` entry, the default export the midway finds.
- `game.test.ts`: tests for the game logic and the release flag.
