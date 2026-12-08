// Keyboard, pointer and mouse input for Pitch Kings. Held keys build a movement
// vector, and the actions that fire once — pass, switch, start — become flags the
// loop takes once, so a press between frames is never lost or double-counted. The
// mouse reports clicks in logical world pixels so menus can hit-test their buttons.

const MOVE_LEFT = new Set(['ArrowLeft', 'KeyA']);
const MOVE_RIGHT = new Set(['ArrowRight', 'KeyD']);
const MOVE_UP = new Set(['ArrowUp', 'KeyW']);
const MOVE_DOWN = new Set(['ArrowDown', 'KeyS']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const SHOOT = new Set(['KeyZ', 'Space']);
const PASS = new Set(['KeyX']);
const SWITCH = new Set(['Tab', 'KeyC']);
const CONFIRM = new Set(['Enter', 'Space']);
const RESTART = new Set(['KeyR']);

export function createInput(canvas, options) {
  const held = { left: false, right: false, up: false, down: false, sprint: false };
  const once = { pass: false, switch: false, confirm: false, restart: false, pause: false };
  let shootDown = false;
  const pointer = { x: 0, y: 0, clickedAt: -1, clickX: 0, clickY: 0 };
  const toWorld = options.toWorld;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (MOVE_LEFT.has(event.code)) held.left = true;
    else if (MOVE_RIGHT.has(event.code)) held.right = true;
    else if (MOVE_UP.has(event.code)) held.up = true;
    else if (MOVE_DOWN.has(event.code)) held.down = true;
    else if (SPRINT.has(event.code)) held.sprint = true;
    else if (PASS.has(event.code)) once.pass = true;
    else if (SWITCH.has(event.code)) once.switch = true;
    else if (SHOOT.has(event.code)) {
      shootDown = true;
      if (CONFIRM.has(event.code)) once.confirm = true;
    } else if (event.code === 'KeyP' || event.code === 'Escape') once.pause = true;
    else if (event.code === 'Enter') once.confirm = true;
    else if (RESTART.has(event.code)) once.restart = true;
    else return;
    // Stop the page scrolling on arrows and space, and stop Tab moving focus.
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (MOVE_LEFT.has(event.code)) held.left = false;
    else if (MOVE_RIGHT.has(event.code)) held.right = false;
    else if (MOVE_UP.has(event.code)) held.up = false;
    else if (MOVE_DOWN.has(event.code)) held.down = false;
    else if (SPRINT.has(event.code)) held.sprint = false;
    else if (SHOOT.has(event.code)) shootDown = false;
  });

  // A key held while the tab loses focus never sends keyup: release everything.
  window.addEventListener('blur', () => {
    held.left = held.right = held.up = held.down = held.sprint = false;
    shootDown = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = toWorld(event.clientX, event.clientY);
    pointer.x = point.x;
    pointer.y = point.y;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const point = toWorld(event.clientX, event.clientY);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.clickedAt = performance.now();
    pointer.clickX = point.x;
    pointer.clickY = point.y;
    once.confirm = true;
  });

  return {
    /** -1..1 movement vector from held keys. */
    moveX: () => (held.right ? 1 : 0) - (held.left ? 1 : 0),
    moveY: () => (held.down ? 1 : 0) - (held.up ? 1 : 0),
    sprinting: () => held.sprint,
    shootHeld: () => shootDown,
    pass: () => { const v = once.pass; once.pass = false; return v; },
    switchPlayer: () => { const v = once.switch; once.switch = false; return v; },
    confirm: () => { const v = once.confirm; once.confirm = false; return v; },
    paused: () => { const v = once.pause; once.pause = false; return v; },
    restart: () => { const v = once.restart; once.restart = false; return v; },
    pointer,
    /** Take a click if one landed inside `rect` since the last call. */
    consumeClick(rect) {
      if (pointer.clickedAt < 0) return false;
      const hit = pointer.clickX >= rect.x && pointer.clickX <= rect.x + rect.w
        && pointer.clickY >= rect.y && pointer.clickY <= rect.y + rect.h;
      if (hit) { pointer.clickedAt = -1; return true; }
      return false;
    },
    clearClick() { pointer.clickedAt = -1; },
  };
}
