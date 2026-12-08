// Drawing only: the world's state and the current screen in, pixels out. The fixed
// 1280x480 world is scaled to fit the window and centred. Every pixel is drawn with
// canvas primitives — striped turf, chalk lines, goals with nets, stands full of
// crowd dots, players as numbered kits with shadows, the ball with a shadow. The
// HUD, menu and final panel are canvas text. No images, no fonts, no network.

import {
  BALL_RADIUS, FINAL, FONT, GOAL, MENU, MONO, PALETTE, PITCH, PLAYER_RADIUS,
  WORLD, difficultyButtonX, insideRect,
} from './config.js';
import { STATE_FULLTIME, STATE_GOAL } from './world.js';

export const SCREEN_MENU = 'menu';
export const SCREEN_PLAY = 'play';
export const SCREEN_FINAL = 'final';

const TEAM_COLORS = [
  { body: '#ef3e4f', dark: '#9d1728', light: '#ff8d98', ring: '#ffd1d7' },
  { body: '#3487ff', dark: '#124aa8', light: '#8fc4ff', ring: '#cfe0ff' },
];

function roundRect(context, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + w, y, x + w, y + h, radius);
  context.arcTo(x + w, y + h, x, y + h, radius);
  context.arcTo(x, y + h, x, y, radius);
  context.arcTo(x, y, x + w, y, radius);
  context.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, dpr: 1 };
  const crowd = [];
  const confetti = [];
  let confettiFor = -1;
  let crowdPhase = 0;

  // A fixed, seeded crowd of dots in the stands, drawn once per frame but stable.
  (function seedCrowd() {
    let s = 12345;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const palette = ['#ef3e4f', '#3487ff', '#ffcf4a', '#f5f9ff', '#ff8d98', '#8fc4ff', '#2ee08a', '#ff7a3d'];
    for (let row = 0; row < 5; row += 1) {
      const y = 16 + row * 14;
      for (let x = 8; x < WORLD.width; x += 11) {
        crowd.push({ x: x + (rnd() - 0.5) * 5, y: y + (rnd() - 0.5) * 6, r: 2 + rnd() * 1.8, color: palette[Math.floor(rnd() * palette.length)], phase: rnd() * Math.PI * 2 });
      }
    }
    // Bottom stand.
    for (let row = 0; row < 2; row += 1) {
      const y = WORLD.height - 26 + row * 12;
      for (let x = 8; x < WORLD.width; x += 12) {
        crowd.push({ x: x + (rnd() - 0.5) * 5, y, r: 2 + rnd() * 1.5, color: palette[Math.floor(rnd() * palette.length)], phase: rnd() * Math.PI * 2 });
      }
    }
  })();

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(320, window.innerWidth);
    const height = Math.max(240, window.innerHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    view.scale = Math.min(canvas.width / WORLD.width, canvas.height / WORLD.height);
    view.x = (canvas.width - WORLD.width * view.scale) / 2;
    view.y = (canvas.height - WORLD.height * view.scale) / 2;
    view.dpr = dpr;
  }

  /** Convert a CSS client point (event.clientX/Y) to logical world coordinates. */
  function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const px = cssX * view.dpr;
    const py = cssY * view.dpr;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function setFont(size, weight, family) {
    context.font = `${weight ? `${weight} ` : ''}${size}px ${family ?? FONT}`;
  }
  function text(value, x, y, size, color, align, weight, family) {
    setFont(size, weight, family);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.fillText(value, x, y);
  }

  function drawBackdrop() {
    const sky = context.createLinearGradient(0, 0, 0, WORLD.height);
    sky.addColorStop(0, '#0b1a2c');
    sky.addColorStop(0.5, '#0a1524');
    sky.addColorStop(1, '#060d18');
    context.fillStyle = sky;
    context.fillRect(0, 0, WORLD.width, WORLD.height);
  }

  function drawStands(time, excitement) {
    // Top stand block.
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, WORLD.width, 84);
    context.fillStyle = PALETTE.standDark;
    context.fillRect(0, 60, WORLD.width, 24);
    // Bottom stand block.
    context.fillStyle = PALETTE.standDark;
    context.fillRect(0, WORLD.height - 40, WORLD.width, 40);
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, WORLD.height - 34, WORLD.width, 10);

    const bounce = Math.sin(time * 6) * (0.6 + excitement * 2.2);
    for (const dot of crowd) {
      const bob = Math.sin(time * 3 + dot.phase) * (0.5 + excitement * 2);
      context.fillStyle = dot.color;
      context.globalAlpha = 0.9;
      context.beginPath();
      context.arc(dot.x, dot.y + bob + (dot.y < 84 ? bounce : -bounce), dot.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Advertising hoarding above the top stand's rail.
    context.fillStyle = '#0f2438';
    context.fillRect(0, 82, WORLD.width, 10);
    for (let x = 0; x < WORLD.width; x += 128) {
      context.fillStyle = x % 256 === 0 ? 'rgba(46,224,138,0.12)' : 'rgba(255,207,74,0.10)';
      context.fillRect(x + 6, 84, 116, 6);
    }
  }

  function drawPitchLines() {
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 2.4;
    context.lineJoin = 'round';
    // Boundary.
    context.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    // Halfway line.
    context.beginPath();
    context.moveTo(PITCH.cx, PITCH.y);
    context.lineTo(PITCH.cx, PITCH.bottom);
    context.stroke();
    // Centre circle and spot.
    context.beginPath();
    context.arc(PITCH.cx, PITCH.cy, 54, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.cx, PITCH.cy, 3, 0, Math.PI * 2);
    context.fill();

    // Penalty boxes and six-yard boxes at each end.
    const boxW = 150;
    const boxH = 214;
    const sixW = 56;
    const sixH = 108;
    context.strokeRect(PITCH.x, PITCH.cy - boxH / 2, boxW, boxH);
    context.strokeRect(PITCH.right - boxW, PITCH.cy - boxH / 2, boxW, boxH);
    context.strokeRect(PITCH.x, PITCH.cy - sixH / 2, sixW, sixH);
    context.strokeRect(PITCH.right - sixW, PITCH.cy - sixH / 2, sixW, sixH);
    // Penalty spots and arcs.
    context.beginPath();
    context.arc(PITCH.x + 100, PITCH.cy, 2.6, 0, Math.PI * 2);
    context.arc(PITCH.right - 100, PITCH.cy, 2.6, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(PITCH.x + 100, PITCH.cy, 54, -Math.PI * 0.32, Math.PI * 0.32);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.right - 100, PITCH.cy, 54, Math.PI * 0.68, Math.PI * 1.32);
    context.stroke();

    // Corner arcs.
    const corners = [[PITCH.x, PITCH.y, 0], [PITCH.right, PITCH.y, Math.PI / 2], [PITCH.right, PITCH.bottom, Math.PI], [PITCH.x, PITCH.bottom, -Math.PI / 2]];
    for (const [cx, cy, start] of corners) {
      context.beginPath();
      context.arc(cx, cy, 10, start, start + Math.PI / 2);
      context.stroke();
    }
  }

  function drawPitch(time) {
    // Two-tone mown stripes across the whole field, running along x.
    const stripes = 11;
    const sw = PITCH.w / stripes;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.stripeA : PALETTE.stripeB;
      context.fillRect(PITCH.x + i * sw, PITCH.y, sw + 0.5, PITCH.h);
    }
    // A subtle vignette to lift the middle.
    const glow = context.createRadialGradient(PITCH.cx, PITCH.cy, 40, PITCH.cx, PITCH.cy, 620);
    glow.addColorStop(0, 'rgba(255,255,255,0.05)');
    glow.addColorStop(1, 'rgba(0,0,0,0.16)');
    context.fillStyle = glow;
    context.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    drawPitchLines();
  }

  function drawGoal(side, time, flash) {
    const left = side === 0;
    const lineX = left ? PITCH.x : PITCH.right;
    const dir = left ? -1 : 1;
    const x0 = lineX;
    const x1 = lineX + dir * GOAL.depth;
    // Net box.
    context.save();
    context.fillStyle = 'rgba(6, 16, 26, 0.72)';
    context.fillRect(Math.min(x0, x1), GOAL.top, GOAL.depth, GOAL.bottom - GOAL.top);
    // Net mesh.
    context.strokeStyle = flash > 0 ? 'rgba(255,220,120,0.85)' : 'rgba(200, 220, 240, 0.32)';
    context.lineWidth = 1;
    for (let gy = GOAL.top + 6; gy < GOAL.bottom; gy += 10) {
      context.beginPath();
      context.moveTo(Math.min(x0, x1) + 2, gy);
      context.lineTo(Math.max(x0, x1) - 2, gy);
      context.stroke();
    }
    for (let gx = Math.min(x0, x1) + 6; gx < Math.max(x0, x1); gx += 9) {
      context.beginPath();
      context.moveTo(gx, GOAL.top + 2);
      context.lineTo(gx, GOAL.bottom - 2);
      context.stroke();
    }
    // Back panel glow on a goal.
    if (flash > 0) {
      context.fillStyle = `rgba(255, 207, 74, ${0.18 * flash})`;
      context.fillRect(Math.min(x0, x1), GOAL.top, GOAL.depth, GOAL.bottom - GOAL.top);
    }
    context.restore();
    // Posts and crossbar drawn last so they sit in front.
    context.strokeStyle = '#f7fbff';
    context.lineWidth = GOAL.post * 1.4;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(lineX, GOAL.top);
    context.lineTo(lineX, GOAL.bottom);
    context.stroke();
    context.fillStyle = '#f7fbff';
    context.beginPath();
    context.arc(lineX, GOAL.top, GOAL.post, 0, Math.PI * 2);
    context.arc(lineX, GOAL.bottom, GOAL.post, 0, Math.PI * 2);
    context.fill();
  }

  function drawShadow(x, y, rx, ry, alpha) {
    context.fillStyle = `rgba(0, 10, 4, ${alpha})`;
    context.beginPath();
    context.ellipse(x + 3, y + ry * 0.9, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
  }

  function drawPlayer(p, selected, time, isAttacking) {
    const colors = TEAM_COLORS[p.side];
    const isGK = p.role === 'GK';
    const body = isGK ? (p.side === 0 ? '#ffbf3f' : '#38e0c8') : colors.body;
    const dark = isGK ? (p.side === 0 ? '#b07d10' : '#1a8f80') : colors.dark;
    const r = PLAYER_RADIUS;
    // Ground shadow.
    drawShadow(p.x, p.y, r * 0.95, r * 0.42, 0.35);

    // Selected-player pulsing gold ring.
    if (selected) {
      const pulse = 1 + Math.sin(time * 6) * 0.08;
      context.strokeStyle = PALETTE.gold;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, r + 6 * pulse, 0, Math.PI * 2);
      context.stroke();
      // Direction chevron ahead of the player.
      const ax = p.faceX || 1;
      const ay = p.faceY || 0;
      const n = Math.hypot(ax, ay) || 1;
      const tipX = p.x + (ax / n) * (r + 16);
      const tipY = p.y + (ay / n) * (r + 16);
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(tipX, tipY);
      context.lineTo(tipX - (ax / n) * 8 - (ay / n) * 5, tipY - (ay / n) * 8 + (ax / n) * 5);
      context.lineTo(tipX - (ax / n) * 8 + (ay / n) * 5, tipY - (ay / n) * 8 - (ax / n) * 5);
      context.closePath();
      context.fill();
    }

    // Body disc with a darker rim for readability at speed.
    const grad = context.createRadialGradient(p.x - r * 0.4, p.y - r * 0.5, 1, p.x, p.y, r);
    grad.addColorStop(0, colors.light ?? body);
    grad.addColorStop(0.55, body);
    grad.addColorStop(1, dark);
    context.fillStyle = grad;
    context.beginPath();
    context.arc(p.x, p.y, r, 0, Math.PI * 2);
    context.fill();
    context.lineWidth = 1.6;
    context.strokeStyle = 'rgba(6, 14, 22, 0.55)';
    context.stroke();

    // Number.
    context.fillStyle = isGK ? '#20130a' : '#ffffff';
    setFont(11, '800', MONO);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(p.number), p.x, p.y + 0.5);
    context.textBaseline = 'alphabetic';

    // Name tag under the disc.
    setFont(9, '700');
    context.fillStyle = 'rgba(6, 14, 22, 0.7)';
    const w = context.measureText(p.name).width + 8;
    roundRect(context, p.x - w / 2, p.y + r + 3, w, 12, 5);
    context.fill();
    context.fillStyle = colors.ring;
    context.textAlign = 'center';
    context.fillText(p.name, p.x, p.y + r + 12);
  }

  function drawBall(ball, time) {
    const r = BALL_RADIUS;
    drawShadow(ball.x, ball.y, r * 1.1, r * 0.5, 0.4);
    // Trail behind a fast ball.
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 160) {
      const tx = ball.x - (ball.vx / speed) * 10;
      const ty = ball.y - (ball.vy / speed) * 10;
      context.fillStyle = 'rgba(245, 249, 255, 0.25)';
      context.beginPath();
      context.arc(tx, ty, r * 0.8, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = '#f8fbff';
    context.beginPath();
    context.arc(ball.x, ball.y, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(20, 34, 52, 0.7)';
    context.lineWidth = 1.1;
    context.stroke();
    // A pentagon of dark patches that rolls with the ball's spin.
    context.fillStyle = '#1d2a3a';
    const spin = ball.spin * 0.4 + time * (speed > 40 ? 0.4 : 0);
    for (let i = 0; i < 5; i += 1) {
      const a = spin + (i / 5) * Math.PI * 2;
      context.beginPath();
      context.arc(ball.x + Math.cos(a) * r * 0.5, ball.y + Math.sin(a) * r * 0.5, r * 0.22, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = '#1d2a3a';
    context.beginPath();
    context.arc(ball.x, ball.y, r * 0.26, 0, Math.PI * 2);
    context.fill();
  }

  // ---- HUD ---------------------------------------------------------------

  function drawHud(world, difficultyLabel, time) {
    const { state, teams } = world;
    // Scoreboard plaque, centred at the top over the stand.
    const boardW = 400;
    const boardH = 52;
    const bx = (WORLD.width - boardW) / 2;
    const by = 10;
    context.fillStyle = PALETTE.panel;
    roundRect(context, bx, by, boardW, boardH, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.stroke();

    // Team names + score.
    const red = teams[0].club;
    const blue = teams[1].club;
    text(red.short, bx + 18, by + 22, 15, red.color, 'left', '800');
    text('vs', WORLD.width / 2 - 0, by + 22, 12, PALETTE.muted, 'center', '700');
    text(blue.short, bx + boardW - 18, by + 22, 15, blue.color, 'right', '800');

    // Score in big digits.
    text(`${teams[0].score}`, WORLD.width / 2 - 30, by + 40, 30, PALETTE.white, 'center', '900', MONO);
    text(`${teams[1].score}`, WORLD.width / 2 + 30, by + 40, 30, PALETTE.white, 'center', '900', MONO);
    text('-', WORLD.width / 2, by + 38, 22, PALETTE.muted, 'center', '800', MONO);

    // Clock on the left wing of the board.
    const clockColor = state.clock <= 15 ? PALETTE.red : PALETTE.gold;
    text(world.formattedClock(), bx - 6, by + 34, 22, clockColor, 'right', '800', MONO);

    // Difficulty on the right wing.
    text(difficultyLabel.toUpperCase(), bx + boardW + 8, by + 22, 12, PALETTE.muted, 'left', '800');
    text('PITCH KINGS', bx + boardW + 8, by + 38, 12, PALETTE.gold, 'left', '800');

    // Active player panel, bottom-left: stamina and power.
    const active = world.controlledPlayer();
    const panelX = 14;
    const panelY = WORLD.height - 62;
    context.fillStyle = PALETTE.panel;
    roundRect(context, panelX, panelY, 244, 50, 9);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.2;
    context.stroke();
    // Colour chip.
    context.fillStyle = TEAM_COLORS[0].body;
    context.beginPath();
    context.arc(panelX + 22, panelY + 25, 12, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#fff';
    setFont(12, '800', MONO);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(active.number), panelX + 22, panelY + 25);
    context.textBaseline = 'alphabetic';

    text(active.name, panelX + 42, panelY + 18, 13, PALETTE.white, 'left', '800');
    // Stamina bar.
    const barX = panelX + 42;
    const barW = 186;
    context.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(context, barX, panelY + 25, barW, 9, 4);
    context.fill();
    const stamina = active.stamina / 100;
    const staminaColor = stamina > 0.5 ? PALETTE.green : stamina > 0.22 ? PALETTE.amber : PALETTE.red;
    context.fillStyle = staminaColor;
    roundRect(context, barX, panelY + 25, Math.max(2, barW * stamina), 9, 4);
    context.fill();
    text('STAMINA', barX + barW, panelY + 45, 8, PALETTE.muted, 'right', '800');
    text('SHIFT', barX, panelY + 45, 8, PALETTE.muted, 'left', '800');

    // Shot power bar, bottom-right, only while charging.
    if (world.input.shootPower > 0.02) {
      const pw = 210;
      const px = WORLD.width - pw - 16;
      const py = WORLD.height - 44;
      context.fillStyle = PALETTE.panel;
      roundRect(context, px - 8, py - 22, pw + 16, 34, 8);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.14)';
      roundRect(context, px, py, pw, 12, 6);
      context.fill();
      const grad = context.createLinearGradient(px, 0, px + pw, 0);
      grad.addColorStop(0, PALETTE.green);
      grad.addColorStop(0.6, PALETTE.gold);
      grad.addColorStop(1, PALETTE.red);
      context.fillStyle = grad;
      roundRect(context, px, py, Math.max(2, pw * world.input.shootPower), 12, 6);
      context.fill();
      text('POWER', px, py - 6, 9, PALETTE.white, 'left', '800');
    }
  }

  // ---- menu --------------------------------------------------------------

  function drawMenu(world, menu, time) {
    drawBackdrop();
    drawStands(time, 0.15);
    drawPitch(time);
    // A demo lineup stands on the pitch behind the menu.
    for (const t of world.teams) {
      for (const p of t.players) drawPlayer(p, false, time, false);
    }
    drawBall(world.ball, time);
    drawGoal(0, time, 0);
    drawGoal(1, time, 0);

    // Dim the field behind the panel.
    context.fillStyle = 'rgba(6, 12, 20, 0.42)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);

    const panel = MENU.panel;
    const grad = context.createLinearGradient(panel.x, panel.y, panel.x, panel.y + panel.h);
    grad.addColorStop(0, 'rgba(13, 24, 38, 0.97)');
    grad.addColorStop(1, 'rgba(8, 16, 27, 0.97)');
    context.fillStyle = grad;
    roundRect(context, panel.x, panel.y, panel.w, panel.h, 18);
    context.fill();
    context.strokeStyle = 'rgba(255, 207, 74, 0.55)';
    context.lineWidth = 2;
    context.stroke();
    // Inner hairline.
    context.strokeStyle = 'rgba(146, 178, 216, 0.18)';
    context.lineWidth = 1;
    roundRect(context, panel.x + 6, panel.y + 6, panel.w - 12, panel.h - 12, 14);
    context.stroke();

    // Crown / star emblem.
    context.fillStyle = PALETTE.gold;
    const cx = WORLD.width / 2;
    const cy = MENU.crownY;
    context.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      const a2 = a + Math.PI / 5;
      const outer = 13;
      const inner = 5.5;
      const x1 = cx + Math.cos(a) * outer;
      const y1 = cy + Math.sin(a) * outer;
      const x2 = cx + Math.cos(a2) * inner;
      const y2 = cy + Math.sin(a2) * inner;
      if (i === 0) context.moveTo(x1, y1); else context.lineTo(x1, y1);
      context.lineTo(x2, y2);
    }
    context.closePath();
    context.fill();

    text('PITCH KINGS', cx, MENU.titleY, 46, PALETTE.white, 'center', '900');
    text('top-down arcade soccer · 7-a-side', cx, MENU.subtitleY, 15, PALETTE.gold, 'center', '700');
    text('CHOOSE YOUR OPPONENT', cx, MENU.labelY, 12, PALETTE.muted, 'center', '800');

    // Difficulty buttons.
    const labels = ['Amateur', 'Pro', 'Legend'];
    for (let i = 0; i < 3; i += 1) {
      const bx = difficultyButtonX(i);
      const by = MENU.diffY;
      const selected = menu.difficulty === i;
      const hover = menu.hoverDifficulty === i;
      context.fillStyle = selected ? 'rgba(255, 207, 74, 0.16)' : hover ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)';
      roundRect(context, bx, by, MENU.diffW, MENU.diffH, 10);
      context.fill();
      context.strokeStyle = selected ? PALETTE.gold : 'rgba(146,178,216,0.3)';
      context.lineWidth = selected ? 2.2 : 1.2;
      context.stroke();
      text(labels[i], bx + MENU.diffW / 2, by + 26, 19, selected ? PALETTE.gold : PALETTE.white, 'center', '800');
      const blurb = i === 0 ? 'easy' : i === 1 ? 'balanced' : 'brutal';
      text(blurb, bx + MENU.diffW / 2, by + 44, 11, PALETTE.muted, 'center', '600');
    }

    // Start button.
    const s = MENU.start;
    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    const sg = context.createLinearGradient(s.x, s.y, s.x, s.y + s.h);
    sg.addColorStop(0, '#2ee08a');
    sg.addColorStop(1, '#0f9c5c');
    context.fillStyle = sg;
    roundRect(context, s.x, s.y, s.w, s.h, 12);
    context.fill();
    context.strokeStyle = `rgba(255, 255, 255, ${0.4 + pulse * 0.4})`;
    context.lineWidth = 2;
    context.stroke();
    text('KICK OFF  ▸', s.x + s.w / 2, s.y + 37, 24, '#04120b', 'center', '900');

    // Controls line.
    text('WASD / arrows move  ·  X pass  ·  Z / Space shoot  ·  Shift sprint  ·  Tab switch', cx, MENU.controlsY, 12, PALETTE.muted, 'center', '600');
    text('First to the whistle at 00:00 wins.  Click a difficulty, then Kick Off.', cx, MENU.footerY, 12, 'rgba(255,207,74,0.8)', 'center', '600');
  }

  // ---- goal celebration overlay -----------------------------------------

  function spawnConfetti(side) {
    const colors = ['#ffcf4a', '#2ee08a', '#f5f9ff', '#ef3e4f', '#3487ff', '#ff8d98'];
    confetti.length = 0;
    let s = 999 + side * 37;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = 0; i < 120; i += 1) {
      confetti.push({
        x: WORLD.width / 2 + (rnd() - 0.5) * 320,
        y: 120 + (rnd() - 0.5) * 40,
        vx: (rnd() - 0.5) * 360,
        vy: -120 - rnd() * 260,
        rot: rnd() * Math.PI,
        vr: (rnd() - 0.5) * 10,
        size: 5 + rnd() * 6,
        color: colors[Math.floor(rnd() * colors.length)],
        life: 1.6 + rnd() * 1.4,
      });
    }
  }

  function updateConfetti(dt) {
    for (let i = confetti.length - 1; i >= 0; i -= 1) {
      const c = confetti[i];
      c.vy += 520 * dt;
      c.vx *= 0.99;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      c.life -= dt;
      if (c.life <= 0 || c.y > WORLD.height + 20) confetti.splice(i, 1);
    }
  }

  function drawConfetti() {
    for (const c of confetti) {
      context.save();
      context.translate(c.x, c.y);
      context.rotate(c.rot);
      context.globalAlpha = Math.min(1, c.life);
      context.fillStyle = c.color;
      context.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function drawGoalBanner(world, time) {
    const side = world.state.celebrateSide;
    if (side < 0) return;
    if (confettiFor !== side) { spawnConfetti(side); confettiFor = side; }
    const club = world.teams[side].club;
    // Soft scrim.
    context.fillStyle = 'rgba(4, 8, 14, 0.34)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    // GOAL! word with a scale-in pop and a glow.
    const pop = Math.min(1, (2.8 - world.state.timer) * 3);
    const scale = 0.6 + 0.4 * pop + Math.sin(time * 12) * 0.01;
    context.save();
    context.translate(WORLD.width / 2, 168);
    context.scale(scale, scale);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    setFont(132, '900');
    context.lineWidth = 12;
    context.strokeStyle = '#06121e';
    context.strokeText('GOAL!', 0, 0);
    const grad = context.createLinearGradient(0, -60, 0, 60);
    grad.addColorStop(0, '#fff6c8');
    grad.addColorStop(0.5, PALETTE.gold);
    grad.addColorStop(1, '#ff8a1f');
    context.fillStyle = grad;
    context.fillText('GOAL!', 0, 0);
    context.restore();
    context.textBaseline = 'alphabetic';
    // Scorer line.
    const scorer = world.state.lastScorer;
    const who = scorer ? `${scorer.name} · #${scorer.number}` : '';
    text(`${club.name}  ${world.teams[0].score} - ${world.teams[1].score}`, WORLD.width / 2, 246, 26, PALETTE.white, 'center', '800');
    if (who) text(who, WORLD.width / 2, 272, 15, PALETTE.gold, 'center', '700');
    drawConfetti();
  }

  // ---- final -------------------------------------------------------------

  function drawFinal(world, menu, time) {
    drawBackdrop();
    drawStands(time, 0.4);
    drawPitch(time);
    for (const t of world.teams) for (const p of t.players) drawPlayer(p, false, time, false);
    drawBall(world.ball, time);
    drawGoal(0, time, 0);
    drawGoal(1, time, 0);
    context.fillStyle = 'rgba(5, 10, 18, 0.55)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);

    const panel = FINAL.panel;
    const grad = context.createLinearGradient(panel.x, panel.y, panel.x, panel.y + panel.h);
    grad.addColorStop(0, 'rgba(13, 24, 38, 0.97)');
    grad.addColorStop(1, 'rgba(7, 14, 24, 0.98)');
    context.fillStyle = grad;
    roundRect(context, panel.x, panel.y, panel.w, panel.h, 18);
    context.fill();
    context.strokeStyle = 'rgba(255,207,74,0.6)';
    context.lineWidth = 2;
    context.stroke();

    const cx = WORLD.width / 2;
    const redScore = world.teams[0].score;
    const blueScore = world.teams[1].score;
    const winner = redScore > blueScore ? 0 : blueScore > redScore ? 1 : -1;
    const headline = winner < 0 ? 'FULL TIME — DRAW' : `FULL TIME — ${world.teams[winner].club.name} WIN`;
    text('FULL TIME', cx, panel.y + 40, 15, PALETTE.gold, 'center', '800');
    text(headline, cx, panel.y + 82, winner < 0 ? 32 : 30, PALETTE.white, 'center', '900');

    // Final score line, big.
    text(`${redScore}`, cx - 64, panel.y + 150, 56, TEAM_COLORS[0].body, 'center', '900', MONO);
    text('-', cx, panel.y + 148, 40, PALETTE.muted, 'center', '800', MONO);
    text(`${blueScore}`, cx + 64, panel.y + 150, 56, TEAM_COLORS[1].body, 'center', '900', MONO);
    text(world.teams[0].club.name, cx - 64, panel.y + 174, 13, PALETTE.muted, 'center', '800');
    text(world.teams[1].club.name, cx + 64, panel.y + 174, 13, PALETTE.muted, 'center', '800');

    // Clock reads 00:00 by the end.
    text(`Match clock  ${world.formattedClock()}`, cx, panel.y + 204, 14, PALETTE.gold, 'center', '800', MONO);

    // Play again button.
    const b = FINAL.button;
    const hover = menu.hoverStart;
    const bg = context.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    bg.addColorStop(0, hover ? '#39f39a' : '#2ee08a');
    bg.addColorStop(1, '#0f9c5c');
    context.fillStyle = bg;
    roundRect(context, b.x, b.y, b.w, b.h, 12);
    context.fill();
    text('PLAY AGAIN  ▸', b.x + b.w / 2, b.y + 35, 20, '#04120b', 'center', '900');
    text('Enter or click to return to the menu', cx, panel.y + panel.h - 16, 12, PALETTE.muted, 'center', '600');
  }

  // ---- public draw -------------------------------------------------------

  function drawFrame(world, screen, menu, time, dt) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#04080f';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.save();
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    if (screen === SCREEN_MENU) {
      drawMenu(world, menu, time);
      context.restore();
      return;
    }
    if (screen === SCREEN_FINAL) {
      drawFinal(world, menu, time);
      context.restore();
      return;
    }

    // Playing.
    drawBackdrop();
    const excitement = world.state.state === STATE_GOAL ? 1 : 0.12;
    drawStands(time, excitement);
    drawPitch(time);
    drawGoal(0, time, world.effects.goalFlash);
    drawGoal(1, time, world.effects.goalFlash);

    // Sort players by y so lower ones overlap higher ones, drawing the ball in its place.
    const drawables = [];
    for (const t of world.teams) for (const p of t.players) drawables.push({ y: p.y, kind: 'player', p });
    drawables.push({ y: world.ball.y, kind: 'ball' });
    drawables.sort((a, b) => a.y - b.y);
    const active = world.controlledPlayer();
    for (const d of drawables) {
      if (d.kind === 'player') drawPlayer(d.p, d.p === active, time, false);
      else drawBall(world.ball, time);
    }

    // Restart banner.
    if (world.state.state === 'restart' && world.state.restart) {
      const label = world.state.restart.kind === 'corner' ? 'CORNER' : world.state.restart.kind === 'goalkick' ? 'GOAL KICK' : 'THROW-IN';
      text(label, WORLD.width / 2, 150, 26, PALETTE.white, 'center', '900');
    }

    drawHud(world, menu.difficultyLabel, time);

    if (world.state.state === STATE_GOAL) {
      updateConfetti(dt);
      drawGoalBanner(world, time);
    } else {
      confettiFor = -1;
      if (confetti.length) updateConfetti(dt);
    }
    context.restore();
  }

  resize();
  window.addEventListener('resize', resize);

  return { drawFrame, toWorld, resize, screenIsMenu: (s) => s === SCREEN_MENU };
}
