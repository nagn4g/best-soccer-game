// Boot and the one loop. Reads the URL for ?shot= (a deterministic screenshot scene)
// and ?seed=. In play, input is sampled every frame, the world advances in fixed
// 1/60 s steps (several on a slow frame, none on a fast one), and the renderer paints
// what is there. The game moves between three screens: menu, play, final.

import { DIFFICULTIES, STEP } from './config.js';
import { createRandom, hashSeed } from './random.js';
import { SCREEN_FINAL, SCREEN_MENU, SCREEN_PLAY, createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createWorld } from './world.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
// ?test=1 turns on the read-only playtest probe (window.__pk). It is never set by
// the game itself, so a normal visit behaves exactly as before.
const testMode = params.get('test') === '1';
const seedText = params.get('seed') ?? '1';
const seed = Number.isFinite(Number(seedText)) ? Number(seedText) >>> 0 : hashSeed(seedText);

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

const menu = {
  screen: SCREEN_MENU,
  difficulty: 1,
  difficultyLabel: DIFFICULTIES[1].label,
  hoverDifficulty: -1,
  hoverStart: false,
};

let world = createWorld(createRandom(seed), menu.difficulty);

function announce(message) {
  statusLine.textContent = message;
}

// ---- deterministic screenshot scene -------------------------------------

function runShot(name) {
  const screenForScene = stageShot(name, world, menu);
  let painted = 0;
  let last = performance.now();
  function paint(now) {
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    renderer.drawFrame(world, screenForScene, menu, now / 1000, dt);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

// ---- live play ----------------------------------------------------------

function runGame() {
  const input = createInput(canvas, { toWorld: renderer.toWorld });
  let screen = SCREEN_MENU;
  let accumulator = 0;
  let last = performance.now();
  let elapsed = 0;

  function startMatch() {
    world = createWorld(createRandom(seed), menu.difficulty);
    menu.difficultyLabel = DIFFICULTIES[menu.difficulty].label;
    screen = SCREEN_PLAY;
    accumulator = 0;
    audio.unlock();
    audio.kickoff();
    announce(`Kick off. ${DIFFICULTIES[menu.difficulty].label} difficulty.`);
  }

  function toMenu() {
    world = createWorld(createRandom(seed), menu.difficulty);
    screen = SCREEN_MENU;
    announce('Pitch Kings. Choose a difficulty and press Enter or click Kick Off.');
  }

  function handleMenu() {
    for (let i = 0; i < 3; i += 1) {
      const bx = renderer; // hit tests computed in render coords below
    }
    const buttons = menuButtons();
    menu.hoverDifficulty = -1;
    for (let i = 0; i < buttons.length; i += 1) {
      const rect = buttons[i];
      if (input.pointer.x >= rect.x && input.pointer.x <= rect.x + rect.w && input.pointer.y >= rect.y && input.pointer.y <= rect.y + rect.h) {
        menu.hoverDifficulty = i;
      }
      if (input.consumeClick(rect)) {
        menu.difficulty = i;
        menu.difficultyLabel = DIFFICULTIES[i].label;
        audio.unlock();
        audio.click();
      }
    }
    const startRect = menuStartRect();
    menu.hoverStart = input.pointer.x >= startRect.x && input.pointer.x <= startRect.x + startRect.w
      && input.pointer.y >= startRect.y && input.pointer.y <= startRect.y + startRect.h;
    if (input.consumeClick(startRect)) { startMatch(); return; }
    if (input.confirm()) { startMatch(); return; }
    if (input.paused()) return;
  }

  function handleFinal() {
    if (input.confirm() || input.consumeClick(finalButtonRect())) { toMenu(); return; }
    if (input.restart()) { startMatch(); return; }
  }

  function pushInput() {
    const wi = world.input;
    wi.moveX = input.moveX();
    wi.moveY = input.moveY();
    wi.sprint = input.sprinting();
    wi.shootHeld = input.shootHeld();
    if (input.pass()) wi.passPressed = true;
    if (input.switchPlayer()) wi.switchPressed = true;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    elapsed += dt;

    // A read-only state probe for automated playtests (?test=1). It never changes
    // how the game plays; it only exposes what the real loop already computed.
    if (testMode) {
      const p = world.controlledPlayer();
      window.__pk = {
        screen,
        state: world.state.state,
        clock: world.state.clock,
        score: [world.teams[0].score, world.teams[1].score],
        stats: world.state.stats,
        ball: { x: world.ball.x, y: world.ball.y, vx: world.ball.vx, vy: world.ball.vy },
        player: { x: p.x, y: p.y, x2: p.faceX, slot: world.state.selected },
      };
    }

    if (screen === SCREEN_MENU) {
      handleMenu();
      // Keep the menu's backdrop lineup settled but still.
      if (world.state.state === 'kickoff') world.step(STEP * 0.0 + 0);
      renderer.drawFrame(world, SCREEN_MENU, menu, elapsed, dt);
      return;
    }

    if (screen === SCREEN_FINAL) {
      handleFinal();
      renderer.drawFrame(world, SCREEN_FINAL, menu, elapsed, dt);
      return;
    }

    // Playing.
    if (input.paused()) {
      // A pause just stops the clock advance this frame.
    }
    pushInput();
    accumulator += dt;
    let first = true;
    while (accumulator >= STEP) {
      const events = world.step(STEP);
      processEvents(events, first);
      first = false;
      accumulator -= STEP;
      if (world.state.state === 'fulltime') {
        screen = SCREEN_FINAL;
        announce('Full time.');
        break;
      }
    }
    renderer.drawFrame(world, SCREEN_PLAY, menu, elapsed, dt);
  }

  function processEvents(events, first) {
    for (const event of events) {
      if (event.kind === 'kick') audio.kick(event.power, event.kind === 'shot' ? 'shot' : 'pass');
      else if (event.kind === 'tackle') audio.tackle();
      else if (event.kind === 'post') audio.post();
      else if (event.kind === 'goal') {
        audio.goal();
        announce(`Goal for ${world.teams[event.side].club.name}. ${world.teams[0].score} to ${world.teams[1].score}.`);
      } else if (event.kind === 'whistle') {
        if (event.kind === 'fulltime') audio.fulltime();
        else if (first) audio.kickoff();
      }
    }
  }

  announce('Pitch Kings. Choose a difficulty. Press Enter to kick off.');
  requestAnimationFrame(frame);
}

// Menu geometry lives with the renderer's layout; these helpers mirror MENU/FINAL.
import { MENU, FINAL, difficultyButtonX } from './config.js';
function menuButtons() {
  const buttons = [];
  for (let i = 0; i < 3; i += 1) buttons.push({ x: difficultyButtonX(i), y: MENU.diffY, w: MENU.diffW, h: MENU.diffH });
  return buttons;
}
function menuStartRect() { return MENU.start; }
function finalButtonRect() { return FINAL.button; }

if (shot) runShot(shot);
else runGame();
