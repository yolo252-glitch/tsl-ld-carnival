# Water Cannon

Soak the targets on the three rails before your tank runs dry.

## How to play

- Move the mouse to aim the cannon, and click to fire a shot of water.
- You have 15 shots. The game ends when the tank is empty and the last shot has landed.
- Click again on the game over screen to play another round.

## Scoring

Each target scores 10 points for every 60 px/s of speed, rounded up, so faster
rounds score more:

| Rail   | Easy               | Normal              | Hard                |
| ------ | ------------------ | ------------------- | ------------------- |
| Top    | 90 px/s, 20 points | 180 px/s, 30 points | 270 px/s, 50 points |
| Middle | 60 px/s, 10 points | 120 px/s, 20 points | 180 px/s, 30 points |
| Bottom | 30 px/s, 10 points | 60 px/s, 10 points  | 90 px/s, 20 points  |

Your final score is saved to the carnival's score board when the game ends.

## Speed

The LaunchDarkly flag `water-cannon-speed` sets how fast the targets move: `easy`,
`normal` or `hard`. If the flag is missing, has any other value, or LaunchDarkly
can't be reached, the speed is `normal`. The speed is fixed once you fire the first
shot of a round. The booth is always open, whatever the flag says.

## Options

Add `?shots=25` to the page URL to change the size of the tank, for example
`http://localhost:5173/?shots=25#/play/water-cannon`.

## Files

- `game.ts`: the game logic (`createState`, `readSpeed`, `setSpeed`, `fire`,
  `step`, `scoreForHit`) and the `waterCannon` entry, the default export the midway finds.
- `game.test.ts`: tests for the game logic and the speed flag.
