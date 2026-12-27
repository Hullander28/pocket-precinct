// Tiny Web Audio soundscape. Lazily created on the first user gesture.
export class Soundscape {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem('pp_muted') === '1'; } catch { /* ignore */ }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.22;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem('pp_muted', m ? '1' : '0'); } catch { /* ignore */ }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.22, this.ctx.currentTime, 0.02);
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain = 0.5, slideTo?: number, delay = 0) {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain = 0.3, freq = 1800) {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0);
  }

  squelch() { this.noise(0.12, 0.35, 2200); this.tone(900, 0.05, 'square', 0.08); }
  dispatch() { this.squelch(); this.tone(660, 0.09, 'triangle', 0.35, undefined, 0.05); this.tone(990, 0.12, 'triangle', 0.3, undefined, 0.13); }
  siren() { this.tone(620, 0.28, 'sawtooth', 0.12, 920); this.tone(920, 0.26, 'sawtooth', 0.1, 640, 0.26); }
  cash() { this.tone(880, 0.08, 'square', 0.18); this.tone(1320, 0.14, 'square', 0.16, undefined, 0.07); }
  alert() { this.tone(740, 0.12, 'square', 0.22); this.tone(740, 0.12, 'square', 0.22, undefined, 0.18); this.tone(520, 0.16, 'square', 0.2, undefined, 0.36); }
  miss() { this.tone(300, 0.28, 'sawtooth', 0.18, 120); }
  buy() { this.tone(520, 0.08, 'triangle', 0.25); this.tone(780, 0.12, 'triangle', 0.22, undefined, 0.08); }
}
