export type Action = 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'crouch' | 'prone' | 'jump' | 'interact' | 'flashlight' | 'throw' | 'inventory' | 'map' | 'pause';

export const DEFAULT_BINDINGS: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', crouch: 'ControlLeft', prone: 'KeyZ',
  jump: 'Space', interact: 'KeyE', flashlight: 'KeyF', throw: 'KeyG', inventory: 'Tab', map: 'KeyM', pause: 'Escape',
};
export const ACTION_LABELS: Record<Action, string> = {
  forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', sprint: 'Sprint', crouch: 'Crouch (toggle)', prone: 'Crawl (toggle)',
  jump: 'Jump', interact: 'Use / hide / fire the gun in hand', flashlight: 'Flashlight', throw: 'Throw selected item', inventory: 'Inventory', map: 'Store map', pause: 'Pause',
};

/** Keyboard, mouse (pointer lock with drag-to-look fallback) and touch input. */
export class Input {
  bindings: Record<Action, string> = { ...DEFAULT_BINDINGS };
  private down = new Set<string>();
  private pressed = new Set<string>();
  lookX = 0; lookY = 0;
  locked = false; dragLook = false; private dragging = false;
  // touch state
  touch = false; joyX = 0; joyY = 0; touchSprint = false;
  private touchPressed = new Set<Action>();
  onPauseRequest: () => void = () => {};
  onLockFail: () => void = () => {};
  enabled = false;
  ignoreUnlock = false;

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      if (e.code === this.bindings.pause && !this.locked) this.onPauseRequest();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || (this.dragLook && this.dragging)) { this.lookX += e.movementX; this.lookY += e.movementY; }
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked) this.requestLock();
      else if (e.button === 0) this.pressed.add('Mouse0'); // left click fires the gun in hand
      if (this.dragLook) this.dragging = true;
      e.preventDefault();
    });
    addEventListener('mouseup', () => (this.dragging = false));
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked && this.enabled) { if (this.ignoreUnlock) this.ignoreUnlock = false; else this.onPauseRequest(); }
    });
    document.addEventListener('pointerlockerror', () => { if (!this.dragLook) this.onLockFail(); this.dragLook = true; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  requestLock() {
    if (this.touch) return;
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && typeof r.catch === 'function') r.catch(() => { if (!this.dragLook) this.onLockFail(); this.dragLook = true; });
    } catch { if (!this.dragLook) this.onLockFail(); this.dragLook = true; }
  }
  releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  isDown(a: Action) { return this.down.has(this.bindings[a]) || (a === 'sprint' && this.touchSprint); }
  wasPressed(a: Action) {
    const k = this.bindings[a];
    if (this.touchPressed.has(a)) { this.touchPressed.delete(a); return true; }
    if (this.pressed.has(k)) { this.pressed.delete(k); return true; }
    return false;
  }
  codePressed(code: string) { if (this.pressed.has(code)) { this.pressed.delete(code); return true; } return false; }
  tap(a: Action) { this.touchPressed.add(a); }
  endFrame() { this.pressed.clear(); this.touchPressed.clear(); this.lookX = 0; this.lookY = 0; }
  moveAxes(): [number, number] {
    let x = 0, y = 0;
    if (this.isDown('forward') || this.down.has('ArrowUp')) y += 1;
    if (this.isDown('back') || this.down.has('ArrowDown')) y -= 1;
    if (this.isDown('right')) x += 1;
    if (this.isDown('left')) x -= 1;
    x += this.joyX; y += this.joyY;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return [x, y];
  }
  clear() { this.down.clear(); this.pressed.clear(); this.touchPressed.clear(); this.joyX = this.joyY = 0; this.touchSprint = false; }
}
