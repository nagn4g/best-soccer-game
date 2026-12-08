// Every tuning number, colour and fixed layout rectangle for Pitch Kings.
// The simulation works in a fixed 1280x480 logical world; the renderer scales it
// to the window, so no rule in world.js depends on the display size.

export const WORLD = { width: 1280, height: 480 };

/** The playing surface, in logical pixels. Goal mouths sit on the left and right lines. */
export const PITCH = {
  x: 96,
  y: 92,
  w: 1088,
  h: 356,
  right: 1184,
  bottom: 448,
  cx: 640,
  cy: 270,
};

/** Goal mouth half-height, net depth and post radius. */
export const GOAL = {
  top: PITCH.cy - 78,
  bottom: PITCH.cy + 78,
  depth: 44,
  post: 5,
};

export const STEP = 1 / 60;
export const MATCH_SECONDS = 120;
export const KICKOFF_TIME = 0.9;
export const GOAL_TIME = 2.8;
export const RESTART_TIME = 0.75;

export const PLAYER_RADIUS = 11.5;
export const PLAYER_SPEED = 220;
export const SPRINT_BONUS = 0.42;
export const STAMINA_DRAIN = 30;
export const STAMINA_REGEN = 15;

export const BALL_RADIUS = 7;
export const BALL_FRICTION = 1.12;
export const BALL_MAX_SPEED = 780;
export const DRIBBLE_REACH = 19;

/** One 7-a-side shape: keeper, three defenders, two midfielders, one striker. */
export const FORMATION = [
  { role: 'GK', fx: 0.045, fy: 0.5 },
  { role: 'DEF', fx: 0.24, fy: 0.2 },
  { role: 'DEF', fx: 0.2, fy: 0.5 },
  { role: 'DEF', fx: 0.24, fy: 0.8 },
  { role: 'MID', fx: 0.46, fy: 0.3 },
  { role: 'MID', fx: 0.46, fy: 0.7 },
  { role: 'FWD', fx: 0.68, fy: 0.5 },
];

/**
 * Opponent difficulty. speed and gkSpeed are px/s; reaction is the seconds between
 * AI decisions; passError and shotError are pixel aim errors; tackle is steal
 * attempts per second at close range. Your own AI teammates always play at the
 * Pro level so a harder opponent never means a broken team around you.
 */
export const DIFFICULTIES = [
  { key: 'amateur', label: 'Amateur', blurb: 'Relaxed AI, loose passes', speed: 176, gkSpeed: 142, reaction: 0.42, passError: 56, shotError: 74, tackle: 1.0 },
  { key: 'pro', label: 'Pro', blurb: 'Balanced press and passing', speed: 204, gkSpeed: 172, reaction: 0.24, passError: 26, shotError: 34, tackle: 2.0 },
  { key: 'legend', label: 'Legend', blurb: 'Fast, sharp, relentless', speed: 228, gkSpeed: 204, reaction: 0.1, passError: 9, shotError: 12, tackle: 3.4 },
];

export const TEAMMATE_AI = { speed: 204, gkSpeed: 170, reaction: 0.24, passError: 28, shotError: 38, tackle: 1.8 };

export const TEAMS = [
  {
    name: 'RED COMETS',
    short: 'RED',
    color: '#ef3e4f',
    dark: '#9d1728',
    light: '#ff8d98',
    gk: '#ffbf3f',
    dir: 1,
    names: ['Ivo', 'Rusk', 'Kael', 'Milo', 'Taro', 'Juno', 'Sable'],
  },
  {
    name: 'BLUE WOLVES',
    short: 'BLUE',
    color: '#3487ff',
    dark: '#124aa8',
    light: '#8fc4ff',
    gk: '#38e0c8',
    dir: -1,
    names: ['Nyx', 'Bram', 'Oren', 'Kito', 'Vex', 'Lune', 'Faro'],
  },
];

export const PALETTE = {
  night: '#08111c',
  stand: '#111c2c',
  standDark: '#0b1420',
  rail: '#2a3a52',
  stripeA: '#207a3d',
  stripeB: '#1b6c36',
  line: 'rgba(244, 255, 246, 0.88)',
  lineSoft: 'rgba(244, 255, 246, 0.35)',
  grassEdge: '#14572b',
  gold: '#ffcf4a',
  goldDeep: '#e0a400',
  white: '#f5f9ff',
  ink: '#08111c',
  muted: 'rgba(224, 235, 250, 0.62)',
  panel: 'rgba(9, 17, 28, 0.88)',
  panelEdge: 'rgba(146, 178, 216, 0.28)',
  green: '#2ee08a',
  greenDark: '#0f9c5c',
  red: '#ff4d5e',
  amber: '#ffb020',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Share these rectangles between the renderer and the mouse hit tests. */
export const MENU = {
  panel: { x: 330, y: 38, w: 620, h: 404 },
  crownY: 70,
  titleY: 128,
  subtitleY: 160,
  labelY: 196,
  diffY: 210,
  diffW: 168,
  diffH: 56,
  diffGap: 12,
  start: { x: 503, y: 292, w: 274, h: 58 },
  controlsY: 388,
  footerY: 418,
};

export const FINAL = {
  panel: { x: 340, y: 76, w: 600, h: 328 },
  button: { x: 505, y: 300, w: 270, h: 56 },
};

/** The x of each difficulty button, left to right. */
export function difficultyButtonX(index) {
  const total = 3 * MENU.diffW + 2 * MENU.diffGap;
  return (WORLD.width - total) / 2 + index * (MENU.diffW + MENU.diffGap);
}

/** Is the point inside a {x,y,w,h} rectangle? */
export function insideRect(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
