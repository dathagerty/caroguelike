/** Everything is synthesised, so there are no sound files to load. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine!: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode };
  private scrape!: { f: BiquadFilterNode; g: GainNode };
  private wind!: GainNode;
  private noise!: AudioBuffer;
  private horn: OscillatorNode[] = [];
  muted = false;
  private rpm = 0.2;

  /** Browsers only allow audio after a gesture. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const f = c.createBiquadFilter(), g = c.createGain(), a = c.createOscillator(), b = c.createOscillator();
    f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 3; g.gain.value = 0;
    a.type = 'sawtooth'; b.type = 'square'; b.detune.value = 9;
    a.connect(f); b.connect(f); f.connect(g); g.connect(this.master); a.start(); b.start();
    this.engine = { a, b, f, g };
    const s = this.loop('bandpass', 900, 0.7);
    this.scrape = s;
    const w = this.loop('lowpass', 380, 0.6);
    w.g.gain.value = 0.05;
    this.wind = w.g;
  }

  private loop(type: BiquadFilterType, freq: number, q: number) {
    const c = this.ctx!, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    return { f, g };
  }

  setMuted(m: boolean) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.03); }

  drive(speed: number, throttle: number, spin: number, slide: number, on: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, e = this.engine;
    // Three gears' worth of sawtooth
    const gear = speed < 6 ? 6 : speed < 12 ? 12 : 20;
    const target = Math.min(1, 0.18 + (speed / gear) * 0.55 + spin * 0.35 + throttle * 0.1);
    this.rpm += (target - this.rpm) * 0.12;
    const hz = 26 + this.rpm * 88;
    e.a.frequency.setTargetAtTime(hz, t, 0.02); e.b.frequency.setTargetAtTime(hz / 2, t, 0.02);
    e.f.frequency.setTargetAtTime(170 + this.rpm * 700 + throttle * 420, t, 0.03);
    e.g.gain.setTargetAtTime(on ? 0.09 + throttle * 0.09 : 0, t, 0.05);
    this.scrape.g.gain.setTargetAtTime(on ? Math.min(0.42, slide * 0.42) : 0, t, 0.05);
    this.scrape.f.frequency.setTargetAtTime(600 + speed * 60, t, 0.05);
    this.wind.gain.setTargetAtTime(on ? 0.05 + speed * 0.006 : 0.05, t, 0.2);
  }

  private hit(freq: number, len: number, vol: number, type: BiquadFilterType = 'lowpass') {
    if (!this.ctx) return;
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    src.buffer = this.noise; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + len);
  }
  private tone(freq: number, len: number, vol: number, type: OscillatorType = 'triangle', delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len + 0.02);
  }

  ratchet() { for (let i = 0; i < 4; i++) this.tone(1500 + i * 130, 0.02, 0.09, 'square', i * 0.022); }
  thud(k: number) { this.hit(240, 0.25, Math.min(0.9, 0.25 + k * 0.07)); }
  cart() { this.hit(3200, 0.22, 0.3, 'bandpass'); [2100, 2830, 3710].forEach((f, i) => this.tone(f, 0.25, 0.05, 'triangle', i * 0.02)); }
  tap() { this.tone(880, 0.5, 0.16, 'sine'); }
  bank(mult: number) { [523, 659, 784].forEach((f, i) => this.tone(f * (1 + Math.min(mult, 6) * 0.03), 0.18, 0.1, 'triangle', i * 0.05)); }
  trick() { [784, 1175].forEach((f, i) => this.tone(f, 0.16, 0.11, 'square', i * 0.06)); }
  lost() { [330, 247].forEach((f, i) => this.tone(f, 0.22, 0.12, 'triangle', i * 0.1)); }
  quota() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 0.13, 'triangle', i * 0.08)); }
  beep() { this.tone(1320, 0.09, 0.14, 'square'); }
  crash() {
    this.hit(180, 0.9, 1.6); this.hit(2600, 0.6, 0.7, 'bandpass'); this.hit(5200, 1.1, 0.35, 'highpass');
    [180, 242, 391].forEach((f) => this.tone(f, 2.4, 0.22, 'sine'));
    if (!this.ctx) return;
    // The horn is stuck.
    const g = this.ctx.createGain(), t = this.ctx.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.5);
    g.connect(this.master);
    this.horn = [349, 440].map((f) => { const o = this.ctx!.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(g); o.start(t + 0.4); return o; });
  }
  hornOff() { this.horn.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }); this.horn = []; }
  ring() { for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) this.tone(i % 2 ? 960 : 770, 0.05, 0.12, 'square', k * 1.1 + i * 0.05); }
  /** Muffled parent noises, one blip per few letters. */
  talk(who: 'mom' | 'dad') { this.tone((who === 'mom' ? 300 : 135) * (0.9 + Math.random() * 0.25), 0.05, 0.1, who === 'mom' ? 'triangle' : 'sawtooth'); }
}
