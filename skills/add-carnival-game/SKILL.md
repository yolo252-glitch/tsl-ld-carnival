---
name: add-carnival-game
description: Add a new game to the Tessl Carnival midway, following the water cannon pattern and the house rules. Use when asked to build, add or create a carnival game or booth, such as ring toss, whack-a-mole or hook a duck.
---

# Add a carnival game

Every game is a booth in its own folder, built the same way as the water cannon.
Read `src/games/water-cannon/game.ts` first: it is the pattern to copy.

## Steps

1. **Pick the id.** Kebab-case, short and plain, such as `ring-toss`. The folder,
   the `id` and the URL (`#/play/ring-toss`) all use it.
2. **Create the folder** `src/games/<game-id>/` with three files:
   - `game.ts`
   - `game.test.ts`
   - `README.md`
3. **Write the logic as plain functions** in `game.ts`: a `createState()` and
   functions like `step(state, dt)` and the player's actions. Export them, and
   keep them free of the canvas and the DOM so Vitest can run them.
4. **Export the game** from `game.ts`, as a named export and as the default
   export. The default export is how the midway finds it:

   ```ts
   export const ringToss: CarnivalGame = {
     id: 'ring-toss',
     name: 'Ring Toss',
     description: 'One sentence for the midway.',
     flag: 'release-ring-toss',
     start(canvas) {
       // size the canvas from theme.canvas, add listeners, start the loop
       return () => {
         // cancel the animation frame and remove the listeners
       };
     },
   };

   export default ringToss;
   ```

5. **Set the flag** to `flag: 'release-<game-id>'`. Every new game needs one, even
   though the water cannon has none. The booth stays closed until a person turns
   that flag on in LaunchDarkly. Never turn a flag on yourself, in code, in a pull
   request or in LaunchDarkly. In the pull request, name the flag and say that a
   person needs to turn it on.
6. **Report the score once per round** with `recordScore(ringToss.id, score)`
   from `src/carnival`, when the round ends. Never use local storage directly.
7. **Draw with the theme.** Every colour is `theme.colors.*` and every font is
   `canvasFont(...)`. If the game needs a colour the theme lacks, use the closest
   theme colour and say so in the pull request. Adding a colour to
   `src/carnival/theme.ts` is its own change, never part of a game's.
8. **Don't touch `src/games/index.ts`.** It finds every folder whose `game.ts`
   has a default export, so the new game registers itself.
9. **Test the logic** in `game.test.ts`: the starting state, scoring, how a round
   ends, and any edge the README promises. Test the flag too: the game is open when
   it's on, and closed when it's off or LaunchDarkly has no answer.
10. **Write the README:** how to play, how scoring works, the flag that opens the
    booth and the files in the folder.
11. **Run `npm run format`, then `npm run check`,** and fix anything it
    reports. If you can open a browser, also run `npm run dev`, walk to the new
    booth and check it says "Closed by flag" with the right key. Play a round only
    if a person has already turned the flag on.

## Done when

- While `release-<game-id>` is off, the booth shows the game's name, "Closed by
  flag" and the flag key, and `#/play/<game-id>` goes back to the midway.
- When a person turns the flag on, the booth opens, the game is playable at
  `#/play/<game-id>` and its best score shows on the midway after a round.
- `npm run check` passes, including the registry test that every game folder
  is registered.
