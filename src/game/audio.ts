import { SimEvent, Skill } from './types';

const SCALE_HZ = [523.25, 587.33, 659.25, 739.99, 783.99, 880.0, 987.77, 1046.5, 1174.66];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private lastCrateMs = 0;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let s = 0x13572468;
      for (let i = 0; i < len; i++) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        data[i] = (s / 0xffffffff) * 2 - 1;
      }
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, freq), t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, filterFreq: number, q: number, gainPeak: number, delay = 0): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.setValueAtTime(q, t0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.015);
  }

  playClick(): void {
    this.tone(1140, 740, 0.028, 'triangle', 0.038);
  }

  playQaComplete(allPassed: boolean): void {
    if (allPassed) {
      this.tone(587.33, 587.33, 0.1, 'triangle', 0.055, 0);
      this.tone(880, 880, 0.13, 'triangle', 0.055, 0.06);
      this.tone(1174.66, 1174.66, 0.2, 'sine', 0.05, 0.12);
    } else {
      this.tone(290, 200, 0.16, 'sawtooth', 0.045, 0);
      this.tone(195, 135, 0.22, 'sawtooth', 0.045, 0.1);
    }
  }

  handleEvents(events: SimEvent[], volumeScale = 1, styleRank = 0): void {
    if (!this.ready() || volumeScale <= 0) return;
    const v = Math.min(1, volumeScale);
    const rankPitch = [1, 1.059, 1.122, 1.189, 1.26, 1.335, 1.414][Math.max(0, Math.min(6, styleRank))];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'jump':
          if (ev.kind === 'wall') {
            this.tone(290, 620, 0.085, 'triangle', 0.068 * v);
            this.noise(0.04, 1800, 2.0, 0.04 * v);
          } else if (ev.kind === 'coyote') {
            this.tone(260, 580, 0.09, 'triangle', 0.07 * v);
            this.tone(987.77, 1318.5, 0.07, 'sine', 0.032 * v, 0.02);
          } else {
            this.tone(225, 480, 0.08, 'triangle', 0.062 * v);
          }
          break;

        case 'land':
          this.tone(135, 58, 0.065, 'sine', Math.min(0.085, 0.03 + ev.impact * 0.06) * v);
          this.noise(0.045, 750, 1.4, Math.min(0.055, 0.02 + ev.impact * 0.04) * v);
          break;

        case 'dash':
          this.noise(0.095, 2100, 1.3, 0.09 * v);
          this.tone(420, 145, 0.085, 'sawtooth', 0.048 * v);
          break;

        case 'slash': {
          const stepMul = 1 + ev.comboStep * 0.07;
          if (ev.skill === Skill.Stab) {
            // Needle: crisp high-velocity metallic thrust
            this.noise(0.042, 3600, 2.4, 0.068 * v);
            this.tone((ev.dir === 1 ? 1080 : 940) * stepMul, 1540 * stepMul, 0.048, 'triangle', 0.055 * v);
          } else if (ev.skill === Skill.Slash) {
            // The Needle cuts a wider arc during Slash
            this.noise(0.085, 2150, 1.4, 0.078 * v);
            this.tone(360 * stepMul, 1120 * stepMul, 0.078, 'sine', 0.055 * v);
            this.tone(1680, 920, 0.032, 'triangle', 0.045 * v, 0.04);
          } else if (ev.skill === Skill.Swing) {
            this.noise(0.075, 3500, 1.5, 0.05 * v);
            this.tone(460, 1460, 0.10, 'sine', 0.055 * v);
            this.tone(1250, 820, 0.13, 'triangle', 0.035 * v, 0.075);
          }
          break;
        }

        case 'skill_link':
          this.tone(880, 1320, 0.09, 'sine', 0.042 * v);
          this.tone(1320, 1760, 0.12, 'sine', 0.032 * v, 0.045);
          break;

        case 'pogo':
          this.tone(460, 920, 0.085, 'triangle', 0.075 * v);
          this.tone(1174.66, 1567.98, 0.08, 'sine', 0.048 * v, 0.015);
          break;

        case 'parry':
          this.tone(1480, 1980, 0.09, 'triangle', 0.085 * v);
          this.noise(0.05, 3800, 2.2, 0.06 * v);
          break;

        case 'bind_start':
          this.tone(392, 587.33, 0.22, 'sine', 0.055 * v);
          break;

        case 'bind_heal':
          this.tone(587.33, 587.33, 0.14, 'triangle', 0.072 * v, 0);
          this.tone(880, 880, 0.18, 'sine', 0.065 * v, 0.05);
          this.tone(1174.66, 1318.51, 0.24, 'sine', 0.058 * v, 0.1);
          break;

        case 'spring':
          this.tone(190, 820, 0.16, 'triangle', 0.085 * v);
          this.tone(380, 1080, 0.14, 'sine', 0.045 * v, 0.02);
          break;

        case 'crate_hit': {
          const now = performance.now();
          if (now - this.lastCrateMs > 38) {
            this.lastCrateMs = now;
            const amp = Math.min(1, 0.35 + ev.speed / 12);
            this.tone(185, 78, 0.075, 'square', 0.042 * amp * v);
            this.noise(0.055, 1100, 1.8, 0.065 * amp * v);
          }
          break;
        }

        case 'crumble_start':
          this.noise(0.06, 1300, 2.4, 0.035 * v);
          break;

        case 'crumble_break':
          this.noise(0.14, 650, 1.0, 0.08 * v);
          this.tone(150, 62, 0.12, 'triangle', 0.06 * v);
          break;

        case 'bloom':
          for (const [n, f] of [523.25, 659.25, 783.99, 1046.5].entries()) {
            this.tone(f, f, 0.22, 'sine', 0.06 * v, n * 0.075);
          }
          break;
        case 'shard': {
          const idx = Math.min(SCALE_HZ.length - 1, Math.max(0, ev.multiplier - 1));
          const f = SCALE_HZ[idx];
          this.tone(f, f * 1.015, 0.12, 'triangle', 0.068 * v);
          if (ev.isCrystal) {
            this.tone(f * 1.5, f * 2, 0.18, 'sine', 0.055 * v, 0.03);
          }
          break;
        }

        case 'drone_kill':
          this.noise(0.11, 2300, 1.2, 0.095 * v);
          this.tone((ev.method === 'crate' ? 320 : 260) * rankPitch, 95, 0.11, 'sawtooth', 0.058 * v);
          this.tone(783.99 * rankPitch, 1046.5 * rankPitch, 0.14, 'triangle', 0.065 * v, 0.018);
          break;

        case 'enemy_hit': {
          const stepBoost = 1 + ev.comboStep * 0.06;
          if (ev.skill === Skill.Stab) {
            this.noise(0.04, 3100, 2.0, 0.052 * v);
            this.tone(780 * rankPitch * stepBoost, 1180 * rankPitch, 0.055, 'triangle', 0.05 * v);
          } else if (ev.skill === Skill.Slash) {
            this.noise(0.06, 1950, 1.5, 0.065 * v);
            this.tone(520 * rankPitch * stepBoost, 340 * rankPitch, 0.075, 'sawtooth', 0.046 * v);
          } else if (ev.skill === Skill.Swing) {
            this.tone(890, 1540, 0.075, 'triangle', 0.05 * v);
            this.noise(0.04, 2800, 1.5, 0.055 * v);
          }
          break;
        }

        case 'silk_release':
          this.tone(1220, 690, 0.08, 'sine', 0.04 * v);
          break;

        case 'skill_swap':
          this.tone(520, [760, 520, 980, 660][ev.skill], 0.07, 'triangle', 0.05 * v);
          break;

        case 'style_rank':
          this.tone(523.25 * rankPitch, 1046.5 * rankPitch, 0.16, 'triangle', 0.07 * v);
          this.tone(783.99 * rankPitch, 1567.98 * rankPitch, 0.2, 'sine', 0.045 * v, 0.05);
          break;

        case 'poise_break':
          this.noise(0.12, 720, 0.8, 0.11 * v);
          this.tone(150, 48, 0.18, 'sawtooth', 0.08 * v);
          break;

        case 'boss_hit':
          this.noise(0.14, 1500, 1.0, 0.115 * v);
          this.tone((ev.dmg >= 2 ? 220 : 280) * rankPitch, 62, 0.17, 'sawtooth', 0.088 * v);
          this.tone(659.25 * rankPitch, (ev.dmg >= 2 ? 1174.66 : 987.77) * rankPitch, 0.16, 'triangle', 0.072 * v, 0.02);
          break;

        case 'boss_slam':
          this.noise(0.18, 420, 0.9, 0.125 * v);
          this.tone(125, 34, 0.22, 'sine', 0.12 * v);
          break;

        case 'boss_charge':
          this.tone(110, 260, 0.14, 'sawtooth', 0.072 * v);
          this.noise(0.09, 900, 1.5, 0.065 * v);
          break;

        case 'boss_fire':
          this.tone(540, 190, 0.095, 'square', 0.05 * v);
          break;

        case 'boss_phase':
          this.tone(196, 293.66, 0.18, 'sawtooth', 0.07 * v, 0);
          this.tone(293.66, 392.0, 0.22, 'sawtooth', 0.07 * v, 0.11);
          break;

        case 'boss_defeat':
          this.noise(0.32, 720, 0.7, 0.14 * v);
          this.tone(160, 38, 0.34, 'sawtooth', 0.11 * v, 0);
          this.tone(523.25, 523.25, 0.16, 'triangle', 0.08 * v, 0.12);
          this.tone(659.25, 659.25, 0.16, 'triangle', 0.08 * v, 0.2);
          this.tone(783.99, 783.99, 0.2, 'triangle', 0.08 * v, 0.28);
          this.tone(1046.5, 1046.5, 0.38, 'sine', 0.09 * v, 0.36);
          break;

        case 'checkpoint':
          this.tone(523.25, 523.25, 0.12, 'triangle', 0.06 * v, 0);
          this.tone(659.25, 659.25, 0.12, 'triangle', 0.06 * v, 0.065);
          this.tone(1046.5, 1046.5, 0.22, 'sine', 0.065 * v, 0.13);
          break;

        case 'clutch': {
          const hi = ev.moment.intensity >= 3 ? 1318.5 : 1174.66;
          this.tone(880, hi, 0.12, 'triangle', 0.058 * v, 0);
          this.tone(hi, hi * 1.02, 0.18, 'sine', 0.045 * v, 0.045);
          break;
        }

        case 'player_hit':
          this.noise(0.18, 620, 0.8, 0.13 * v);
          this.tone(175, 50, 0.24, 'sawtooth', 0.11 * v);
          break;

        case 'respawn':
          this.tone(330, 660, 0.14, 'sine', 0.055 * v);
          break;

        case 'victory':
          this.tone(523.25, 523.25, 0.14, 'triangle', 0.075 * v, 0);
          this.tone(659.25, 659.25, 0.14, 'triangle', 0.075 * v, 0.08);
          this.tone(783.99, 783.99, 0.16, 'triangle', 0.075 * v, 0.16);
          this.tone(1046.5, 1046.5, 0.36, 'triangle', 0.085 * v, 0.24);
          break;

        case 'game_over':
          this.tone(261.63, 196.0, 0.22, 'triangle', 0.08 * v, 0);
          this.tone(196.0, 130.81, 0.32, 'sawtooth', 0.065 * v, 0.14);
          break;
      }
    }
  }
}

export const soundEngine = new SoundEngine();
