export interface EngineAudioUpdate {
  rpm: number;
  maxRpm: number;
  throttle: number;
  revLimiterActive: boolean;
  wheelSlip: number;
  nosActive: boolean;
  boostPsi: number;
}

/**
 * Zero-dependency Web Audio API procedural sound synthesizer.
 * Generates continuous engine RPM synth, tire screech, NOS hiss,
 * turbo blow-off valve chirps, exhaust backfire pops, and Christmas Tree beeps
 * without requiring any external audio files.
 */
class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous voice nodes (created when engine loop is active)
  private engineActive = false;
  private oscSaw: OscillatorNode | null = null;
  private oscTri: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private screechSource: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private nosSource: AudioBufferSourceNode | null = null;
  private nosFilter: BiquadFilterNode | null = null;
  private nosGain: GainNode | null = null;

  private enabled = true;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(enabled ? 0.55 : 0, now, 0.03);
    }
  }

  /**
   * Lazily creates and unlocks the AudioContext on first user gesture.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore autoplay rejection before gesture
      });
    }
  }

  public startEngine(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.engineActive) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // 1. Dual-oscillator Engine Synth (sawtooth + triangle -> dynamic low-pass filter)
    const oscSaw = ctx.createOscillator();
    oscSaw.type = 'sawtooth';
    oscSaw.frequency.setValueAtTime(55, now);

    const oscTri = ctx.createOscillator();
    oscTri.type = 'triangle';
    oscTri.frequency.setValueAtTime(27.5, now);

    const triGain = ctx.createGain();
    triGain.gain.setValueAtTime(0.65, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.Q.setValueAtTime(2.6, now);

    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0.0001, now);
    engineGain.gain.linearRampToValueAtTime(0.09, now + 0.08);

    oscSaw.connect(filter);
    oscTri.connect(triGain);
    triGain.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(this.masterGain);

    oscSaw.start(now);
    oscTri.start(now);

    this.oscSaw = oscSaw;
    this.oscTri = oscTri;
    this.engineFilter = filter;
    this.engineGain = engineGain;

    // 2. Continuous Tire Screech (looped noise -> narrow bandpass)
    const noiseBuf = this.getNoiseBuffer(ctx);
    const screechSource = ctx.createBufferSource();
    screechSource.buffer = noiseBuf;
    screechSource.loop = true;

    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.setValueAtTime(1750, now);
    screechFilter.Q.setValueAtTime(6.8, now);

    const screechGain = ctx.createGain();
    screechGain.gain.setValueAtTime(0.0001, now);

    screechSource.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(this.masterGain);
    screechSource.start(now);

    this.screechSource = screechSource;
    this.screechFilter = screechFilter;
    this.screechGain = screechGain;

    // 3. Continuous NOS High-Frequency Hiss (looped noise -> highpass)
    const nosSource = ctx.createBufferSource();
    nosSource.buffer = noiseBuf;
    nosSource.loop = true;

    const nosFilter = ctx.createBiquadFilter();
    nosFilter.type = 'highpass';
    nosFilter.frequency.setValueAtTime(3100, now);
    nosFilter.Q.setValueAtTime(1.4, now);

    const nosGain = ctx.createGain();
    nosGain.gain.setValueAtTime(0.0001, now);

    nosSource.connect(nosFilter);
    nosFilter.connect(nosGain);
    nosGain.connect(this.masterGain);
    nosSource.start(now);

    this.nosSource = nosSource;
    this.nosFilter = nosFilter;
    this.nosGain = nosGain;

    this.engineActive = true;
  }

  public updateEngine(params: EngineAudioUpdate): void {
    if (!this.engineActive || !this.ctx || !this.oscSaw || !this.oscTri || !this.engineFilter || !this.engineGain) {
      return;
    }

    const now = this.ctx.currentTime;
    const normRpm = Math.max(0, Math.min(1.15, params.rpm / Math.max(4000, params.maxRpm)));
    const throttle = Math.max(0, Math.min(1, params.throttle));

    // Smooth engine pitch scaling (~44 Hz idle -> ~295 Hz redline)
    const baseFreq = 44 + Math.pow(normRpm, 1.12) * 255;
    this.oscSaw.frequency.setTargetAtTime(baseFreq, now, 0.02);
    this.oscTri.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.02);

    // Dynamic low-pass filter opens with RPM, throttle load & turbo boost
    const boostOpen = Math.min(1, params.boostPsi / 20) * 420;
    const cutoff = 240 + normRpm * 1450 + throttle * 680 + boostOpen;
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.025);

    // Rev-limiter fuel cut rhythmic bounce (~16 Hz chop at redline)
    let targetVol = 0.075 + throttle * 0.095 + normRpm * 0.04;
    if (params.revLimiterActive) {
      const cutCycle = Math.floor(now * 32) % 2 === 0;
      targetVol = cutCycle ? targetVol * 1.15 : 0.025;
    }
    this.engineGain.gain.setTargetAtTime(targetVol, now, 0.015);

    // Tire screech modulation
    if (this.screechGain && this.screechFilter) {
      const slip = Math.max(0, Math.min(1, params.wheelSlip));
      const screechVol = slip > 0.12 ? slip * 0.14 : 0.0001;
      const screechFreq = 1550 + slip * 580 + Math.sin(now * 24) * 90;
      this.screechFilter.frequency.setTargetAtTime(screechFreq, now, 0.02);
      this.screechGain.gain.setTargetAtTime(screechVol, now, 0.03);
    }

    // NOS high-pressure jet hiss
    if (this.nosGain && this.nosFilter) {
      const nosVol = params.nosActive ? 0.16 : 0.0001;
      this.nosFilter.frequency.setTargetAtTime(
        params.nosActive ? 2900 + normRpm * 1400 : 3400,
        now,
        0.02
      );
      this.nosGain.gain.setTargetAtTime(nosVol, now, 0.025);
    }
  }

  public stopEngine(): void {
    if (!this.engineActive) return;
    this.engineActive = false;

    const safeStop = (node: AudioScheduledSourceNode | null) => {
      if (!node) return;
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    };

    safeStop(this.oscSaw);
    safeStop(this.oscTri);
    safeStop(this.screechSource);
    safeStop(this.nosSource);

    this.engineFilter?.disconnect();
    this.engineGain?.disconnect();
    this.screechFilter?.disconnect();
    this.screechGain?.disconnect();
    this.nosFilter?.disconnect();
    this.nosGain?.disconnect();

    this.oscSaw = null;
    this.oscTri = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.screechSource = null;
    this.screechFilter = null;
    this.screechGain = null;
    this.nosSource = null;
    this.nosFilter = null;
    this.nosGain = null;
  }

  /**
   * Crisp Turbo Blow-Off Valve (BOV) chirp / flutter on high-RPM upshifts.
   */
  public playTurboBov(boostPsi: number): void {
    if (!this.enabled || boostPsi < 2) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const intensity = Math.min(1, boostPsi / 18);
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.Q.setValueAtTime(4.8, now);
    hp.frequency.setValueAtTime(3900, now);
    hp.frequency.exponentialRampToValueAtTime(1150, now + 0.21);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    // Classic 3-pulse JDM turbo flutter envelope
    gain.gain.linearRampToValueAtTime(0.24 * intensity, now + 0.015);
    gain.gain.linearRampToValueAtTime(0.05 * intensity, now + 0.065);
    gain.gain.linearRampToValueAtTime(0.18 * intensity, now + 0.095);
    gain.gain.linearRampToValueAtTime(0.04 * intensity, now + 0.14);
    gain.gain.linearRampToValueAtTime(0.11 * intensity, now + 0.17);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);

    noise.start(now);
    noise.stop(now + 0.25);
  }

  /**
   * Sharp percussive exhaust backfire crack triggered alongside backfire flames.
   */
  public playExhaustBackfire(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;

    // Low-end percussive boom
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.095);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.32, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);

    // High-energy combustion snap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(220, now + 0.09);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.28, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    noise.connect(lp);
    lp.connect(noiseGain);
    noiseGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.11);
  }

  /**
   * Doppler fly-by whoosh scaled by closing speed when threading past highway traffic.
   */
  public playNearMissWhoosh(closingSpeedKmh: number): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const intensity = Math.max(0.35, Math.min(1.15, closingSpeedKmh / 140));
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.4, now);
    bp.frequency.setValueAtTime(1450 + intensity * 650, now);
    bp.frequency.exponentialRampToValueAtTime(260, now + 0.26);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24 * intensity, now + 0.085);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.28);
  }

  /**
   * Rhythmic dual-axle viaduct expansion-joint thump ("thump-thump").
   */
  public playBridgeJointThump(speedKmh: number): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const speedMs = Math.max(12, speedKmh / 3.6);
    const axleDelay = Math.max(0.032, Math.min(0.13, 2.65 / speedMs));

    for (let idx = 0; idx < 2; idx++) {
      const t0 = now + idx * axleDelay;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 84 : 74, t0);
      osc.frequency.exponentialRampToValueAtTime(34, t0 + 0.065);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.13, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.075);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.085);
    }
  }

  /**
   * Crisp rev-match throttle blip + subtle exhaust overrun crackles on downshifts.
   */
  public playDownshiftBlip(speedKmh: number): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const startHz = 110 + Math.min(110, speedKmh * 0.45);
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * 1.48, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(startHz * 1.08, now + 0.14);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(860, now);

    const blipGain = ctx.createGain();
    blipGain.gain.setValueAtTime(0.001, now);
    blipGain.gain.linearRampToValueAtTime(0.13, now + 0.025);
    blipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(lp);
    lp.connect(blipGain);
    blipGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);

    // Subtle overrun exhaust crackles following throttle blip
    for (let k = 0; k < 2; k++) {
      const popAt = now + 0.11 + k * 0.048;
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const popLp = ctx.createBiquadFilter();
      popLp.type = 'lowpass';
      popLp.frequency.setValueAtTime(640 - k * 140, popAt);
      const popGain = ctx.createGain();
      popGain.gain.setValueAtTime(0.001, popAt);
      popGain.gain.linearRampToValueAtTime(0.09 - k * 0.02, popAt + 0.006);
      popGain.gain.exponentialRampToValueAtTime(0.001, popAt + 0.042);

      noise.connect(popLp);
      popLp.connect(popGain);
      popGain.connect(this.masterGain);
      noise.start(popAt);
      noise.stop(popAt + 0.05);
    }
  }

  /**
   * Clean tones for the Christmas Tree countdown (amber, green, foul).
   */
  public playTreeBeep(type: 'amber' | 'green' | 'foul'): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (type === 'amber') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (type === 'green') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.3);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, now);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.34);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.enabled ? 0.55 : 0, ctx.currentTime);

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    return ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }
}

export const soundEngine = new ProceduralSoundEngine();
