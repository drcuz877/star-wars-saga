export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;
  private hum: { osc: OscillatorNode; gain: GainNode } | null = null;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.22;
    if (muted) this.stopHum();
  }

  unlock(): void {
    const ctx = this.ensure();
    if (ctx.state === "suspended") void ctx.resume();
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.22;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private envGain(duration: number, peak = 1): GainNode {
    const ctx = this.ensure();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    g.connect(this.master!);
    return g;
  }

  private tone(freq: number, duration: number, type: OscillatorType, peak = 0.7, slide?: number): void {
    if (this.muted) return;
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), ctx.currentTime + duration);
    osc.connect(this.envGain(duration, peak));
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  private noise(duration: number, peak = 0.5, hp = 400): void {
    if (this.muted) return;
    const ctx = this.ensure();
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = hp;
    src.connect(filter);
    filter.connect(this.envGain(duration, peak));
    src.start();
  }

  ui(): void {
    this.tone(620, 0.08, "triangle", 0.35);
  }

  blaster(): void {
    this.tone(880, 0.09, "square", 0.28, 180);
    this.noise(0.06, 0.18, 900);
  }

  bowcaster(): void {
    this.tone(220, 0.16, "sawtooth", 0.32, 90);
    this.noise(0.1, 0.22, 300);
  }

  saber(): void {
    this.tone(180, 0.12, "sawtooth", 0.22, 420);
    this.noise(0.08, 0.16, 1200);
  }

  clash(): void {
    this.tone(740, 0.1, "square", 0.3, 220);
    this.noise(0.12, 0.28, 1500);
  }

  force(): void {
    this.tone(140, 0.28, "sine", 0.4, 60);
    this.noise(0.22, 0.2, 200);
  }

  explosion(): void {
    this.noise(0.38, 0.55, 80);
    this.tone(90, 0.32, "sawtooth", 0.35, 40);
  }

  r2(): void {
    this.tone(980, 0.07, "square", 0.22);
    this.tone(1320, 0.08, "square", 0.18);
    this.tone(760, 0.09, "triangle", 0.16);
  }

  slice(): void {
    this.tone(540, 0.18, "sine", 0.2, 980);
  }

  tie(): void {
    this.tone(420, 0.45, "sawtooth", 0.18, 180);
    this.tone(860, 0.4, "square", 0.08, 240);
  }

  torpedo(): void {
    this.tone(160, 0.35, "sawtooth", 0.35, 520);
    this.noise(0.2, 0.2, 500);
  }

  alarm(): void {
    this.tone(520, 0.16, "square", 0.2);
    this.tone(390, 0.16, "square", 0.18);
  }

  startHum(): void {
    if (this.muted || this.hum) return;
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = 92;
    gain.gain.value = 0.035;
    osc.connect(gain);
    gain.connect(this.master!);
    osc.start();
    this.hum = { osc, gain };
  }

  stopHum(): void {
    if (!this.hum) return;
    try {
      this.hum.osc.stop();
    } catch {
      /* already stopped */
    }
    this.hum = null;
  }
}

export const audio = new GameAudio();
