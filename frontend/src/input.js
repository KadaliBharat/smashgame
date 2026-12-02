/**
 * Handles keyboard driving controls, forward weapon firing (Space / Enter),
 * nitro boost (Shift), and pause input (Escape).
 */
export class InputController {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onPauseToggle?: () => void, onFpsToggle?: () => void }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.onPauseToggle = options.onPauseToggle || (() => {});
    this.onFpsToggle = options.onFpsToggle || (() => {});

    this.keys = new Set();

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  /**
   * Retained as a safe no-op for callers; forward keyboard shooting does not use pointer lock.
   */
  setPointerLockEnabled(_enabled) {}

  exitPointerLock() {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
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
    const brake = this.keys.has('KeyB');
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const fire =
      this.keys.has('Space') || this.keys.has('Enter') || this.keys.has('NumpadEnter');

    return {
      throttle: (forward ? 1 : 0) - (reverse ? 1 : 0),
      steer: (left ? 1 : 0) - (right ? 1 : 0),
      brake,
      boost,
      fire,
      isPointerLocked: false,
      pointerAimOffset: 0,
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

    if (event.code === 'F3' && !event.repeat) {
      event.preventDefault();
      this.onFpsToggle();
      return;
    }

    this.keys.add(event.code);
  }

  _onKeyUp(event) {
    this.keys.delete(event.code);
  }

  _onBlur() {
    this.keys.clear();
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
