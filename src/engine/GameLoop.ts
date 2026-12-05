export interface GameLoopCallbacks {
  /** Called at a fixed 60 Hz timestep (dt = 1/60 seconds) */
  onUpdate: (dt: number, elapsedSec: number) => void;
  /** Called once per animation frame with interpolation factor alpha in [0, 1) */
  onRender: (alpha: number, elapsedSec: number) => void;
}

/**
 * Decoupled fixed-timestep 60 FPS simulation & render loop.
 * Uses an accumulator with frame-delta clamping so physics and animations
 * stay deterministic regardless of monitor refresh rate or tab switching.
 */
export class GameLoop {
  public static readonly FIXED_FPS = 60;
  public static readonly FIXED_DT = 1 / GameLoop.FIXED_FPS;
  private static readonly MAX_FRAME_DELTA = 0.1;

  private readonly callbacks: GameLoopCallbacks;
  private rafId: number | null = null;
  private running = false;
  private paused = false;
  private lastTimestampMs = 0;
  private accumulatorSec = 0;
  private elapsedSec = 0;

  constructor(callbacks: GameLoopCallbacks) {
    this.callbacks = callbacks;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.lastTimestampMs = performance.now();
    this.accumulatorSec = 0;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  public stop(): void {
    this.running = false;
    this.paused = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused && this.running) {
      this.lastTimestampMs = performance.now();
      this.accumulatorSec = 0;
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  private readonly tick = (nowMs: number): void => {
    if (!this.running) return;

    const rawDeltaSec = Math.max(0, (nowMs - this.lastTimestampMs) / 1000);
    this.lastTimestampMs = nowMs;

    if (!this.paused) {
      const clampedDelta = Math.min(rawDeltaSec, GameLoop.MAX_FRAME_DELTA);
      this.accumulatorSec += clampedDelta;

      while (this.accumulatorSec >= GameLoop.FIXED_DT) {
        this.elapsedSec += GameLoop.FIXED_DT;
        this.callbacks.onUpdate(GameLoop.FIXED_DT, this.elapsedSec);
        this.accumulatorSec -= GameLoop.FIXED_DT;
      }

      const alpha = this.accumulatorSec / GameLoop.FIXED_DT;
      this.callbacks.onRender(alpha, this.elapsedSec);
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };
}
