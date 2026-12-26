import { canvasFont, recordScore, theme, type CarnivalGame } from '../../carnival';

const { width: WIDTH, height: HEIGHT } = theme.canvas;

export const RINGS = 10;
export const FLIGHT_SECONDS = 0.6;
export const HAND = { x: WIDTH / 2, y: HEIGHT - 40 } as const;
/** How close to a bottle's neck a ring must land. */
export const NECK_RADIUS = 18;
const SWAY = 40;
const BOTTLES_PER_ROW = 5;
/** Back row first. Bottles further back sway faster and score more. */
const ROWS = [
  { y: 130, points: 30, swayPerSecond: 2.4 },
  { y: 220, points: 20, swayPerSecond: 1.6 },
  { y: 310, points: 10, swayPerSecond: 0.8 },
];

export interface Bottle {
  homeX: number;
  x: number;
  y: number;
  points: number;
  swayPerSecond: number;
  ringed: boolean;
}

export interface Ring {
  toX: number;
  toY: number;
  /** Seconds since it was thrown. */
  age: number;
}

export interface RingTossState {
  bottles: Bottle[];
  /** The ring in the air, if any. */
  ring: Ring | undefined;
  ringsLeft: number;
  score: number;
  time: number;
  phase: 'playing' | 'over';
}

export function createState(): RingTossState {
  const spacing = WIDTH / BOTTLES_PER_ROW;
  const bottles = ROWS.flatMap((row) =>
    Array.from({ length: BOTTLES_PER_ROW }, (_, i) => {
      const homeX = spacing * i + spacing / 2;
      return { ...row, homeX, x: homeX, ringed: false };
    }),
  );
  return { bottles, ring: undefined, ringsLeft: RINGS, score: 0, time: 0, phase: 'playing' };
}

/** Throws a ring at a point. Returns false if one is in the air or none are left. */
export function toss(state: RingTossState, x: number, y: number): boolean {
  if (state.phase !== 'playing' || state.ring || state.ringsLeft === 0) return false;
  state.ring = { toX: x, toY: y, age: 0 };
  state.ringsLeft -= 1;
  return true;
}

/** The free bottle whose neck a ring landing here would catch. */
export function caughtBottle(bottles: readonly Bottle[], x: number, y: number) {
  return bottles.find((b) => !b.ringed && Math.hypot(b.x - x, b.y - y) <= NECK_RADIUS);
}

/** Advances the game by `dt` seconds. */
export function step(state: RingTossState, dt: number): void {
  if (state.phase === 'over') return;
  state.time += dt;
  for (const bottle of state.bottles) {
    bottle.x = bottle.homeX + Math.sin(state.time * bottle.swayPerSecond) * SWAY;
  }

  if (state.ring) {
    state.ring.age += dt;
    if (state.ring.age >= FLIGHT_SECONDS) {
      const bottle = caughtBottle(state.bottles, state.ring.toX, state.ring.toY);
      if (bottle) {
        bottle.ringed = true;
        state.score += bottle.points;
      }
      state.ring = undefined;
    }
  }

  if (!state.ring && state.ringsLeft === 0) state.phase = 'over';
}

function drawRing(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.strokeStyle = theme.colors.accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(x, y, 20, 8, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function draw(ctx: CanvasRenderingContext2D, state: RingTossState) {
  const { colors } = theme;

  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Booth awning.
  const stripe = WIDTH / 16;
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? colors.stripeA : colors.stripeB;
    ctx.fillRect(i * stripe, 0, stripe, 40);
  }

  for (const row of ROWS) {
    ctx.fillStyle = colors.wood;
    ctx.fillRect(0, row.y + 60, WIDTH, 8);
  }

  for (const bottle of state.bottles) {
    ctx.fillStyle = colors.water;
    ctx.fillRect(bottle.x - 5, bottle.y, 10, 24);
    ctx.fillRect(bottle.x - 13, bottle.y + 22, 26, 38);
    if (bottle.ringed) drawRing(ctx, bottle.x, bottle.y + 14);
  }

  if (state.ring) {
    const t = Math.min(state.ring.age / FLIGHT_SECONDS, 1);
    const x = HAND.x + (state.ring.toX - HAND.x) * t;
    const y = HAND.y + (state.ring.toY - HAND.y) * t - Math.sin(t * Math.PI) * 60;
    drawRing(ctx, x, y);
  } else if (state.ringsLeft > 0) {
    drawRing(ctx, HAND.x, HAND.y);
  }

  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('body', 'bold');
  ctx.textAlign = 'left';
  ctx.fillText(`Score ${state.score}`, 16, HEIGHT - 20);
  ctx.textAlign = 'right';
  ctx.fillText(`Rings ${state.ringsLeft}/${RINGS}`, WIDTH - 16, HEIGHT - 20);

  if (state.phase === 'over') {
    ctx.fillStyle = colors.background;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.accent;
    ctx.font = canvasFont('title', 'bold');
    ctx.fillText(`Out of rings! You scored ${state.score}`, WIDTH / 2, HEIGHT / 2);
    ctx.fillStyle = colors.text;
    ctx.font = canvasFont('body');
    ctx.fillText('Click to play again', WIDTH / 2, HEIGHT / 2 + 40);
  }
}

export const ringToss: CarnivalGame = {
  id: 'ring-toss',
  name: 'Ring Toss',
  description: 'Land rings on the swaying bottles. Bottles further back score more.',
  flag: 'release-ring-toss',

  start(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    let state = createState();
    let scoreRecorded = false;

    const onDown = (event: PointerEvent) => {
      if (state.phase === 'over') {
        state = createState();
        scoreRecorded = false;
        return;
      }
      const rect = canvas.getBoundingClientRect();
      toss(
        state,
        ((event.clientX - rect.left) / rect.width) * WIDTH,
        ((event.clientY - rect.top) / rect.height) * HEIGHT,
      );
    };
    canvas.addEventListener('pointerdown', onDown);

    let frame = 0;
    let last = performance.now();
    const loop = (time: number) => {
      // Cap the step so a background tab doesn't teleport everything.
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      step(state, dt);
      if (state.phase === 'over' && !scoreRecorded) {
        recordScore(ringToss.id, state.score);
        scoreRecorded = true;
      }
      draw(ctx, state);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onDown);
    };
  },
};

export default ringToss;
