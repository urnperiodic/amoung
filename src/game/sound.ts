export type SoundEffect =
  | 'role_reveal'
  | 'kill'
  | 'killed'
  | 'report'
  | 'emergency'
  | 'sabotage'
  | 'door_slam'
  | 'vent'
  | 'task_complete'
  | 'vote'
  | 'tally'
  | 'eject'
  | 'victory'
  | 'defeat'
  | 'click'
  | 'card_ok'
  | 'card_bad'
  | 'laser'
  | 'shapeshift';

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public play(sfx: SoundEffect) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    switch (sfx) {
      case 'click':
        this.tone(ctx, 520, 620, 0.05, 'triangle', 0.1, now);
        break;
      case 'vote':
        this.tone(ctx, 440, 660, 0.09, 'sine', 0.14, now);
        break;
      case 'card_ok':
        this.tone(ctx, 587, 880, 0.12, 'sine', 0.16, now);
        this.tone(ctx, 880, 1174, 0.14, 'sine', 0.15, now + 0.09);
        break;
      case 'card_bad':
        this.tone(ctx, 210, 150, 0.18, 'sawtooth', 0.15, now);
        break;
      case 'laser':
        this.tone(ctx, 980, 220, 0.09, 'sawtooth', 0.1, now);
        break;
      case 'shapeshift':
        // Authentic squishy organic egg-bubble swell + burst pop
        this.tone(ctx, 160, 340, 0.22, 'sine', 0.15, now);
        this.tone(ctx, 240, 140, 0.24, 'triangle', 0.14, now + 0.18);
        this.tone(ctx, 320, 560, 0.22, 'sine', 0.17, now + 0.42);
        this.tone(ctx, 640, 210, 0.18, 'sawtooth', 0.13, now + 0.62);
        break;
      case 'task_complete':
        this.tone(ctx, 523.25, 523.25, 0.1, 'triangle', 0.16, now);
        this.tone(ctx, 659.25, 659.25, 0.1, 'triangle', 0.16, now + 0.09);
        this.tone(ctx, 783.99, 1046.5, 0.24, 'triangle', 0.18, now + 0.18);
        break;
      case 'vent':
        this.tone(ctx, 180, 95, 0.16, 'square', 0.12, now);
        this.tone(ctx, 110, 60, 0.14, 'triangle', 0.14, now + 0.07);
        break;
      case 'door_slam':
        this.tone(ctx, 140, 42, 0.22, 'sawtooth', 0.2, now);
        break;
      case 'kill':
      case 'killed':
        this.tone(ctx, 320, 55, 0.26, 'sawtooth', 0.24, now);
        this.tone(ctx, 160, 40, 0.35, 'square', 0.18, now + 0.08);
        break;
      case 'report':
        this.tone(ctx, 392, 392, 0.14, 'sawtooth', 0.18, now);
        this.tone(ctx, 523.25, 493.88, 0.42, 'sawtooth', 0.2, now + 0.14);
        break;
      case 'emergency':
        for (let i = 0; i < 3; i++) {
          this.tone(ctx, 640, 480, 0.16, 'sawtooth', 0.16, now + i * 0.22);
        }
        break;
      case 'sabotage':
        this.tone(ctx, 420, 280, 0.3, 'sawtooth', 0.18, now);
        this.tone(ctx, 420, 280, 0.3, 'sawtooth', 0.18, now + 0.35);
        break;
      case 'role_reveal':
        this.tone(ctx, 130, 88, 0.9, 'sawtooth', 0.16, now);
        this.tone(ctx, 260, 196, 0.85, 'sine', 0.14, now + 0.1);
        break;
      case 'tally':
        this.tone(ctx, 330, 440, 0.12, 'triangle', 0.14, now);
        this.tone(ctx, 440, 554, 0.18, 'triangle', 0.14, now + 0.12);
        break;
      case 'eject':
        this.tone(ctx, 260, 90, 0.75, 'sine', 0.14, now);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.tone(ctx, f, f, 0.22, 'triangle', 0.16, now + idx * 0.12);
        });
        break;
      case 'defeat':
        [311.13, 277.18, 246.94, 185.0].forEach((f, idx) => {
          this.tone(ctx, f, f * 0.96, 0.28, 'sawtooth', 0.14, now + idx * 0.16);
        });
        break;
    }
  }

  private tone(
    ctx: AudioContext,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    startTime: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (startFreq !== endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
}

export const soundEngine = new SoundEngine();
