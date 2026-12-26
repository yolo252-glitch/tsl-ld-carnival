import './style.css';
import { applyTheme, bestScore, openGames, type CarnivalGame } from './carnival';
import { registry } from './games';
import { connectFlags } from './launchdarkly';
import { boothInfo, gameForLink } from './midway/booths';
import { startMidway } from './midway/midway';
import type { BoothSlot } from './midway/world';
import { carnivalLink, REPO_URL, shareLinks } from './share';

applyTheme();

const { flags, setBetaTester } = connectFlags(import.meta.env.VITE_LD_CLIENT_SIDE_ID);

/** The beta tester switch. It lasts until the page reloads. */
const beta = {
  on: false,
  waiting: false,
  note: setBetaTester ? '' : 'Set up LaunchDarkly to use this.',
};

const app = document.querySelector<HTMLElement>('#app')!;
let stop: (() => void) | undefined;

function bestText(game: CarnivalGame): string {
  const best = bestScore(game.id);
  return best === undefined ? 'No scores yet' : `Best: ${best}`;
}

function showBetaSwitch() {
  const input = app.querySelector<HTMLInputElement>('.midway-beta input');
  if (!input) return;
  input.checked = beta.on;
  input.disabled = !setBetaTester;
  input.setAttribute('aria-busy', String(beta.waiting));
  app.querySelector('.midway-beta .note')!.textContent = beta.note;
}

async function switchBetaTester(on: boolean) {
  // One change at a time, so the switch always matches what LaunchDarkly was told.
  if (setBetaTester && !beta.waiting) {
    beta.on = on;
    beta.waiting = true;
    beta.note = 'Asking LaunchDarkly…';
    showBetaSwitch();
    const answered = await setBetaTester(on);
    beta.waiting = false;
    beta.note = answered ? '' : "LaunchDarkly hasn't answered, so nothing has changed yet.";
  }
  showBetaSwitch();
}

function renderMidway() {
  document.body.dataset.view = 'midway';
  app.innerHTML = `
    <section class="midway">
      <canvas class="midway-map" aria-label="The carnival midway. Walk up to a booth to play its game."></canvas>
      <p class="midway-help">
        <kbd>WASD</kbd> or <kbd>arrows</kbd> to walk, or click where you want to go.
        <kbd>E</kbd> to play.
      </p>
      <p class="midway-credit">
        Built with
        <a href="https://tessl.io/?utm_source=carnival&amp;utm_medium=midway-credit&amp;utm_campaign=tessl-carnival" target="_blank" rel="noopener">Tessl</a>
        <span class="midway-links">
          <a href="${REPO_URL}" target="_blank" rel="noopener">Build your own</a>
          <span class="midway-share" hidden>
            · Share on
            <a class="share-x" target="_blank" rel="noopener">X</a>
            or
            <a class="share-linkedin" target="_blank" rel="noopener">LinkedIn</a>
          </span>
        </span>
      </p>
      <nav class="midway-guide" aria-label="Booths">
        <h2>Booths</h2>
        <ul></ul>
        <div class="midway-beta">
          <label><input type="checkbox" role="switch" /> Pretend to be a beta tester</label>
          <p class="note" aria-live="polite"></p>
        </div>
      </nav>
      <div class="booth-card" aria-live="polite" hidden>
        <h2></h2>
        <p class="description"></p>
        <p class="flag" hidden>Closed by flag <code></code></p>
        <p class="best"></p>
        <a class="play">Play</a>
      </div>
    </section>`;

  const link = carnivalLink(location.href);
  if (link) {
    const share = shareLinks(link);
    app.querySelector<HTMLAnchorElement>('.share-x')!.href = share.x;
    app.querySelector<HTMLAnchorElement>('.share-linkedin')!.href = share.linkedIn;
    app.querySelector<HTMLElement>('.midway-share')!.hidden = false;
  }

  const betaInput = app.querySelector<HTMLInputElement>('.midway-beta input')!;
  betaInput.addEventListener('change', () => void switchBetaTester(betaInput.checked));
  showBetaSwitch();

  const guide = app.querySelector('.midway-guide ul')!;
  for (const game of registry.all()) {
    const { status } = boothInfo(game, flags);
    const item = document.createElement('li');
    const text = '<span class="name"></span> <span class="best"></span>';
    // A closed game is listed without a link, because there's nothing to open.
    item.innerHTML =
      status === 'open'
        ? `<a href="#/play/${game.id}">${text}</a>`
        : `<span class="closed">${text}</span>`;
    item.querySelector('.name')!.textContent = game.name;
    item.querySelector('.best')!.textContent =
      status === 'open' ? bestText(game) : 'Closed by flag';
    guide.append(item);
  }

  const card = app.querySelector<HTMLElement>('.booth-card')!;
  const showBooth = (booth: BoothSlot | undefined) => {
    const game = booth?.gameId ? registry.get(booth.gameId) : undefined;
    const info = boothInfo(game, flags);
    const open = info.status === 'open';
    card.hidden = booth === undefined;
    card.classList.toggle('closed', info.status === 'empty');
    card.classList.toggle('flagged', info.status === 'flagged');
    card.querySelector('h2')!.textContent = info.title;
    card.querySelector('.description')!.textContent = info.description;
    card.querySelector<HTMLElement>('.flag')!.hidden = info.status !== 'flagged';
    card.querySelector('.flag code')!.textContent = info.flag ?? '';
    card.querySelector('.best')!.textContent = game && open ? bestText(game) : '';
    const link = card.querySelector<HTMLAnchorElement>('.play')!;
    link.hidden = !open;
    if (game && open) link.href = `#/play/${game.id}`;
    else link.removeAttribute('href');
  };

  const midway = startMidway(app.querySelector('canvas')!, {
    games: registry.all().map((game) => ({
      id: game.id,
      name: game.name,
      status: boothInfo(game, flags).status,
    })),
    onPlay: (gameId) => (location.hash = `#/play/${gameId}`),
    onReach: showBooth,
  });
  stop = midway.stop;
}

function renderGame(game: CarnivalGame) {
  document.body.dataset.view = 'game';
  app.innerHTML = `
    <section class="game">
      <div class="game-header">
        <a href="#/">← Back to the midway</a>
        <h1></h1>
      </div>
      <canvas></canvas>
    </section>`;
  app.querySelector('h1')!.textContent = game.name;
  stop = game.start(app.querySelector('canvas')!, flags);
}

function route() {
  stop?.();
  stop = undefined;

  const game = gameForLink(location.hash, registry.all(), flags);
  if (game) renderGame(game);
  else renderMidway();
}

const openIds = () =>
  openGames(registry.all(), flags)
    .map((game) => game.id)
    .join();
let lastOpen = openIds();

// Redraw only when a booth opened or closed, so an unrelated flag change
// doesn't restart a round.
flags.onChange(() => {
  if (!beta.waiting && setBetaTester) {
    // A late answer still counts, so stop saying there wasn't one.
    beta.note = '';
    showBetaSwitch();
  }
  const open = openIds();
  if (open === lastOpen) return;
  lastOpen = open;
  const usedSwitch = document.activeElement?.closest('.midway-beta') != null;
  route();
  // Redrawing replaces the switch, so keep keyboard users where they were.
  if (usedSwitch) app.querySelector<HTMLInputElement>('.midway-beta input')?.focus();
});

window.addEventListener('hashchange', route);
route();
