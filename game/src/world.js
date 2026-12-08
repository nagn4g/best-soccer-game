// The rules of the match, with no drawing and no browser in it: the ball's physics,
// the two teams, the AI, restarts after the ball leaves play, the clock and the score.
// step(input) advances one fixed step and returns a list of events (a kick, a goal, a
// whistle) the presentation layer turns into sound and effects. The world never
// allocates players or teams after createWorld returns; only short-lived effects
// and a rolling event log do, and those are cleared every step.

import {
  BALL_FRICTION, BALL_MAX_SPEED, BALL_RADIUS, DRIBBLE_REACH, FORMATION, GOAL,
  KICKOFF_TIME, MATCH_SECONDS, PITCH, PLAYER_RADIUS, PLAYER_SPEED, RESTART_TIME,
  SPRINT_BONUS, STAMINA_DRAIN, STAMINA_REGEN, STEP, TEAMS, TEAMMATE_AI, GOAL_TIME,
} from './config.js';

export const STATE_KICKOFF = 'kickoff';
export const STATE_PLAY = 'play';
export const STATE_GOAL = 'goal';
export const STATE_RESTART = 'restart';
export const STATE_FULLTIME = 'fulltime';

export const SIDE_LEFT = 0;
export const SIDE_RIGHT = 1;

const clamp = (value, low, high) => (value < low ? low : value > high ? high : value);
const len = (x, y) => Math.hypot(x, y);
const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;

export function createWorld(seedRandom, difficultyIndex) {
  const random = seedRandom;
  const difficulty = difficultyIndex;

  const ball = { x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0, spin: 0, lastTouch: -1 };
  const teams = [];
  for (let side = 0; side < 2; side += 1) {
    const club = TEAMS[side];
    const players = [];
    for (let slot = 0; slot < FORMATION.length; slot += 1) {
      players.push({
        id: players.length,
        side,
        slot,
        role: FORMATION[slot].role,
        number: slot + 1,
        name: club.names[slot],
        x: PITCH.cx,
        y: PITCH.cy,
        vx: 0,
        vy: 0,
        homeX: PITCH.cx,
        homeY: PITCH.cy,
        targetX: PITCH.cx,
        targetY: PITCH.cy,
        stamina: 100,
        sprinting: false,
        faceX: club.dir,
        faceY: 0,
        cooldown: 0,
        think: 0,
        aiRole: 'hold',
      });
    }
    teams.push({ side, club, players, score: 0, direction: club.dir });
  }

  const state = {
    state: STATE_KICKOFF,
    timer: 0,
    clock: MATCH_SECONDS,
    kickoffSide: SIDE_LEFT,
    celebrateSide: -1,
    restart: null,
    stats: { shots: 0, passes: 0, tackles: 0, goals: 0 },
    ballLoose: 0,
  };

  const input = {
    moveX: 0, moveY: 0, sprint: false,
    shootPower: 0, shootHeld: false, passPressed: false,
    switchPressed: false, anyKey: false, startPressed: false,
  };

  const effects = { shake: 0, pass: null, shot: null, tackle: null, goalFlash: 0 };
  let events = [];
  const emitter = {
    kick: { x: 0, y: 0, power: 0, kind: 'pass' },
    pass: { x: 0, y: 0, power: 0 },
    goal: { side: -1, scorer: null },
    whistle: 'none',
    tackle: { x: 0, y: 0 },
  };

  function pushEvent(kind, payload) {
    events.push({ kind, ...payload });
  }

  const team = (side) => teams[side];
  const rival = (side) => teams[1 - side];

  function resetStamina() {
    for (const t of teams) for (const p of t.players) { p.stamina = 100; p.cooldown = 0; p.think = 0; }
  }

  function placeFormation(side, ballKickSide) {
    const t = team(side);
    for (const p of t.players) {
      const slot = FORMATION[p.slot];
      const line = side === SIDE_LEFT ? slot.fx : 1 - slot.fx;
      const px = PITCH.x + line * PITCH.w;
      const py = PITCH.y + slot.fy * PITCH.h;
      p.x = px;
      p.y = py;
      p.vx = 0;
      p.vy = 0;
      p.homeX = px;
      p.homeY = py;
      p.faceX = t.direction;
      p.faceY = 0;
    }
    // The two players nearest the centre take the tap: the AI's striker, your forward.
    const taker = t.players.reduce((best, p) => (dist2(p.x, p.y, PITCH.cx, PITCH.cy) < dist2(best.x, best.y, PITCH.cx, PITCH.cy) ? p : best), t.players[0]);
    if (ballKickSide === side) {
      const offset = side === SIDE_LEFT ? -1 : 1;
      taker.x = PITCH.cx + offset * 18;
      taker.y = PITCH.cy;
      taker.homeX = taker.x;
      taker.homeY = taker.y;
      state.kickoffTaker = taker;
    }
  }

  function setKickoff(side) {
    state.state = STATE_KICKOFF;
    state.timer = KICKOFF_TIME;
    state.kickoffSide = side;
    state.celebrateSide = -1;
    state.restart = null;
    ball.x = PITCH.cx;
    ball.y = PITCH.cy;
    ball.vx = 0;
    ball.vy = 0;
    ball.lastTouch = -1;
    placeFormation(SIDE_LEFT, side);
    placeFormation(SIDE_RIGHT, side);
    state.kickoffTaker = null;
    pushEvent('whistle', { kind: 'kickoff' });
    input.shootHeld = false;
    input.shootPower = 0;
    input.passPressed = false;
  }

  function resetMatch() {
    state.score = [0, 0];
    for (const t of teams) t.score = 0;
    state.clock = MATCH_SECONDS;
    state.stats = { shots: 0, passes: 0, tackles: 0, goals: 0 };
    effects.shake = 0;
    effects.goalFlash = 0;
    resetStamina();
    setKickoff(SIDE_LEFT);
  }

  // ---- player control ------------------------------------------------------

  function controlledPlayer() {
    const t = team(SIDE_LEFT);
    return t.players[state.selected] ?? t.players[6];
  }

  function nearestToBall(side) {
    const t = team(side);
    let best = t.players[0];
    let bestD = Infinity;
    for (const p of t.players) {
      if (p.role === 'GK') continue;
      const d = dist2(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function autoSwitch(side) {
    if (side !== SIDE_LEFT) return;
    const best = nearestToBall(SIDE_LEFT);
    if (state.selected !== best.slot) {
      state.selected = best.slot;
      state.selectedPlayer = best;
    }
  }

  function selectNearest() {
    const best = nearestToBall(SIDE_LEFT);
    state.selected = best.slot;
    state.selectedPlayer = best;
  }

  // ---- physics helpers -----------------------------------------------------

  function kickBall(fromPlayer, angle, power, kind) {
    const speed = power * BALL_MAX_SPEED;
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    ball.spin = clamp(-speed / 60, -8, 8);
    ball.lastTouch = fromPlayer ? fromPlayer.side : -1;
    ball.x = fromPlayer.x + Math.cos(angle) * (PLAYER_RADIUS + BALL_RADIUS - 1);
    ball.y = fromPlayer.y + Math.sin(angle) * (PLAYER_RADIUS + BALL_RADIUS - 1);
    ball.kick = fromPlayer ? { angle, power } : null;
    fromPlayer.cooldown = 0.18;
    // A short loose-ball window after any kick: the kicker cannot instantly re-glue
    // the ball, so a keeper's clear or a tackle actually changes possession.
    state.ballLoose = 0.16;
    if (kind === 'shot' && fromPlayer.side === SIDE_LEFT) state.stats.shots += 1;
    if (kind === 'pass' && fromPlayer.side === SIDE_LEFT) state.stats.passes += 1;
    pushEvent('kick', { x: ball.x, y: ball.y, power, kind });
  }

  function addBallFriction(dt) {
    const speed = len(ball.vx, ball.vy);
    if (speed > 0) {
      const drop = BALL_FRICTION * (speed > 260 ? 1.35 : 1) * dt;
      const next = Math.max(0, speed - drop);
      const k = next / speed;
      ball.vx *= k;
      ball.vy *= k;
    }
    ball.spin *= Math.pow(0.02, dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (len(ball.vx, ball.vy) < 2 && state.state === STATE_PLAY) { ball.vx = 0; ball.vy = 0; }
  }

  function bounceOffPost(postX, postY) {
    const reach = BALL_RADIUS + 5;
    if (dist2(ball.x, ball.y, postX, postY) < reach * reach) {
      const nx = ball.x - postX;
      const ny = ball.y - postY;
      const n = len(nx, ny) || 1;
      const vn = (ball.vx * nx + ball.vy * ny) / n;
      ball.vx -= (2 * vn * nx) / n * 0.82;
      ball.vy -= (2 * vn * ny) / n * 0.82;
      ball.x = postX + (nx / n) * (reach + 0.5);
      ball.y = postY + (ny / n) * (reach + 0.5);
      pushEvent('post', { x: postX, y: postY });
      effects.shake = Math.max(effects.shake, 4);
    }
  }

  function handleGoalPosts() {
    bounceOffPost(PITCH.x, GOAL.top);
    bounceOffPost(PITCH.x, GOAL.bottom);
    bounceOffPost(PITCH.right, GOAL.top);
    bounceOffPost(PITCH.right, GOAL.bottom);
  }

  function inGoalMouth(y) {
    return y > GOAL.top && y < GOAL.bottom;
  }

  /**
   * If the ball is fully past a goal line inside the mouth, register the goal.
   * Left goal is defended by RED (side 0), so BLUE scoring there makes celebrateSide 1.
   */
  function checkGoal() {
    const margin = BALL_RADIUS;
    if (ball.x < PITCH.x - margin && inGoalMouth(ball.y)) return scoreGoal(SIDE_RIGHT);
    if (ball.x > PITCH.right + margin && inGoalMouth(ball.y)) return scoreGoal(SIDE_LEFT);
    return false;
  }

  function scoreGoal(scoringSide) {
    const t = team(scoringSide);
    t.score += 1;
    state.stats.goals += 1;
    state.state = STATE_GOAL;
    state.timer = GOAL_TIME;
    state.celebrateSide = scoringSide;
    state.clock = Math.max(0, state.clock); // clock keeps running through the celebration
    const scorer = team(ball.lastTouch >= 0 ? ball.lastTouch : scoringSide).players.find((p) => p.side === scoringSide) ?? t.players[6];
    state.lastScorer = scorer;
    effects.shake = 12;
    effects.goalFlash = 0.4;
    ball.vx = 0;
    ball.vy = 0;
    pushEvent('goal', { side: scoringSide, scorer: scorer.name, clock: state.clock });
    return true;
  }

  // ---- out of play: throw-in, corner, goal kick ---------------------------

  function outOfPlay() {
    const touchingTop = ball.y < PITCH.y - BALL_RADIUS;
    const touchingBottom = ball.y > PITCH.bottom + BALL_RADIUS;
    const touchingLeft = ball.x < PITCH.x - BALL_RADIUS;
    const touchingRight = ball.x > PITCH.right + BALL_RADIUS;
    if (!touchingTop && !touchingBottom && !touchingLeft && !touchingRight) return false;
    // A ball that crossed a goal line outside the mouth is the defending side's goal kick,
    // or an attacking corner when the last touch was the defender's.
    let kind = 'throw';
    let side = SIDE_LEFT;
    let spot = { x: 0, y: 0 };
    if (touchingLeft || touchingRight) {
      const leftLine = touchingLeft;
      const attackSide = leftLine ? SIDE_RIGHT : SIDE_LEFT;
      const defendingSide = 1 - attackSide;
      const last = ball.lastTouch;
      side = last === defendingSide ? attackSide : defendingSide;
      kind = last === defendingSide ? 'corner' : 'goalkick';
      const lineX = leftLine ? PITCH.x : PITCH.right;
      if (kind === 'corner') {
        spot = { x: lineX, y: ball.y < PITCH.cy ? PITCH.y : PITCH.bottom };
      } else {
        spot = { x: leftLine ? PITCH.x + 46 : PITCH.right - 46, y: PITCH.cy };
      }
    } else {
      const top = touchingTop;
      const lineY = top ? PITCH.y : PITCH.bottom;
      const attacking = top ? SIDE_RIGHT : SIDE_LEFT;
      // Throw-in goes to the side that did NOT put it out.
      side = ball.lastTouch === SIDE_LEFT ? SIDE_RIGHT : SIDE_LEFT;
      kind = 'throw';
      spot = { x: clamp(ball.x, PITCH.x + 30, PITCH.right - 30), y: lineY };
    }
    beginRestart(kind, side, spot);
    return true;
  }

  function beginRestart(kind, side, spot) {
    state.state = STATE_RESTART;
    state.timer = RESTART_TIME;
    state.restart = { kind, side, spot };
    ball.x = spot.x;
    ball.y = spot.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.lastTouch = side;
    // The taking side's nearest outfield player steps to the ball.
    const t = team(side);
    const taker = nearestToBall(side);
    taker.x = spot.x + (side === SIDE_LEFT ? -10 : 10);
    taker.y = spot.y;
    pushEvent('whistle', { kind });
  }

  function executeRestart() {
    const r = state.restart;
    if (!r) return;
    const t = team(r.side);
    const taker = nearestToBall(r.side);
    if (r.kind === 'throw') {
      const angle = Math.atan2(PITCH.cy - r.spot.y, (r.side === SIDE_LEFT ? 1 : -1) * 80);
      kickBall(taker, angle, 0.4, 'pass');
    } else if (r.kind === 'corner') {
      const targetY = r.spot.y < PITCH.cy ? PITCH.cy + 26 : PITCH.cy - 26;
      const angle = Math.atan2(targetY - r.spot.y, (r.side === SIDE_LEFT ? 1 : -1) * 150);
      kickBall(taker, angle, 0.55, 'pass');
    } else if (r.kind === 'goalkick') {
      const gk = t.players.find((p) => p.role === 'GK') ?? taker;
      const angle = Math.atan2(PITCH.cy - gk.y, (r.side === SIDE_LEFT ? 1 : -1) * 220);
      kickBall(gk, angle, 0.6, 'pass');
    }
    state.state = STATE_PLAY;
    state.restart = null;
    state.lastRestartKind = r.kind;
  }

  // ---- AI ---------------------------------------------------------------

  function aiParamsFor(side) {
    if (side === SIDE_LEFT) return TEAMMATE_AI;
    const d = difficulty === 0 ? 0 : difficulty === 1 ? 1 : 2;
    return TEAMS[side].ai ?? OPPONENT_AI[d];
  }

  // Difficulty tuning table mirrors DIFFICULTIES in config: speed, gkSpeed, reaction,
  // passError, shotError, tackle. Kept here so the world needs no import cycle.
  const OPPONENT_AI = [
    { speed: 176, gkSpeed: 142, reaction: 0.42, passError: 56, shotError: 74, tackle: 1.0 },
    { speed: 204, gkSpeed: 172, reaction: 0.24, passError: 26, shotError: 34, tackle: 2.0 },
    { speed: 228, gkSpeed: 204, reaction: 0.1, passError: 9, shotError: 12, tackle: 3.4 },
  ];

  function teamHasBall(side) {
    // Whoever touched last and is near the ball is "on the ball".
    const p = nearestToBall(side);
    return dist2(p.x, p.y, ball.x, ball.y) < (PLAYER_RADIUS + BALL_RADIUS + 10) ** 2;
  }

  function isAttacking(side) {
    return ball.lastTouch === side || teamHasBall(side);
  }

  function homeTargets(side) {
    const t = team(side);
    const attack = isAttacking(side);
    const dir = t.direction;
    const push = attack ? 0.13 : 0;
    for (const p of t.players) {
      if (p.role === 'GK') {
        const gx = side === SIDE_LEFT ? PITCH.x + 18 : PITCH.right - 18;
        // The keeper reads the ball all the way across the mouth: it shadows the
        // ball's y (and, when the ball is close, the ball itself) so shots must be
        // placed, not merely struck.
        const threat = clamp(1 - (side === SIDE_LEFT ? (ball.x - PITCH.x) : (PITCH.right - ball.x)) / 320, 0, 1);
        const gy = clamp(PITCH.cy + (ball.y - PITCH.cy) * (0.55 + 0.4 * threat), GOAL.top + 12, GOAL.bottom - 12);
        p.targetX = gx;
        p.targetY = gy;
        continue;
      }
      const slot = FORMATION[p.slot];
      // Ball-relative shift: the line leans toward the ball, more so when defending.
      const leanX = (ball.x - PITCH.cx) * (attack ? 0.16 : 0.34);
      const leanY = (ball.y - PITCH.cy) * 0.42;
      const baseX = PITCH.x + (side === SIDE_LEFT ? slot.fx : 1 - slot.fx) * PITCH.w;
      const baseY = PITCH.y + slot.fy * PITCH.h;
      let tx = baseX + leanX + dir * push * PITCH.w;
      let ty = baseY + leanY;
      // Support run: the striker and one mid push forward on a break.
      if (attack && (p.role === 'FWD' || (p.role === 'MID' && p.slot === 4))) {
        tx += dir * 34;
      }
      p.targetX = clamp(tx, PITCH.x + 26, PITCH.right - 26);
      p.targetY = clamp(ty, PITCH.y + 20, PITCH.bottom - 20);
    }
  }

  function nearestOpponentTo(point, side) {
    let best = null;
    let bestD = Infinity;
    for (const p of team(side).players) {
      if (p.role === 'GK') continue;
      const d = dist2(p.x, p.y, point.x, point.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function nearestOpponentToExcept(point, side, exclude) {
    let best = null;
    let bestD = Infinity;
    for (const p of team(side).players) {
      if (p.role === 'GK' || p === exclude) continue;
      const d = dist2(p.x, p.y, point.x, point.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function steeringTowards(p, tx, ty, speed, dt) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = len(dx, dy);
    if (d < 2) { p.vx = 0; p.vy = 0; return; }
    const nx = dx / d;
    const ny = dy / d;
    const stepSpeed = speed * dt;
    const move = Math.min(stepSpeed, d);
    p.x += nx * move;
    p.y += ny * move;
    p.vx = nx * speed;
    p.vy = ny * speed;
    if (Math.abs(nx) + Math.abs(ny) > 0.01) { p.faceX = nx; p.faceY = ny; }
  }

  function clampPlayerToPitch(p) {
    p.x = clamp(p.x, PITCH.x - 6, PITCH.right + 6);
    p.y = clamp(p.y, PITCH.y - 6, PITCH.bottom + 6);
  }

  // One keeper for both teams: when the ball is in our half it comes off the line
  // and stands between the ball and the goal centre, closing the shoot angle; a
  // fast ball reaching it within reach is parried away; a slow ball it meets is
  // cleared long. `targetX/targetY` is its on-the-line post from homeTargets().
  function updateKeeper(p, side, speed, dt) {
    const goalCentreX = side === SIDE_LEFT ? PITCH.x : PITCH.right;
    const ourHalf = side === SIDE_LEFT ? ball.x < PITCH.cx + 40 : ball.x > PITCH.cx - 40;
    if (ourHalf) {
      const bx = ball.x - goalCentreX;
      const by = ball.y - PITCH.cy;
      const dist = len(bx, by) || 1;
      const out = clamp(128 - dist * 0.17, 24, 128);
      const gx = clamp(goalCentreX + (bx / dist) * out, PITCH.x + 8, PITCH.right - 8);
      const gy = clamp(PITCH.cy + (by / dist) * out, GOAL.top + 10, GOAL.bottom - 10);
      steeringTowards(p, gx, gy, speed * 1.12, dt);
    } else {
      steeringTowards(p, p.targetX, p.targetY, speed, dt);
    }
    clampPlayerToPitch(p);
    const speedBall = len(ball.vx, ball.vy);
    const reach = PLAYER_RADIUS + BALL_RADIUS + 12;
    const near = dist2(p.x, p.y, ball.x, ball.y);
    // A hard shot is only saved on a good reach: the closer it is to the keeper's
    // body and the slower it travels, the likelier the save. A placed, powerful
    // shot beats the keeper; a soft or central one does not. This keeps games
    // winnable while the keeper still earns its saves.
    const saveChance = speedBall > 80
      ? clamp(1.15 - speedBall / 900 - Math.sqrt(near) / 46, 0.08, 0.9)
      : 0;
    if (speedBall > 80 && near < reach * reach && random() < saveChance) {
      const angle = Math.atan2(PITCH.cy + (random() - 0.5) * 160 - p.y, (side === SIDE_LEFT ? 1 : -1) * 240);
      kickBall(p, angle, 0.7, 'pass');
      pushEvent('post', { x: p.x, y: p.y });
    } else if (speedBall <= 80 && near < (PLAYER_RADIUS + BALL_RADIUS + 4) ** 2) {
      const angle = Math.atan2(PITCH.cy + (random() - 0.5) * 120 - p.y, (side === SIDE_LEFT ? 1 : -1) * 220);
      kickBall(p, angle, 0.64, 'pass');
    }
  }

  function aiThink(t, dt) {
    const side = t.side;
    const params = aiParamsFor(side);
    const attack = isAttacking(side);
    homeTargets(side);
    const ballOwner = nearestToBall(side);
    const ownerDistance = dist2(ballOwner.x, ballOwner.y, ball.x, ball.y);
    const onBall = ownerDistance < (PLAYER_RADIUS + BALL_RADIUS + 22) ** 2;
    const goalX = side === SIDE_LEFT ? PITCH.right : PITCH.x;
    const targetGoal = { x: goalX, y: PITCH.cy + (random() - 0.5) * 40 };

    for (const p of t.players) {
      p.think -= dt;
      if (p.think > 0) continue;
      p.think = params.reaction + random() * params.reaction * 0.4;
      p.aiRole = 'hold';
      if (p.role === 'GK') {
        p.aiRole = 'keep';
        continue;
      }
      if (attack) {
        if (p === ballOwner && onBall) {
          p.aiRole = 'carry';
        } else if (p.role === 'FWD') {
          p.aiRole = 'support';
        } else {
          p.aiRole = 'hold';
        }
      } else {
        // Defending: the nearest two players press the ball (the second arriving as
        // cover), the rest keep shape between the ball and our goal. Swarming our
        // own third is what stops a clean run at the keeper.
        const presser = nearestOpponentTo(ball, side);
        const second = nearestOpponentToExcept(ball, side, presser);
        p.aiRole = p === presser ? 'press' : p === second ? 'press2' : 'cover';
      }
    }

    for (const p of t.players) {
      const params2 = aiParamsFor(side);
      const speed = (p.role === 'GK' ? params2.gkSpeed : params2.speed) * (p.stamina > 30 ? 1 : 0.82);
      if (p.role === 'GK') {
        updateKeeper(p, side, speed, dt);
        continue;
      }

      if (p.aiRole === 'press' && onBall === undefined) { /* noop guard */ }

      if (p.role === 'GK') continue;

      if (p.aiRole === 'press') {
        steeringTowards(p, ball.x, ball.y, speed, dt);
        // Tackle: close enough and the cooldown allows, take the ball cleanly. The
        // winner keeps the ball at its feet (not kicked away), so winning it turns
        // into a real attack instead of a scramble.
        if (dist2(p.x, p.y, ball.x, ball.y) < (PLAYER_RADIUS + BALL_RADIUS + 6) ** 2 && p.cooldown <= 0) {
          if (random() < params2.tackle * dt * 2) {
            const takeBall = lerpPoint(p, ball);
            ball.x = takeBall.x;
            ball.y = takeBall.y;
            ball.vx = 0;
            ball.vy = 0;
            ball.lastTouch = side;
            p.cooldown = 0.25;
            if (side === SIDE_RIGHT) state.stats.tackles += 1;
            pushEvent('tackle', { x: p.x, y: p.y });
          }
        }
      } else if (p.aiRole === 'carry') {
        steeringTowards(p, targetGoal.x, targetGoal.y, speed, dt);
        // Shooting is a decision, not a reflex: from inside the last third, and only
        // when the corner away from the keeper is open. This makes the AI shape a
        // move and pass instead of pelting the goal every touch.
        const thirdX = side === SIDE_LEFT ? PITCH.right - 300 : PITCH.x + 300;
        const inThird = side === SIDE_LEFT ? p.x > thirdX : p.x < thirdX;
        const keeperY = t.players[0].y;
        const farPost = keeperY < PITCH.cy ? GOAL.bottom - 20 : GOAL.top + 20;
        if (inThird && p.cooldown <= 0 && random() < 0.9 * dt) {
          const error = (random() - 0.5) * params2.shotError;
          const angle = Math.atan2(farPost + error - p.y, targetGoal.x - p.x);
          const power = 0.5 + random() * 0.3;
          kickBall(p, angle, power, 'shot');
          p.cooldown = 0.9;
        } else if (p.cooldown <= 0 && random() < 4.2 * dt) {
          // Pass to the best teammate ahead, else hold the dribble.
          const mate = bestPassTarget(p, side);
          if (mate) {
            const error = (random() - 0.5) * params2.passError;
            const tx = mate.x + (random() - 0.5) * error;
            const ty = mate.y + (random() - 0.5) * error;
            const angle = Math.atan2(ty - p.y, tx - p.x);
            const power = clamp(len(tx - p.x, ty - p.y) / 330, 0.34, 0.78);
            kickBall(p, angle, power, 'pass');
            p.cooldown = 0.3;
          }
        }
      } else if (p.aiRole === 'press' || p.aiRole === 'cover') {
        if (p.aiRole === 'press') {
          // Second man closes the ball too, arriving a beat behind the first.
          steeringTowards(p, ball.x, ball.y, speed * 0.9, dt);
        } else {
        // Approximate a cover position between the ball and our own goal.
        const gx = side === SIDE_LEFT ? PITCH.x : PITCH.right;
        const tx = p.targetX * 0.55 + (ball.x * 0.3 + gx * 0.15);
        const ty = p.targetY * 0.6 + ball.y * 0.4;
        steeringTowards(p, tx, ty, speed * 0.94, dt);
        }
      } else {
        steeringTowards(p, p.targetX, p.targetY, speed * 0.9, dt);
      }
      clampPlayerToPitch(p);
    }
  }

  function lerpPoint(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = len(dx, dy) || 1;
    const reach = PLAYER_RADIUS + BALL_RADIUS;
    return { x: a.x + (dx / d) * reach, y: a.y + (dy / d) * reach };
  }

  function bestPassTarget(from, side) {
    const t = team(side);
    const dir = t.direction;
    let best = null;
    let bestScore = -Infinity;
    for (const p of t.players) {
      if (p === from || p.role === 'GK') continue;
      const ahead = (p.x - from.x) * dir;
      const d = len(p.x - from.x, p.y - from.y);
      if (d < 60) continue;
      const cover = nearestOpponentTo(p, 1 - side);
      const open = cover ? len(cover.x - p.x, cover.y - p.y) : 200;
      const score = ahead * 0.9 + open * 0.5 - d * 0.18 + (p.role === 'FWD' ? 40 : 0);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  // ---- player input -> motion ---------------------------------------------

  function moveControlledPlayer(dt) {
    const t = team(SIDE_LEFT);
    const p = controlledPlayer();
    const isGK = p.role === 'GK';
    let speed = PLAYER_SPEED * (isGK ? 0.9 : 1);
    if (input.sprint && p.stamina > 1) {
      speed *= 1 + SPRINT_BONUS;
      p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
      p.sprinting = true;
    } else {
      p.sprinting = false;
    }
    p.stamina = Math.min(100, p.stamina + STAMINA_REGEN * dt * (p.sprinting ? 0 : 1));
    const mx = input.moveX;
    const my = input.moveY;
    const m = len(mx, my) || 1;
    p.vx = (mx / m) * speed;
    p.vy = (my / m) * speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (mx || my) { p.faceX = mx / m; p.faceY = my / m; }
    p.x = clamp(p.x, PITCH.x - 6, PITCH.right + 6);
    p.y = clamp(p.y, PITCH.y - 6, PITCH.bottom + 6);
    if (p.cooldown > 0) p.cooldown -= dt;
  }

  // ---- ball possession: dribble nudge & pickup ----------------------------

  function ballDribble(dt) {
    if (state.state !== STATE_PLAY) return;
    if (state.ballLoose > 0) { state.ballLoose -= dt; return; }
    let best = null;
    let bestD = Infinity;
    for (const t of teams) {
      for (const p of t.players) {
        if (p.cooldown > 0) continue;
        const d = dist2(p.x, p.y, ball.x, ball.y);
        if (d < bestD) { bestD = d; best = p; }
      }
    }
    if (!best) return;
    const reach = PLAYER_RADIUS + BALL_RADIUS + DRIBBLE_REACH;
    if (bestD < reach * reach) {
      const bx = ball.x - best.x;
      const by = ball.y - best.y;
      const d = len(bx, by) || 1;
      const targetX = best.x + (bx / d) * (PLAYER_RADIUS + BALL_RADIUS - 2);
      const targetY = best.y + (by / d) * (PLAYER_RADIUS + BALL_RADIUS - 2);
      const pull = 1 - Math.exp(-12 * dt);
      ball.x += (targetX - ball.x) * pull;
      ball.y += (targetY - ball.y) * pull;
      ball.vx *= 0.86;
      ball.vy *= 0.86;
      ball.lastTouch = best.side;
    }
  }

  // ---- collision: shove apart players so they don't stack -----------------

  function separatePlayers() {
    for (let a = 0; a < 2; a += 1) {
      for (const p of teams[a].players) {
        for (const q of teams[1 - a].players) {
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          const d2 = dx * dx + dy * dy;
          const min = PLAYER_RADIUS * 2;
          if (d2 > 0 && d2 < min * min) {
            const d = Math.sqrt(d2);
            const push = (min - d) * 0.5;
            const nx = dx / d;
            const ny = dy / d;
            p.x -= nx * push;
            p.y -= ny * push;
            q.x += nx * push;
            q.y += ny * push;
          }
        }
      }
    }
  }

  // ---- the user's actions on the ball ------------------------------------

  function userKick(dt) {
    const p = controlledPlayer();
    if (p.cooldown > 0) { input.shootHeld = false; input.shootPower = 0; return; }
    const hasBall = dist2(p.x, p.y, ball.x, ball.y) < (PLAYER_RADIUS + BALL_RADIUS + DRIBBLE_REACH + 4) ** 2;
    if (!hasBall) { input.shootHeld = false; input.shootPower = 0; return; }
    const dirAngle = Math.atan2(p.faceY, p.faceX);
    if (input.shootHeld) {
      input.shootPower = Math.min(1, input.shootPower + dt * 1.9);
    }
    if (!input.shootHeld && input.shootPower > 0) {
      // Released: shoot with the charged power.
      const goalX = PITCH.right;
      const aim = Math.atan2(PITCH.cy + (ball.y - PITCH.cy) * 0.1 - p.y, goalX - p.x);
      const blend = (aim + dirAngle + Math.PI) % (Math.PI * 2) - Math.PI;
      const angle = dirAngle * 0.65 + aim * 0.35;
      const power = 0.35 + input.shootPower * 0.62;
      kickBall(p, angle, power, 'shot');
      effects.shot = { x: p.x, y: p.y, power };
      input.shootPower = 0;
    }
    if (input.passPressed) {
      const mate = bestPassTarget(p, SIDE_LEFT);
      if (mate) {
        const angle = Math.atan2(mate.y - p.y, mate.x - p.x);
        const power = clamp(len(mate.x - p.x, mate.y - p.y) / 340, 0.32, 0.72);
        kickBall(p, angle, power, 'pass');
        effects.pass = { x: p.x, y: p.y };
      }
    }
    input.passPressed = false;
  }

  // ---- public API --------------------------------------------------------

  const api = {
    ball,
    teams,
    state,
    effects,
    input,
    controlledPlayer,
    selectNearest,
    autoSwitch,
    resetMatch,
    step,
    describeRestart: () => state.restart,
    formattedClock: () => {
      const whole = Math.max(0, Math.ceil(state.clock));
      const mm = Math.floor(whole / 60);
      const ss = whole % 60;
      return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    },
  };

  function step(dt) {
    events = [];
    effects.pass = null;
    effects.shot = null;
    effects.goalFlash = Math.max(0, effects.goalFlash - dt);
    effects.shake = Math.max(0, effects.shake - dt * 24);
    state.timer = Math.max(0, state.timer - dt);

    if (state.state === STATE_FULLTIME) {
      return events;
    }

    if (state.state === STATE_KICKOFF) {
      // Let the lineup settle, then the taker taps the ball back.
      if (state.timer <= 0) {
        const t = team(state.kickoffSide);
        const taker = state.kickoffTaker ?? nearestToBall(state.kickoffSide);
        const mate = bestPassTarget(taker, state.kickoffSide);
        if (mate) {
          const angle = Math.atan2(mate.y - taker.y, mate.x - taker.x);
          kickBall(taker, angle, 0.28, 'pass');
        } else {
          const angle = state.kickoffSide === SIDE_LEFT ? 0 : Math.PI;
          kickBall(taker, angle, 0.2, 'pass');
        }
        state.state = STATE_PLAY;
        state.selected = 6;
        selectNearest();
      }
      return events;
    }

    if (state.state === STATE_GOAL) {
      if (state.timer <= 0) {
        // Restart from the centre, conceded side kicks off.
        setKickoff(1 - state.celebrateSide);
      }
      return events;
    }

    if (state.state === STATE_RESTART) {
      if (state.timer <= 0) executeRestart();
      return events;
    }

    // STATE_PLAY
    state.clock = Math.max(0, state.clock - dt);

    const lead = state.clock <= 0;
    if (lead) {
      state.state = STATE_FULLTIME;
      state.timer = 0;
      pushEvent('whistle', { kind: 'fulltime' });
      return events;
    }

    moveControlledPlayer(dt);
    aiThink(team(SIDE_RIGHT), dt);
    aiThinkTeammates(dt);
    userKick(dt);
    ballDribble(dt);
    addBallFriction(dt);
    handleGoalPosts();
    if (checkGoal()) return events;
    if (outOfPlay()) return events;

    // Defensive auto-switch when the ball is loose near the opponent.
    if (input.switchPressed) {
      state.switchTimer = 0;
      // Tab cycles to the next-nearest teammate.
      cycleSelection();
    }
    if (ball.lastTouch !== SIDE_LEFT && ball.lastTouch >= 0) {
      const near = nearestToBall(SIDE_LEFT);
      if (dist2(near.x, near.y, ball.x, ball.y) < (PLAYER_RADIUS + BALL_RADIUS + 40) ** 2) {
        state.selected = near.slot;
      }
    }
    input.switchPressed = false;
    return events;
  }

  function cycleSelection() {
    const t = team(SIDE_LEFT);
    const outfield = t.players.filter((p) => p.role !== 'GK');
    const ordered = outfield
      .map((p) => ({ p, d: dist2(p.x, p.y, ball.x, ball.y) }))
      .sort((a, b) => a.d - b.d);
    const currentIndex = ordered.findIndex((o) => o.p.slot === state.selected);
    const next = ordered[(currentIndex + 1) % ordered.length];
    state.selected = next.p.slot;
  }

  // Teammates of the user's side are AI too, but always Pro-level crisp.
  function aiThinkTeammates(dt) {
    const t = team(SIDE_LEFT);
    const p = controlledPlayer();
    const selected = p.slot;
    const attack = isAttacking(SIDE_LEFT);
    homeTargets(SIDE_LEFT);
    for (const mate of t.players) {
      if (mate.slot === selected) continue;
      mate.think -= dt;
      if (mate.role === 'GK') {
        updateKeeper(mate, SIDE_LEFT, TEAMMATE_AI.gkSpeed, dt);
        continue;
      }
      const speed = TEAMMATE_AI.speed * (mate.stamina > 30 ? 1 : 0.85);
      mate.stamina = Math.min(100, mate.stamina + STAMINA_REGEN * 0.7 * dt);
      const onBall = dist2(mate.x, mate.y, ball.x, ball.y) < (PLAYER_RADIUS + BALL_RADIUS + 20) ** 2;
      if (onBall && attack) {
        // A teammate on the ball in the user's team: lay it off or carry.
        steeringTowards(mate, PITCH.right, PITCH.cy + (random() - 0.5) * 60, speed, dt);
        if (mate.cooldown <= 0 && random() < 2.4 * dt) {
          const targetP = bestPassTarget(mate, SIDE_LEFT);
          if (targetP) {
            const angle = Math.atan2(targetP.y - mate.y, targetP.x - mate.x);
            kickBall(mate, angle, clamp(len(targetP.x - mate.x, targetP.y - mate.y) / 340, 0.32, 0.7), 'pass');
            mate.cooldown = 0.4;
          }
        }
      } else {
        steeringTowards(mate, mate.targetX, mate.targetY, speed * (attack ? 0.98 : 0.96), dt);
      }
      if (mate.cooldown > 0) mate.cooldown -= dt;
      clampPlayerToPitch(mate);
    }
    separatePlayers();
  }

  // Place the initial selection.
  resetMatch();
  state.selected = 6;
  selectNearest();

  return api;
}
