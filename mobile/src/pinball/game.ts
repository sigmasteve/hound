import {
  IN_END,
  IN_LAUNCH,
  IN_LEFT_DOWN,
  IN_LEFT_UP,
  IN_NUDGE,
  IN_RIGHT_DOWN,
  IN_RIGHT_UP,
  PB_HZ,
  pbCreate,
  pbResult,
  pbTick,
  type PbEvent,
  type PbInput,
  type PbResult,
  type PbState,
} from './sim';

// A ball being played (0353): the table's rules (sim.ts) run at 120 ticks a
// second against the clock, and every input is written down with the tick
// it happened on, which is what the server replays. The 3D world calls
// advance() every frame and draws `state`; the screen hears the events
// (for sounds and words) and the end.

const MAX_TICKS_A_FRAME = 12;

export class PinballGame {
  state: PbState;
  readonly inputs: PbInput[] = [];
  private pending: PbInput[] = [];
  private acc = 0;
  paused = false;
  onEvents?: (events: PbEvent[], s: PbState) => void;
  onOver?: (result: PbResult, inputs: PbInput[]) => void;
  private ended = false;
  // 0354: how fast the table plays against the clock (0.75 = three quarters
  // of real time). Only how many ticks a second: the rules are the same.
  private speed: number;

  constructor(opts: { seed: number; saves: number; nudges: number; speed?: number }) {
    this.state = pbCreate(opts);
    this.speed = Math.min(1, Math.max(0.3, opts.speed ?? 1));
  }

  private push(code: number, value?: number) {
    if (this.state.over || this.paused) return;
    const inp: PbInput = value == null ? [this.state.tick, code] : [this.state.tick, code, value];
    this.pending.push(inp);
    this.inputs.push(inp);
  }

  flipper(side: 'left' | 'right', down: boolean) {
    if (side === 'left') this.push(down ? IN_LEFT_DOWN : IN_LEFT_UP);
    else this.push(down ? IN_RIGHT_DOWN : IN_RIGHT_UP);
  }
  launch(power: number) {
    this.push(IN_LAUNCH, Math.max(0, Math.min(100, Math.round(power))));
  }
  nudge(dir: -1 | 1) {
    this.push(IN_NUDGE, dir);
  }
  end() {
    const wasPaused = this.paused;
    this.paused = false;
    this.push(IN_END);
    this.paused = wasPaused;
    // Play the end through now, paused or not.
    this.tick();
  }

  // Is a ball waiting in the shooter lane?
  ballInLane(): boolean {
    return this.state.balls.some((b) => b.mode === 'play' && b.x > 18.6 && b.y < 3.2 && Math.abs(b.vy) < 5);
  }

  private tick() {
    const now = this.pending;
    this.pending = [];
    pbTick(this.state, now);
    if (this.state.events.length) this.onEvents?.(this.state.events.slice(), this.state);
    if (this.state.over && !this.ended) {
      this.ended = true;
      this.onOver?.(pbResult(this.state), this.inputs.slice());
    }
  }

  advance(dt: number) {
    if (this.paused || this.state.over) return;
    this.acc += Math.min(dt, 0.1) * this.speed;
    let n = 0;
    while (this.acc >= 1 / PB_HZ && n < MAX_TICKS_A_FRAME && !this.state.over) {
      this.acc -= 1 / PB_HZ;
      this.tick();
      n++;
    }
    // A slow frame plays slower rather than skipping ahead.
    if (n === MAX_TICKS_A_FRAME) this.acc = 0;
  }
}
