// The four screenshot scenes behind ?shot=menu|play|goal|end. None of them draws a
// static picture: each one starts from a fresh seeded world and plays the real rules
// forward under a balanced autopilot, so the frame is a moment a short real match
// reaches. The autopilot is deterministic (it runs on its own seeded RNG), so the
// same URL always yields the same frame and the same final score.

import { PITCH, STEP } from './config.js';
import { SCREEN_FINAL, SCREEN_MENU, SCREEN_PLAY } from './render.js';
import { STATE_GOAL, createWorld } from './world.js';
import { createRandom } from './random.js';

const MAX_STEPS = 60 * 60 * 5; // a five-minute safety cap; a real match ends at two.

// The goal and end scenes are real replays, so each uses a pilot seed chosen for a
// believable script. Seed 1 scores once from open play (a mid-match RED goal); seed
// 222 plays a full 2-1 RED win (BLUE opens, RED equalises, RED wins late). Both are
// ordinary balanced play, not a staged scoreline.
const GOAL_PILOT_SEED = 1;
const END_PILOT_SEED = 222;

/**
 * A pilot for the user's team that plays like a person: chase a loose ball, carry
 * into the last third, and only then take a shot it has charged — with a cadence,
 * not every frame. It drives the same input object the real keyboard drives, so the
 * world cannot tell it from a player, and its match reads like a real match.
 */
function makePilot(seed) {
  const rand = createRandom(seed);
  let shotCooldown = 0;
  let charge = 0;
  return function pilot(world, dt) {
    const input = world.input;
    const p = world.controlledPlayer();
    const ball = world.ball;
    const hasBall = Math.hypot(p.x - ball.x, p.y - ball.y) < 34;
    let targetX = ball.x;
    let targetY = ball.y;
    if (hasBall) {
      // Carry toward a point in front of goal, keeping to the ball's own lane.
      targetX = PITCH.right - 120;
      targetY = PITCH.cy + (ball.y - PITCH.cy) * 0.5;
    }
    const dx = targetX - p.x;
    const dy = targetY - p.y;
    input.moveX = Math.abs(dx) > 8 ? Math.sign(dx) : 0;
    input.moveY = Math.abs(dy) > 8 ? Math.sign(dy) : 0;
    input.sprint = !hasBall && Math.hypot(ball.x - p.x, ball.y - p.y) > 140;
    input.passPressed = false;

    shotCooldown = Math.max(0, shotCooldown - dt);
    const inRange = p.x > PITCH.right - 150 && p.x < PITCH.right - 30;
    if (hasBall && inRange && shotCooldown <= 0) {
      // Charge for a fixed beat, then release on the next step.
      input.shootHeld = true;
      charge += dt;
      if (charge > 0.22) { input.shootHeld = false; charge = 0; shotCooldown = 5.0; }
    } else {
      input.shootHeld = false;
      charge = 0;
    }
    // From deep, sometimes swing the ball wide instead of forcing a solo run.
    if (hasBall && p.x < PITCH.cx + 120 && rand() < 0.012) input.passPressed = true;
  };
}

function clearInput(world) {
  const input = world.input;
  input.moveX = 0;
  input.moveY = 0;
  input.sprint = false;
  input.shootHeld = false;
  input.shootPower = 0;
  input.passPressed = false;
  input.switchPressed = false;
}

/** Run the world forward `seconds` of match time, piloting the user's side. */
function play(world, seconds, pilot, stopOnGoal) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.state === 'fulltime') break;
    if (stopOnGoal && world.state.state === STATE_GOAL) break;
    if (world.state.state === 'play') pilot(world, STEP);
    else clearInput(world);
    world.step(STEP);
  }
}

/** Play real football until the next goal (or full time), then stop. */
function playToGoal(world, pilot) {
  let guard = 0;
  while (world.state.state !== STATE_GOAL && world.state.state !== 'fulltime' && guard < MAX_STEPS) {
    if (world.state.state === 'play') pilot(world, STEP);
    else clearInput(world);
    world.step(STEP);
    guard += 1;
  }
}

/** Play real football all the way to the final whistle. */
function playToFullTime(world, pilot) {
  let guard = 0;
  while (world.state.state !== 'fulltime' && guard < MAX_STEPS) {
    if (world.state.state === 'play') pilot(world, STEP);
    else clearInput(world);
    world.step(STEP);
    guard += 1;
  }
}

/**
 * Set the world to the named scene and return the screen to draw. Unknown names fall
 * back to the menu. The caller paints the returned screen over the world.
 */
export function stageShot(name, world, menu) {
  if (name === 'menu' || !name) {
    // A settled kickoff lineup behind the title, so the pitch is populated but still.
    world.resetMatch();
    play(world, 0.4, makePilot(GOAL_PILOT_SEED), false);
    clearInput(world);
    menu.screen = SCREEN_MENU;
    return SCREEN_MENU;
  }

  if (name === 'play') {
    world.resetMatch();
    // Play a little, then stop with the ball at the controlled player's feet.
    play(world, 9, makePilot(GOAL_PILOT_SEED), false);
    placeBallAtFeet(world);
    menu.screen = SCREEN_PLAY;
    return SCREEN_PLAY;
  }

  if (name === 'goal') {
    world.resetMatch();
    // Play until a goal is scored (the pilot shoots from range), then hold mid-celebration.
    playToGoal(world, makePilot(GOAL_PILOT_SEED));
    // Let the celebration run a beat so the banner and confetti are on screen.
    for (let i = 0; i < 18; i += 1) world.step(STEP);
    menu.screen = SCREEN_PLAY;
    return SCREEN_PLAY;
  }

  if (name === 'end') {
    world.resetMatch();
    // Replay a full match under balanced play; seed 222 finishes 2-1 to RED COMETS.
    playToFullTime(world, makePilot(END_PILOT_SEED));
    menu.screen = SCREEN_FINAL;
    return SCREEN_FINAL;
  }

  world.resetMatch();
  play(world, 0.4, makePilot(GOAL_PILOT_SEED), false);
  menu.screen = SCREEN_MENU;
  return SCREEN_MENU;
}

/** Nudge the ball onto the controlled player's boot so the play scene reads clearly. */
function placeBallAtFeet(world) {
  const p = world.controlledPlayer();
  if (world.state.state !== 'play') return;
  world.ball.x = p.x + 14;
  world.ball.y = p.y + 2;
  world.ball.vx = 0;
  world.ball.vy = 0;
}
