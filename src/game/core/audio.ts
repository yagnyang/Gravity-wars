/**
 * Audio Engine — silenced by default in favor of pure tactile controller
 * haptics, Hall-effect detents, and physical hull-stress feedback.
 */
class SoundEngine {
  private muted: boolean = true;
  private ctx: AudioContext | null = null;
  private audioBuffers: Map<string, AudioBuffer> = new Map();
  private isThrusting: boolean = false;
  private thrusterAudio: HTMLAudioElement | null = null;

  constructor() {
    // Audio stays dormant while muted; no AudioContext or WAV fetches on boot.
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopThruster();
    } else if (typeof window !== "undefined" && !this.ctx) {
      this.initContext();
      this.loadSound("complete", "/assets/audio/complete.wav");
      this.loadSound("explosion", "/assets/audio/Explosion.wav");
      this.loadSound("fuel", "/assets/audio/Fuel.wav");
      this.loadSound("hit", "/assets/audio/EnemyHit.wav");
      try {
        this.thrusterAudio = new Audio("/assets/audio/Fuel.wav");
        this.thrusterAudio.loop = true;
        this.thrusterAudio.volume = 0.4;
      } catch {}
    }
  }

  private initContext() {
    if (this.muted) return;
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  private async loadSound(key: string, url: string) {
    if (!this.ctx) return;
    try {
      const res = await fetch(url);
      const arrayBuf = await res.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arrayBuf);
      this.audioBuffers.set(key, decoded);
    } catch {
      // Failed to load will fall back to synth
    }
  }

  private playBuffer(key: string, volume: number = 0.5) {
    if (this.muted) return true;
    this.initContext();
    if (!this.ctx) return false;

    const buf = this.audioBuffers.get(key);
    if (!buf) return false;

    try {
      const source = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, this.ctx.currentTime);
      source.buffer = buf;
      source.connect(gain);
      gain.connect(this.ctx.destination);
      source.start();
      return true;
    } catch {
      return false;
    }
  }

  public startThruster() {
    if (this.muted) return;
    this.initContext();
    if (this.isThrusting) return;
    this.isThrusting = true;

    if (this.thrusterAudio) {
      try {
        this.thrusterAudio.currentTime = 0;
        this.thrusterAudio.play().catch(() => {});
      } catch {}
    }
  }

  public stopThruster() {
    if (!this.isThrusting) return;
    this.isThrusting = false;
    if (this.thrusterAudio) {
      try {
        this.thrusterAudio.pause();
      } catch {}
    }
  }

  public playLaunchSound(power: number) {
    const played = this.playBuffer("fuel", 0.6);
    if (!played && this.ctx) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(140 + power * 180, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(450 + power * 400, this.ctx.currentTime + 0.35);
      gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.35);
    }
  }

  public playCrashSound() {
    const played = this.playBuffer("explosion", 0.7);
    if (!played && this.ctx) {
      const bufferSize = this.ctx.sampleRate * 0.5;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(800, this.ctx.currentTime);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.5, this.ctx.currentTime);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start();
    }
  }

  public playCheckpointSound(checkpointIndex: number = 0) {
    this.initContext();
    if (!this.ctx) return;
    try {
      const baseFreq = checkpointIndex === 0 ? 784 : 987.77; // G5 or B5
      const targetFreq = checkpointIndex === 0 ? 1174.66 : 1479.98; // D6 or F#6

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(targetFreq, this.ctx.currentTime + 0.08);

      gain.gain.setValueAtTime(0.18, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.22);
    } catch {}
  }

  public playGoalSound() {
    const played = this.playBuffer("complete", 0.8);
    if (!played && this.ctx) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, this.ctx!.currentTime + idx * 0.08);
        gain.gain.setValueAtTime(0.2, this.ctx!.currentTime + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx!.currentTime + idx * 0.08 + 0.4);
        osc.connect(gain);
        gain.connect(this.ctx!.destination);
        osc.start(this.ctx!.currentTime + idx * 0.08);
        osc.stop(this.ctx!.currentTime + idx * 0.08 + 0.4);
      });
    }
  }

  public playUiHover() {
    this.initContext();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1400, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.025, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.025);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.025);
    } catch {}
  }

  public playUiClick() {
    this.initContext();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(800, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1200, this.ctx.currentTime + 0.04);
      gain.gain.setValueAtTime(0.06, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.04);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.04);
    } catch {}
  }

  public playCountdownBeep(isFinal: boolean = false) {
    this.initContext();
    if (!this.ctx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      const freq = isFinal ? 1760 : 880; // A5 (880Hz) or A6 (1760Hz for launch!)
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + (isFinal ? 0.35 : 0.12));
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + (isFinal ? 0.35 : 0.12));
    } catch {}
  }

  public playFuelRechargeSound() {
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const notes = [587.33, 880, 1174.66]; // D5 -> A5 -> D6 bright energy chime
      notes.forEach((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = "triangle";
        const t = now + idx * 0.055;
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.06, t + 0.16);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        osc.connect(gain);
        gain.connect(this.ctx!.destination);
        osc.start(t);
        osc.stop(t + 0.18);
      });
    } catch {}
  }

  public playWormholeSound() {
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Sub-bass gravitational drop + high shimmer exit
      const lowOsc = this.ctx.createOscillator();
      const lowGain = this.ctx.createGain();
      lowOsc.type = "sine";
      lowOsc.frequency.setValueAtTime(220, now);
      lowOsc.frequency.exponentialRampToValueAtTime(55, now + 0.22);
      lowOsc.frequency.exponentialRampToValueAtTime(340, now + 0.36);
      lowGain.gain.setValueAtTime(0.24, now);
      lowGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      lowOsc.connect(lowGain);
      lowGain.connect(this.ctx.destination);
      lowOsc.start(now);
      lowOsc.stop(now + 0.38);

      const hiOsc = this.ctx.createOscillator();
      const hiGain = this.ctx.createGain();
      hiOsc.type = "triangle";
      hiOsc.frequency.setValueAtTime(420, now + 0.06);
      hiOsc.frequency.exponentialRampToValueAtTime(1480, now + 0.32);
      hiGain.gain.setValueAtTime(0.11, now + 0.06);
      hiGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      hiOsc.connect(hiGain);
      hiGain.connect(this.ctx.destination);
      hiOsc.start(now + 0.06);
      hiOsc.stop(now + 0.34);
    } catch {}
  }

  public playPenroseSlingshotSound() {
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      // Deep relativistic bass swell
      const lowOsc = this.ctx.createOscillator();
      const lowGain = this.ctx.createGain();
      lowOsc.type = "sine";
      lowOsc.frequency.setValueAtTime(110, now);
      lowOsc.frequency.exponentialRampToValueAtTime(280, now + 0.34);
      lowGain.gain.setValueAtTime(0.22, now);
      lowGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      lowOsc.connect(lowGain);
      lowGain.connect(this.ctx.destination);
      lowOsc.start(now);
      lowOsc.stop(now + 0.36);

      // Crisp harmonic photon-ring shimmer chime
      const hiOsc = this.ctx.createOscillator();
      const hiGain = this.ctx.createGain();
      hiOsc.type = "triangle";
      hiOsc.frequency.setValueAtTime(740, now + 0.03);
      hiOsc.frequency.exponentialRampToValueAtTime(1480, now + 0.28);
      hiGain.gain.setValueAtTime(0.12, now + 0.03);
      hiGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      hiOsc.connect(hiGain);
      hiGain.connect(this.ctx.destination);
      hiOsc.start(now + 0.03);
      hiOsc.stop(now + 0.3);
    } catch {}
  }

  public playOobWarningBeep(secondsLeft: number) {
    this.initContext();
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const baseFreq = secondsLeft <= 1 ? 1046.5 : secondsLeft <= 2 ? 830.6 : 659.25;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.08, now + 0.07);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);

      // Subtle pure sine harmonic pulse
      const pulseOsc = this.ctx.createOscillator();
      const pulseGain = this.ctx.createGain();
      pulseOsc.type = "sine";
      pulseOsc.frequency.setValueAtTime(baseFreq * 2, now);
      pulseGain.gain.setValueAtTime(0.03, now);
      pulseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      pulseOsc.connect(pulseGain);
      pulseGain.connect(this.ctx.destination);
      pulseOsc.start(now);
      pulseOsc.stop(now + 0.12);
    } catch {}
  }
}

export const audio = new SoundEngine();
