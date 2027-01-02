/**
 * Audio playback engine powered by HTML5 Audio + Web Audio API 10-band EQ & FFT spectrum analyser.
 * Note: For cross-origin audio streams without CORS headers, Web Audio MediaElementAudioSourceNode
 * can silence output in Chromium/WebView2. We therefore attach the Web Audio graph safely only when
 * CORS succeeds, and allow instant fallback to plain HTMLAudioElement playback so sound ALWAYS plays.
 */

export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS: Record<string, { label: string; labelEn: string; gains: number[]; preamp: number }> = {
  flat: { label: '平坦', labelEn: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], preamp: 0 },
  pop: { label: '流行', labelEn: 'Pop', gains: [-1, 2, 4, 3, 1, 0, -1, 1, 2, 3], preamp: 0 },
  rock: { label: '摇滚', labelEn: 'Rock', gains: [4, 3, 1, -1, -2, -1, 2, 3, 4, 4], preamp: -1 },
  bass: { label: '重低音', labelEn: 'Bass Boost', gains: [7, 6, 4, 2, 0, 0, 0, 0, 0, 0], preamp: -2 },
  vocal: { label: '人声', labelEn: 'Vocal', gains: [-2, -2, -1, 2, 4, 4, 3, 1, -1, -2], preamp: 0 },
  acoustic: { label: '原声', labelEn: 'Acoustic', gains: [3, 2, 1, 1, 2, 1, 2, 3, 2, 1], preamp: 0 },
  electronic: { label: '电子', labelEn: 'Electronic', gains: [4, 3, 1, 0, -2, 1, 2, 4, 5, 4], preamp: -1 },
  classical: { label: '古典', labelEn: 'Classical', gains: [3, 2, 1, 0, 0, 0, -1, 1, 2, 3], preamp: 0 },
  jazz: { label: '爵士', labelEn: 'Jazz', gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3], preamp: 0 },
  lateNight: { label: '深夜', labelEn: 'Late Night', gains: [2, 3, 1, -1, -2, 0, 1, 2, -1, -2], preamp: -1 },
};

const VOLUME_CURVE_EXPONENT = 2.5;

/**
 * Maps a linear UI volume slider value (0..1) to a perceptual audio gain (0..1).
 * Human hearing is logarithmic, so a power curve spreads comfortable listening
 * volumes evenly across the slider instead of cramping them near 0-15%.
 */
export function sliderToGain(slider: number): number {
  const clamped = Math.max(0, Math.min(1, slider));
  if (clamped === 0) return 0;
  if (clamped === 1) return 1;
  return Math.pow(clamped, VOLUME_CURVE_EXPONENT);
}

class AudioEngine {
  private audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private analyser: AnalyserNode | null = null;
  private eqConnected = false;
  private eqEnabled = false;
  private currentGains: number[] = Array(10).fill(0);
  private currentPreamp = 0;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
  }

  get element(): HTMLAudioElement {
    return this.audio;
  }

  private ensureGraph() {
    if (this.eqConnected) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.source = this.ctx.createMediaElementSource(this.audio);
      this.preampNode = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.78;

      this.filters = EQ_FREQUENCIES.map((freq, idx) => {
        const f = this.ctx!.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.2;
        f.gain.value = 0;
        return f;
      });

      let node: AudioNode = this.source;
      node.connect(this.preampNode);
      node = this.preampNode;
      for (const f of this.filters) {
        node.connect(f);
        node = f;
      }
      node.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.eqConnected = true;
      this.applyEq(this.eqEnabled, this.currentPreamp, this.currentGains);
    } catch {
      this.eqConnected = false;
    }
  }

  applyEq(enabled: boolean, preampDb: number, gains: number[]) {
    this.eqEnabled = enabled;
    this.currentPreamp = preampDb;
    this.currentGains = [...gains];
    if (!this.eqConnected) return;
    if (this.preampNode && this.ctx) {
      const linear = enabled ? Math.pow(10, preampDb / 20) : 1;
      this.preampNode.gain.setTargetAtTime(linear, this.ctx.currentTime, 0.03);
    }
    this.filters.forEach((f, i) => {
      const val = enabled ? gains[i] ?? 0 : 0;
      if (this.ctx) {
        f.gain.setTargetAtTime(val, this.ctx.currentTime, 0.03);
      }
    });
  }

  loadAndPlay(url: string, enableCorsForEq = false): Promise<void> {
    if (enableCorsForEq) {
      this.audio.crossOrigin = 'anonymous';
      this.ensureGraph();
    } else if (!this.eqConnected) {
      this.audio.removeAttribute('crossOrigin');
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.audio.src = url;
    this.audio.load();
    return this.audio.play();
  }

  /** Aborts any in-flight media fetch/buffering without triggering a bogus src="" error. */
  reset() {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
  }

  getSpectrum(out: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser || !this.eqConnected) return false;
    this.analyser.getByteFrequencyData(out);
    return true;
  }

  setVolume(vol: number) {
    this.audio.volume = sliderToGain(vol);
  }

  seek(time: number) {
    if (Number.isFinite(time)) {
      this.audio.currentTime = Math.max(0, time);
    }
  }

  pause() {
    this.audio.pause();
  }

  resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.audio.play();
  }
}

export const audioEngine = new AudioEngine();
