import { MUSIC_TRACKS } from './config';

/**
 * Playful Web Audio synthesizer + 4-track winter background music player for Pinecrest Plow.
 */
export interface MusicPlayerState {
  trackIndex: number;
  trackTitle: string;
  trackCount: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private snowGain: GainNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private trackIndex = 0;
  private muted = false;
  private musicEnabled = true;
  private musicVolume = 0.38;
  private sfxVolume = 0.85;
  private unlocked = false;
  private wantsMusicPlaying = false;
  private onTrackChange?: (index: number) => void;

  setOnTrackChange(cb: (index: number) => void): void {
    this.onTrackChange = cb;
  }

  private getEffectiveSfxGain(): number {
    return this.muted ? 0 : 0.45 * this.sfxVolume;
  }

  private handleTrackEnded = (): void => {
    this.nextTrack(true);
  };

  private ensureMusicEl(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.musicEl) {
      try {
        const track = MUSIC_TRACKS[this.trackIndex] ?? MUSIC_TRACKS[0];
        const el = new Audio(track.url);
        el.loop = false;
        el.preload = 'auto';
        el.volume = Math.max(0, Math.min(1, this.musicVolume));
        el.addEventListener('ended', this.handleTrackEnded);
        this.musicEl = el;
      } catch {
        return null;
      }
    }
    return this.musicEl;
  }

  private syncMusicElement(): void {
    if (!this.musicEl) return;
    const active = !this.muted && this.musicEnabled && this.wantsMusicPlaying;
    this.musicEl.volume = Math.max(0, Math.min(1, this.musicVolume));
    if (active) {
      if (this.musicEl.paused) {
        void this.musicEl.play().catch(() => {
          // Autoplay blocked until next user gesture
        });
      }
    } else if (!this.musicEl.paused) {
      this.musicEl.pause();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getEffectiveSfxGain(), this.ctx.currentTime, 0.04);
    }
    this.syncMusicElement();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.ensureMusicEl();
    this.syncMusicElement();
  }

  setMusicVolume(volume: number): void {
    this.musicVolume = Math.max(0, Math.min(1, volume));
    this.syncMusicElement();
  }

  setSfxVolume(volume: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getEffectiveSfxGain(), this.ctx.currentTime, 0.04);
    }
  }

  setMusicActive(active: boolean): void {
    this.wantsMusicPlaying = active;
    this.syncMusicElement();
  }

  setTrackIndex(index: number, forcePlay = false): void {
    const count = MUSIC_TRACKS.length;
    const nextIdx = ((Math.floor(index) % count) + count) % count;
    const changed = nextIdx !== this.trackIndex;
    this.trackIndex = nextIdx;
    const el = this.ensureMusicEl();
    if (el) {
      const targetUrl = MUSIC_TRACKS[nextIdx].url;
      if (changed || !el.src.endsWith(targetUrl)) {
        el.src = targetUrl;
        el.load();
      }
      el.currentTime = 0;
      if (forcePlay) {
        this.musicEnabled = true;
        this.wantsMusicPlaying = true;
      }
      this.syncMusicElement();
    }
    if (changed) {
      this.onTrackChange?.(nextIdx);
    }
  }

  nextTrack(autoAdvance = false): number {
    this.setTrackIndex(this.trackIndex + 1, autoAdvance ? this.musicEnabled : this.musicEnabled);
    return this.trackIndex;
  }

  prevTrack(): number {
    const el = this.musicEl;
    if (el && el.currentTime > 3.5) {
      el.currentTime = 0;
      this.syncMusicElement();
      return this.trackIndex;
    }
    this.setTrackIndex(this.trackIndex - 1, this.musicEnabled);
    return this.trackIndex;
  }

  replayTrack(): void {
    const el = this.ensureMusicEl();
    if (!el) return;
    try {
      el.currentTime = 0;
    } catch {
      // Ignore if metadata not loaded yet
    }
    this.musicEnabled = true;
    this.wantsMusicPlaying = true;
    this.syncMusicElement();
  }

  seekMusic(fraction: number): void {
    const el = this.musicEl;
    if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
    const clamped = Math.max(0, Math.min(1, fraction));
    try {
      el.currentTime = clamped * el.duration;
    } catch {
      // Ignore seek error before ready
    }
  }

  getMusicState(): MusicPlayerState {
    const track = MUSIC_TRACKS[this.trackIndex] ?? MUSIC_TRACKS[0];
    const el = this.musicEl;
    const isPlaying = Boolean(
      el && !el.paused && !this.muted && this.musicEnabled && this.wantsMusicPlaying,
    );
    const currentTime = el && Number.isFinite(el.currentTime) ? el.currentTime : 0;
    const duration = el && Number.isFinite(el.duration) ? el.duration : 0;
    return {
      trackIndex: this.trackIndex,
      trackTitle: track.title,
      trackCount: MUSIC_TRACKS.length,
      isPlaying,
      currentTime,
      duration,
    };
  }

  unlock(): void {
    this.ensureMusicEl();
    this.wantsMusicPlaying = true;
    this.syncMusicElement();

    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.getEffectiveSfxGain();
      master.connect(ctx.destination);
      this.masterGain = master;

      // Gentle cozy diesel-toy truck hum
      const engOsc = ctx.createOscillator();
      const engFilter = ctx.createBiquadFilter();
      const engGain = ctx.createGain();
      engOsc.type = 'sawtooth';
      engOsc.frequency.value = 54;
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 180;
      engGain.gain.value = 0;
      engOsc.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);
      engOsc.start();
      this.engineOsc = engOsc;
      this.engineGain = engGain;

      // Continuous filtered noise buffer for snow scraping & drift hush
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const snowSource = ctx.createBufferSource();
      snowSource.buffer = noiseBuf;
      snowSource.loop = true;
      const snowFilter = ctx.createBiquadFilter();
      snowFilter.type = 'bandpass';
      snowFilter.frequency.value = 1100;
      snowFilter.Q.value = 0.8;
      const snowGain = ctx.createGain();
      snowGain.gain.value = 0;
      snowSource.connect(snowFilter);
      snowFilter.connect(snowGain);
      snowGain.connect(master);
      snowSource.start();
      this.snowFilter = snowFilter;
      this.snowGain = snowGain;

      const driftSource = ctx.createBufferSource();
      driftSource.buffer = noiseBuf;
      driftSource.loop = true;
      const driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'highpass';
      driftFilter.frequency.value = 2100;
      const driftGain = ctx.createGain();
      driftGain.gain.value = 0;
      driftSource.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(master);
      driftSource.start();
      this.driftGain = driftGain;

      this.unlocked = true;
    } catch {
      // Web Audio blocked or unavailable
    }
  }

  updateContinuous(
    active: boolean,
    speedNorm: number,
    plowLoad: number,
    driftFactor: number,
  ): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.snowGain || !this.snowFilter || !this.driftGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.snowGain.gain.setTargetAtTime(0, now, 0.06);
      this.driftGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const clampedSpd = Math.max(0, Math.min(1.4, speedNorm));
    this.engineOsc.frequency.setTargetAtTime(48 + clampedSpd * 52, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.055 + clampedSpd * 0.04, now, 0.08);

    // Strictly zero snow-scrape noise when plow is idle or carrying no snow
    const movingFactor = clampedSpd < 0.04 ? 0 : Math.min(1, clampedSpd * 1.15);
    const scrapeVol = plowLoad < 0.04 ? 0 : Math.min(0.24, plowLoad * 0.24 * movingFactor);
    this.snowFilter.frequency.setTargetAtTime(850 + clampedSpd * 950, now, 0.06);
    this.snowGain.gain.setTargetAtTime(scrapeVol, now, 0.05);

    const driftVol = movingFactor === 0 ? 0 : Math.min(0.11, driftFactor * 0.1 * movingFactor);
    this.driftGain.gain.setTargetAtTime(driftVol, now, 0.05);
  }

  playComboStep(multiplier: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const scale = [392, 440, 493.88, 587.33, 659.25, 783.99];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, multiplier - 2))];
    this.playTone(freq, 'triangle', 0.12, 0.2, now);
    this.playTone(freq * 1.5, 'sine', 0.1, 0.1, now + 0.04);
  }

  playComboBank(bonus: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = bonus >= 30 ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      this.playTone(f, 'triangle', 0.18, 0.22, now + i * 0.055);
    });
  }

  playPickup(kind: 'cocoa' | 'pinecone'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;
    if (kind === 'cocoa') {
      this.playTone(587.33 * jitter, 'sine', 0.13, 0.22, now);
      this.playTone(880 * jitter, 'triangle', 0.16, 0.2, now + 0.06);
      this.playTone(1174.66 * jitter, 'sine', 0.2, 0.16, now + 0.12);
    } else {
      this.playTone(698.46 * jitter, 'triangle', 0.12, 0.2, now);
      this.playTone(1046.5 * jitter, 'sine', 0.15, 0.16, now + 0.05);
    }
  }

  playSnowmanBonk(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
    // Tiny bell chuckle
    this.playTone(880, 'triangle', 0.1, 0.1, now + 0.08);
  }

  playBump(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.32, 0.1 + intensity * 0.02);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playCrash(
    kind: 'house' | 'fence' | 'tree' | 'lamp' | 'rock' | 'traffic' | 'pedestrian',
    destroyed: boolean,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (kind === 'pedestrian') {
      this.playYell();
      return;
    }

    const thump = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    thump.type = kind === 'lamp' || kind === 'traffic' ? 'square' : 'sawtooth';
    const baseFreq =
      kind === 'rock'
        ? 82
        : kind === 'house'
          ? 110
          : kind === 'tree'
            ? 95
            : kind === 'lamp'
              ? 280
              : kind === 'traffic'
                ? 140
                : 165;
    thump.frequency.setValueAtTime(baseFreq, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + (destroyed || kind === 'rock' ? 0.28 : 0.17));
    tGain.gain.setValueAtTime(destroyed || kind === 'rock' ? 0.34 : 0.24, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + (destroyed || kind === 'rock' ? 0.3 : 0.19));
    thump.connect(tGain);
    tGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.32);

    if (kind === 'traffic') {
      this.playTrafficHonk(0.95);
    } else if (destroyed) {
      this.playTone(kind === 'lamp' ? 920 : 410, 'triangle', 0.08, 0.18, now + 0.03);
      this.playTone(kind === 'lamp' ? 680 : 280, 'sawtooth', 0.12, 0.16, now + 0.09);
    }
    if (kind !== 'rock') {
      // Descending fine penalty beep
      this.playTone(330, 'triangle', 0.09, 0.14, now + 0.11);
      this.playTone(246.94, 'triangle', 0.14, 0.16, now + 0.18);
    }
  }

  /** Punchy dual-tone plow truck horn (triggered with H key). */
  playHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(293.66, 'sawtooth', 0.18, 0.14, now);
    this.playTone(369.99, 'sawtooth', 0.18, 0.12, now);
    this.playTone(293.66, 'triangle', 0.24, 0.16, now + 0.21);
    this.playTone(369.99, 'triangle', 0.24, 0.13, now + 0.21);
  }

  /** Lighter car horn used when traffic gets blocked or bumped. */
  playTrafficHonk(pitchScale = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const p = pitchScale * (0.94 + Math.random() * 0.14);
    this.playTone(415 * p, 'sawtooth', 0.1, 0.09, now + 0.01);
    this.playTone(523 * p, 'sawtooth', 0.1, 0.08, now + 0.01);
    this.playTone(415 * p, 'sawtooth', 0.13, 0.09, now + 0.14);
    this.playTone(523 * p, 'sawtooth', 0.13, 0.08, now + 0.14);
  }

  /** Playful synthesized vocal-formant shout ("Hey!" / "Whoa!") from startled pedestrians. */
  playYell(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const base = 175 + Math.random() * 145; // varies between lower & higher voices
    const dur = 0.22 + Math.random() * 0.11;

    const osc = this.ctx.createOscillator();
    const vibrato = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    const f1 = this.ctx.createBiquadFilter();
    const f2 = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 0.92, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + dur * 0.26);
    osc.frequency.exponentialRampToValueAtTime(base * 1.06, now + dur);

    vibrato.type = 'sine';
    vibrato.frequency.value = 11;
    vibGain.gain.value = 7;
    vibrato.connect(vibGain);
    vibGain.connect(osc.frequency);

    // Two formant-like bandpass filters shape the buzz into a cartoon shout
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(760, now);
    f1.frequency.linearRampToValueAtTime(520, now + dur);
    f1.Q.value = 3.2;

    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(1650, now);
    f2.frequency.linearRampToValueAtTime(1250, now + dur);
    f2.Q.value = 4.0;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.32, now + 0.03);
    env.gain.setValueAtTime(0.28, now + dur * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(f1);
    osc.connect(f2);
    f1.connect(env);
    f2.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    vibrato.start(now);
    osc.stop(now + dur + 0.03);
    vibrato.stop(now + dur + 0.03);
  }

  playRepair(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(580, 'triangle', 0.07, 0.18, now);
    this.playTone(760, 'triangle', 0.07, 0.18, now + 0.07);
    this.playTone(980, 'sine', 0.16, 0.2, now + 0.14);
  }

  playUpgrade(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(440, 'triangle', 0.1, 0.2, now);
    this.playTone(554.37, 'triangle', 0.1, 0.2, now + 0.06);
    this.playTone(659.25, 'triangle', 0.12, 0.22, now + 0.12);
    this.playTone(880, 'sine', 0.22, 0.24, now + 0.18);
  }

  playShiftClear(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 659.25, 1046.5];
    const times = [0, 0.11, 0.22, 0.34, 0.48];
    const durs = [0.14, 0.14, 0.18, 0.14, 0.52];
    melody.forEach((f, i) => {
      this.playTone(f, 'triangle', durs[i], 0.24, now + times[i]);
      this.playTone(f * 0.5, 'sine', durs[i], 0.12, now + times[i]);
    });
  }

  playUiClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.playTone(620, 'sine', 0.05, 0.12, now);
  }

  private playTone(
    freq: number,
    type: OscillatorType,
    duration: number,
    peakGain: number,
    startTime: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  dispose(): void {
    if (this.musicEl) {
      this.musicEl.removeEventListener('ended', this.handleTrackEnded);
      this.musicEl.pause();
      this.musicEl.src = '';
      this.musicEl = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
