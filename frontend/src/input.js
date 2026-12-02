/**
 * Handles keyboard driving controls, mouse turret aiming, firing, and pause input.
 */
export class InputController {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onPauseToggle?: () => void, pointerLockEnabled?: boolean }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.onPauseToggle = options.onPauseToggle || (() => {});
    this.pointerLockEnabled = Boolean(options.pointerLockEnabled);

    this.keys = new Set();
    this.mouseNdc = { x: 0, y: 0 };
    this.fireDown = false;
    this.pointerAimOffset = 0;
    this.isPointerLocked = false;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onMouseUp = this._onMouseUp.bind(this);
    this._onPointerLockChange = this._onPointerLockChange.bind(this);
    this._onBlur = this._onBlur.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    canvas.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
  }

  /**
   * Enables or disables optional Pointer Lock aiming mode.
   * @param {boolean} enabled
   */
  setPointerLockEnabled(enabled) {
    this.pointerLockEnabled = Boolean(enabled);
    if (!this.pointerLockEnabled && document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  requestPointerLockIfEnabled() {
    if (this.pointerLockEnabled && document.pointerLockElement !== this.canvas) {
      this.canvas.requestPointerLock?.();
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  /**
   * Returns normalized driving and combat input state for the current frame.
   */
  getControlState() {
    const forward = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const reverse = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const brake = this.keys.has('Space');
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    return {
      throttle: (forward ? 1 : 0) - (reverse ? 1 : 0),
      steer: (left ? 1 : 0) - (right ? 1 : 0),
      brake,
      boost,
      fire: this.fireDown,
      mouseNdc: { ...this.mouseNdc },
      pointerAimOffset: this.pointerAimOffset,
      isPointerLocked: this.isPointerLocked,
    };
  }

  _onKeyDown(event) {
    if (
      event.code === 'Space' ||
      event.code === 'ArrowUp' ||
      event.code === 'ArrowDown' ||
      event.code === 'ArrowLeft' ||
      event.code === 'ArrowRight'
    ) {
      event.preventDefault();
    }

    if (event.code === 'Escape' && !event.repeat) {
      this.onPauseToggle();
      return;
    }

    this.keys.add(event.code);
  }

  _onKeyUp(event) {
    this.keys.delete(event.code);
  }

  _onMouseMove(event) {
    if (this.isPointerLocked) {
      this.pointerAimOffset -= event.movementX * 0.004;
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.mouseNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  _onMouseDown(event) {
    if (event.button === 0) {
      this.fireDown = true;
      this.requestPointerLockIfEnabled();
    }
  }

  _onMouseUp(event) {
    if (event.button === 0) {
      this.fireDown = false;
    }
  }

  _onPointerLockChange() {
    this.isPointerLocked = document.pointerLockElement === this.canvas;
  }

  _onBlur() {
    this.keys.clear();
    this.fireDown = false;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.canvas.removeEventListener('mousemove', this._onMouseMove);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
  }
}
