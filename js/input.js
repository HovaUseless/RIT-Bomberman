export class Input {
  constructor() {
    this.keys = { up: false, down: false, left: false, right: false };
    this.handlers = null;
  }
  bind(handlers) {
    this.handlers = handlers;
    const keyMap = {
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    };
    window.addEventListener('keydown', e => {
      handlers.onAnyKey();
      if (keyMap[e.code]) { this.keys[keyMap[e.code]] = true; e.preventDefault(); }
      if (e.code === 'Space' && !e.repeat) handlers.onBomb();
      if (e.code === 'Enter' && !e.repeat) handlers.onEnter();
      if (e.code === 'KeyP' && !e.repeat) handlers.onPause();
      if (e.code === 'KeyM' && !e.repeat) handlers.onMute();
    });
    window.addEventListener('keyup', e => { if (keyMap[e.code]) this.keys[keyMap[e.code]] = false; });
    window.addEventListener('blur', () => { for (const k in this.keys) this.keys[k] = false; });
  }
}
