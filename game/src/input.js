// Starfall Survey - keyboard and mouse state.
// Held keys feed the ship physics every frame; pressed keys fire once.
// Mouse clicks set a waypoint in world space (converted by main.js).

export function createInput(canvas) {
  const held = new Set();
  const pressedQueue = [];
  const input = {
    left: false, right: false, up: false, down: false,
    boost: false, brake: false,
    mouseX: 0, mouseY: 0,
    click: null,
    consumePressed() {
      const out = pressedQueue.slice();
      pressedQueue.length = 0;
      return out;
    },
    wasPressed(code) {
      const i = pressedQueue.indexOf(code);
      if (i >= 0) { pressedQueue.splice(i, 1); return true; }
      return false;
    },
    isHeld(code) { return held.has(code); },
    refresh() {
      input.left = held.has('KeyA') || held.has('ArrowLeft');
      input.right = held.has('KeyD') || held.has('ArrowRight');
      input.up = held.has('KeyW') || held.has('ArrowUp');
      input.down = held.has('KeyS') || held.has('ArrowDown');
      input.boost = held.has('ShiftLeft') || held.has('ShiftRight');
      input.brake = held.has('Space');
    },
    // Test and demo hook: synthesize a key press through the same path.
    press(code) { pressedQueue.push(code); },
    hold(code, on) { if (on) held.add(code); else held.delete(code); input.refresh(); },
  };

  const PREVENT = new Set(['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
  window.addEventListener('keydown', (ev) => {
    if (PREVENT.has(ev.code)) ev.preventDefault();
    if (!ev.repeat) pressedQueue.push(ev.code);
    held.add(ev.code);
    input.refresh();
  });
  window.addEventListener('keyup', (ev) => {
    held.delete(ev.code);
    input.refresh();
  });
  window.addEventListener('blur', () => { held.clear(); input.refresh(); });

  canvas.addEventListener('mousemove', (ev) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (ev.clientX - rect.left) / rect.width * canvas.width;
    input.mouseY = (ev.clientY - rect.top) / rect.height * canvas.height;
  });
  const recordClick = (ev) => {
    const rect = canvas.getBoundingClientRect();
    input.click = {
      x: (ev.clientX - rect.left) / rect.width * canvas.width,
      y: (ev.clientY - rect.top) / rect.height * canvas.height,
    };
  };
  canvas.addEventListener('click', recordClick);
  // Pointer events cover trackpads and touch taps the same way.
  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'touch' || ev.pointerType === 'pen') recordClick(ev);
  });

  return input;
}
