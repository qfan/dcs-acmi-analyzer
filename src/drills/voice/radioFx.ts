/**
 * Radio feel for voices that can't be filtered (browser TTS): a squelch burst when the call starts,
 * a faint band-passed hiss under it, and a click-and-burst when it ends. Providers whose audio goes
 * through Web Audio (clips, cloud) can band-pass the voice itself in the same graph later.
 */
export class RadioFx {
  private ctx: AudioContext | null = null;
  private hiss: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  private audio(): AudioContext | null {
    if (typeof window === "undefined" || !("AudioContext" in window)) return null;
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private noise(ctx: AudioContext, seconds: number): AudioBuffer {
    const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private chain(ctx: AudioContext, gainValue: number): { filter: BiquadFilterNode; gain: GainNode } {
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800;
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    filter.connect(gain).connect(ctx.destination);
    return { filter, gain };
  }

  private burst(volume: number, seconds: number) {
    const ctx = this.audio();
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise(ctx, seconds);
    const { filter, gain } = this.chain(ctx, 0.22 * volume);
    gain.gain.setValueAtTime(0.22 * volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    src.connect(filter);
    src.start();
  }

  start(volume: number): void {
    const ctx = this.audio();
    if (!ctx) return;
    this.burst(volume, 0.09);
    this.stopHiss();
    const src = ctx.createBufferSource();
    src.buffer = this.noise(ctx, 2);
    src.loop = true;
    const { filter, gain } = this.chain(ctx, 0.025 * volume);
    src.connect(filter);
    src.start();
    this.hiss = { src, gain };
  }

  stop(volume: number): void {
    this.stopHiss();
    this.burst(volume, 0.18);
  }

  private stopHiss() {
    if (!this.hiss) return;
    try {
      this.hiss.src.stop();
    } catch {
      // Already stopped.
    }
    this.hiss = null;
  }
}
