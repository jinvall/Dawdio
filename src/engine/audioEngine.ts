import { loadAssetBlob } from './assetStore';
import {
  ChannelEffectNodes,
  SendBusNodes,
  applyChannelEffects,
  buildImpulseResponse,
  createChannelEffectChain,
  createSendBuses,
} from './effectsEngine';
import { stepsPerBar } from './musicTheory';
import { triggerInstrumentNote } from './synthEngine';
import { AutomationLane, MeterSnapshot, UniversalProject, clamp } from './types';

interface MixerNodeBundle {
  effects: ChannelEffectNodes;
  gain: GainNode;
  pan: StereoPannerNode;
  sendDelay: GainNode;
  sendReverb: GainNode;
  analyser: AnalyserNode;
  buf: Float32Array<ArrayBuffer>;
}

function makeFloatBuffer(length: number): Float32Array<ArrayBuffer> {
  return new Float32Array(new ArrayBuffer(length * Float32Array.BYTES_PER_ELEMENT));
}

/**
 * Headless Audio Engine — zero dependency on React or UI layout.
 * Manages Web Audio graph, lookahead scheduling, live audition, recording, and metering.
 */
export class CadenceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterEqLow: BiquadFilterNode | null = null;
  private masterEqMid: BiquadFilterNode | null = null;
  private masterEqHigh: BiquadFilterNode | null = null;
  private masterComp: DynamicsCompressorNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private sends: SendBusNodes | null = null;
  private mixerNodes = new Map<string, MixerNodeBundle>();
  private sampleBuffers = new Map<string, AudioBuffer>();

  private masterTimeBufL = makeFloatBuffer(256);
  private masterTimeBufR = makeFloatBuffer(256);
  private scopeBuf = makeFloatBuffer(512);
  private fftBuf = new Uint8Array(256);

  private project: UniversalProject | null = null;
  private isPlaying = false;
  private isRecording = false;
  private positionStep = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;
  private countInRemaining = 0;
  private activeAudioSources: AudioBufferSourceNode[] = [];
  private scheduledClips = new Set<string>();
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordStartStep = 0;
  private lastCpuMs = 0;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.setupMasterGraph();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getSampleBuffers(): Map<string, AudioBuffer> {
    return this.sampleBuffers;
  }

  public setSampleBuffer(assetId: string, buffer: AudioBuffer): void {
    this.sampleBuffers.set(assetId, buffer);
  }

  public async hydrateAssets(project: UniversalProject): Promise<string[]> {
    const ctx = this.ensureContext();
    const missing: string[] = [];
    for (const meta of project.assets) {
      if (this.sampleBuffers.has(meta.id)) continue;
      const blob = await loadAssetBlob(meta.id);
      if (!blob) {
        missing.push(meta.id);
        continue;
      }
      try {
        const ab = await blob.arrayBuffer();
        const decoded = await ctx.decodeAudioData(ab);
        this.sampleBuffers.set(meta.id, decoded);
      } catch {
        missing.push(meta.id);
      }
    }
    return missing;
  }

  private setupMasterGraph(): void {
    if (!this.ctx) return;
    const ctx = this.ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.88;

    this.masterEqLow = ctx.createBiquadFilter();
    this.masterEqLow.type = 'lowshelf';
    this.masterEqLow.frequency.value = 120;

    this.masterEqMid = ctx.createBiquadFilter();
    this.masterEqMid.type = 'peaking';
    this.masterEqMid.frequency.value = 1000;
    this.masterEqMid.Q.value = 0.9;

    this.masterEqHigh = ctx.createBiquadFilter();
    this.masterEqHigh.type = 'highshelf';
    this.masterEqHigh.frequency.value = 7000;

    this.masterComp = ctx.createDynamicsCompressor();
    this.masterComp.threshold.value = 0;
    this.masterComp.ratio.value = 1;

    this.masterLimiter = ctx.createDynamicsCompressor();
    this.masterLimiter.threshold.value = -1;
    this.masterLimiter.ratio.value = 20;
    this.masterLimiter.attack.value = 0.002;
    this.masterLimiter.release.value = 0.08;

    this.masterAnalyser = ctx.createAnalyser();
    this.masterAnalyser.fftSize = 512;
    this.masterAnalyser.smoothingTimeConstant = 0.78;
    this.scopeBuf = makeFloatBuffer(this.masterAnalyser.fftSize);
    this.fftBuf = new Uint8Array(this.masterAnalyser.frequencyBinCount);

    const splitter = ctx.createChannelSplitter(2);
    this.masterAnalyserL = ctx.createAnalyser();
    this.masterAnalyserL.fftSize = 256;
    this.masterAnalyserR = ctx.createAnalyser();
    this.masterAnalyserR.fftSize = 256;

    this.masterGain
      .connect(this.masterEqLow)
      .connect(this.masterEqMid)
      .connect(this.masterEqHigh)
      .connect(this.masterComp)
      .connect(this.masterLimiter)
      .connect(this.masterAnalyser);

    this.masterAnalyser.connect(ctx.destination);
    this.masterAnalyser.connect(splitter);
    splitter.connect(this.masterAnalyserL, 0);
    splitter.connect(this.masterAnalyserR, 1);

    if (this.project) {
      this.sends = createSendBuses(ctx, this.masterGain, this.project.mixer.master);
    }
  }

  public syncProject(project: UniversalProject): void {
    this.project = project;
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (!this.sends) {
      this.sends = createSendBuses(ctx, this.masterGain, project.mixer.master);
    }

    const m = project.mixer.master;
    this.masterGain.gain.setTargetAtTime(m.mute ? 0 : clamp(m.volume, 0, 1.5), now, 0.015);
    this.masterEqLow?.gain.setTargetAtTime(clamp(m.eqLowDb, -15, 15), now, 0.02);
    this.masterEqMid?.gain.setTargetAtTime(clamp(m.eqMidDb, -15, 15), now, 0.02);
    this.masterEqHigh?.gain.setTargetAtTime(clamp(m.eqHighDb, -15, 15), now, 0.02);

    if (this.masterComp) {
      this.masterComp.threshold.setTargetAtTime(m.compEnabled ? clamp(m.compThresholdDb, -48, 0) : 0, now, 0.02);
      this.masterComp.ratio.setTargetAtTime(m.compEnabled ? clamp(m.compRatio, 1, 20) : 1, now, 0.02);
    }
    if (this.masterLimiter) {
      this.masterLimiter.threshold.setTargetAtTime(m.limiterEnabled ? clamp(m.limiterCeilingDb, -12, 0) : 0, now, 0.01);
      this.masterLimiter.ratio.setTargetAtTime(m.limiterEnabled ? 20 : 1, now, 0.01);
    }

    this.sends.delayNode.delayTime.setTargetAtTime(clamp(m.delayTimeSec, 0.04, 1.5), now, 0.025);
    this.sends.delayFeedback.gain.setTargetAtTime(clamp(m.delayFeedback, 0, 0.85), now, 0.025);
    this.sends.delayWet.gain.setTargetAtTime(clamp(m.delayMix, 0, 1), now, 0.025);
    this.sends.reverbWet.gain.setTargetAtTime(clamp(m.reverbMix, 0, 1), now, 0.025);
    if (Math.abs(this.sends.lastReverbDecay - m.reverbDecaySec) > 0.15) {
      this.sends.lastReverbDecay = m.reverbDecaySec;
      this.sends.convolver.buffer = buildImpulseResponse(ctx, m.reverbDecaySec);
    }

    const activeIds = new Set(project.mixer.channels.map((c) => c.id));
    for (const [id] of this.mixerNodes) {
      if (!activeIds.has(id)) {
        this.mixerNodes.delete(id);
      }
    }

    const anySolo = project.mixer.channels.some((c) => c.solo);
    for (const mx of project.mixer.channels) {
      let bundle = this.mixerNodes.get(mx.id);
      if (!bundle) {
        const effects = createChannelEffectChain(ctx);
        const gain = ctx.createGain();
        const pan = ctx.createStereoPanner();
        const sendDelay = ctx.createGain();
        const sendReverb = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;

        effects.output.connect(gain);
        gain.connect(pan);
        pan.connect(analyser).connect(this.masterGain);
        gain.connect(sendDelay).connect(this.sends.delayIn);
        gain.connect(sendReverb).connect(this.sends.reverbIn);

        bundle = { effects, gain, pan, sendDelay, sendReverb, analyser, buf: makeFloatBuffer(analyser.fftSize) };
        this.mixerNodes.set(mx.id, bundle);
      }
      applyChannelEffects(bundle.effects, mx.effects, ctx);
      const audible = anySolo ? mx.solo : !mx.mute;
      bundle.gain.gain.setTargetAtTime(audible ? mx.volume * (mx.phaseInvert ? -1 : 1) : 0, now, 0.015);
      bundle.pan.pan.setTargetAtTime(clamp(mx.pan, -1, 1), now, 0.015);
      bundle.sendDelay.gain.setTargetAtTime(audible ? mx.sendDelay : 0, now, 0.02);
      bundle.sendReverb.gain.setTargetAtTime(audible ? mx.sendReverb : 0, now, 0.02);
    }
  }

  public start(): void {
    const ctx = this.ensureContext();
    if (!this.project) return;
    this.syncProject(this.project);
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.scheduledClips.clear();
    const spb = stepsPerBar(
      this.project.metadata.timeSignature.numerator,
      this.project.metadata.timeSignature.denominator,
    );
    this.countInRemaining = this.project.transport.countInBars * spb;
    this.nextNoteTime = ctx.currentTime + 0.04;

    this.timerId = window.setInterval(() => this.scheduleLoop(), 25);
  }

  public pause(): void {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.stopAudioClipSources();
  }

  public stop(): void {
    this.pause();
    this.positionStep = 0;
    this.countInRemaining = 0;
    this.scheduledClips.clear();
  }

  public seekStep(step: number): void {
    this.positionStep = Math.max(0, step);
    this.scheduledClips.clear();
    this.stopAudioClipSources();
  }

  private stopAudioClipSources(): void {
    for (const src of this.activeAudioSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeAudioSources = [];
  }

  public auditionNote(channelId: string, midiPitch: number, velocity = 104, durationSec = 0.28): void {
    const ctx = this.ensureContext();
    if (!this.project) return;
    this.syncProject(this.project);
    const ch = this.project.channels.find((c) => c.id === channelId);
    if (!ch) return;
    const dest = this.mixerNodes.get(ch.mixerChannelId)?.effects.input ?? this.masterGain!;
    triggerInstrumentNote(ctx, dest, ch, midiPitch, velocity, ctx.currentTime + 0.005, durationSec, this.sampleBuffers);
  }

  public auditionAsset(assetId: string): void {
    const ctx = this.ensureContext();
    const buf = this.sampleBuffers.get(assetId);
    if (!buf || !this.masterGain) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.85;
    src.connect(g).connect(this.masterGain);
    src.start();
  }

  private triggerMetronome(time: number, accent: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, time);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(accent ? 0.24 : 0.14, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    osc.connect(g).connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.05);
  }

  private evaluateAutomation(lane: AutomationLane, step: number): number | null {
    if (!lane.enabled || lane.points.length === 0) return null;
    const pts = [...lane.points].sort((a, b) => a.step - b.step);
    if (step <= pts[0].step) return pts[0].value;
    if (step >= pts[pts.length - 1].step) return pts[pts.length - 1].value;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (step >= a.step && step <= b.step) {
        if (a.curve === 'step' || b.step === a.step) return a.value;
        const t = (step - a.step) / (b.step - a.step);
        if (a.curve === 'bezier') {
          const eased = t * t * (3 - 2 * t);
          return a.value + (b.value - a.value) * eased;
        }
        return a.value + (b.value - a.value) * t;
      }
    }
    return null;
  }

  private applyAutomationAtStep(step: number, when: number): void {
    if (!this.project || !this.ctx) return;
    for (const lane of this.project.automationLanes) {
      const val = this.evaluateAutomation(lane, step);
      if (val === null) continue;
      if (lane.target.type === 'masterVolume' && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(clamp(val * 1.2, 0, 1.5), when, 0.02);
      } else if (lane.target.type === 'mixerVolume') {
        const mx = this.mixerNodes.get(lane.target.mixerChannelId);
        if (mx) mx.gain.gain.setTargetAtTime(clamp(val * 1.2, 0, 1.5), when, 0.02);
      } else if (lane.target.type === 'mixerPan') {
        const mx = this.mixerNodes.get(lane.target.mixerChannelId);
        if (mx) mx.pan.pan.setTargetAtTime(clamp(val * 2 - 1, -1, 1), when, 0.02);
      }
    }
  }

  private scheduleLoop(): void {
    if (!this.ctx || !this.project || !this.isPlaying) return;
    const t0 = performance.now();
    const lookaheadSec = 0.1;

    while (this.nextNoteTime < this.ctx.currentTime + lookaheadSec) {
      const bpm = clamp(this.project.metadata.bpm, 30, 300);
      const stepSec = 60 / bpm / 4;
      const spb = stepsPerBar(
        this.project.metadata.timeSignature.numerator,
        this.project.metadata.timeSignature.denominator,
      );
      const stepsPerBeat = Math.max(1, Math.round(16 / this.project.metadata.timeSignature.denominator));

      if (this.countInRemaining > 0) {
        if (this.countInRemaining % stepsPerBeat === 0) {
          this.triggerMetronome(this.nextNoteTime, this.countInRemaining % spb === 0);
        }
        this.countInRemaining--;
        this.nextNoteTime += stepSec;
        continue;
      }

      const curStep = Math.floor(this.positionStep);
      const swingOffset = curStep % 2 === 1 ? (this.project.metadata.swing / 100) * stepSec * 0.5 : 0;
      const when = this.nextNoteTime + swingOffset;

      if (this.project.transport.metronomeEnabled && curStep % stepsPerBeat === 0) {
        this.triggerMetronome(when, curStep % spb === 0);
      }

      this.applyAutomationAtStep(curStep, when);

      if (this.project.transport.mode === 'pattern') {
        const pat = this.project.patterns.find((p) => p.id === this.project!.activePatternId);
        if (pat) {
          this.schedulePatternAtStep(pat.id, curStep % pat.lengthSteps, when, stepSec);
          this.positionStep = (curStep + 1) % pat.lengthSteps;
        }
      } else {
        // Song / Arrangement mode
        const trackSolo = this.project.tracks.some((t) => t.solo);
        for (const clip of this.project.clips) {
          const trk = this.project.tracks.find((t) => t.id === clip.trackId);
          if (trk && (trackSolo ? !trk.solo : trk.mute)) continue;

          if (clip.kind === 'pattern' && clip.patternId) {
            if (curStep >= clip.startStep && curStep < clip.startStep + clip.lengthSteps) {
              const pat = this.project.patterns.find((p) => p.id === clip.patternId);
              if (pat) {
                this.schedulePatternAtStep(pat.id, (curStep - clip.startStep) % pat.lengthSteps, when, stepSec);
              }
            }
          } else if (clip.kind === 'audio' && clip.assetId) {
            const key = `${clip.id}_${Math.floor(curStep / 1)}`;
            if (Math.floor(clip.startStep) === curStep && !this.scheduledClips.has(key)) {
              const buf = this.sampleBuffers.get(clip.assetId);
              if (buf) {
                const src = this.ctx.createBufferSource();
                src.buffer = buf;
                const g = this.ctx.createGain();
                g.gain.value = clip.clipGain ?? 1;
                const dest = (trk && this.mixerNodes.get(trk.mixerChannelId)?.effects.input) || this.masterGain!;
                src.connect(g).connect(dest);
                src.start(when, Math.max(0, clip.offsetSec ?? 0), clip.lengthSteps * stepSec);
                this.activeAudioSources.push(src);
                this.scheduledClips.add(key);
              }
            }
          }
        }

        const loopEnd = this.project.transport.loopEndBar * spb;
        const loopStart = this.project.transport.loopStartBar * spb;
        const next = curStep + 1;
        if (this.project.transport.loopEnabled && next >= loopEnd) {
          this.positionStep = loopStart;
          this.scheduledClips.clear();
        } else {
          this.positionStep = next;
        }
      }

      this.nextNoteTime += stepSec;
    }

    this.lastCpuMs = performance.now() - t0;
  }

  private schedulePatternAtStep(patternId: string, stepIdx: number, when: number, stepSec: number): void {
    if (!this.ctx || !this.project) return;
    const pat = this.project.patterns.find((p) => p.id === patternId);
    if (!pat) return;
    const anyChSolo = this.project.channels.some((c) => c.solo);

    for (const ch of this.project.channels) {
      if (anyChSolo ? !ch.solo : ch.mute) continue;
      const data = pat.channelData[ch.id];
      if (!data) continue;
      const dest = this.mixerNodes.get(ch.mixerChannelId)?.effects.input ?? this.masterGain!;

      const step = data.steps[stepIdx];
      if (step && step.active) {
        if (step.probability >= 100 || Math.random() * 100 <= step.probability) {
          const ratchets = step.ratchet || 1;
          for (let r = 0; r < ratchets; r++) {
            triggerInstrumentNote(
              this.ctx,
              dest,
              ch,
              60 + step.pitchOffset,
              step.velocity,
              when + r * (stepSec / ratchets),
              stepSec * (0.85 / ratchets),
              this.sampleBuffers,
            );
          }
        }
      }

      for (const note of data.notes) {
        if (note.startStep >= stepIdx && note.startStep < stepIdx + 1) {
          const fracDelay = (note.startStep - stepIdx) * stepSec;
          triggerInstrumentNote(
            this.ctx,
            dest,
            ch,
            note.pitch,
            note.velocity,
            when + fracDelay,
            note.durationSteps * stepSec,
            this.sampleBuffers,
          );
        }
      }
    }
  }

  public async startRecording(): Promise<void> {
    if (this.isRecording) return;
    this.ensureContext();
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone recording is not available in this browser.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recordedChunks = [];
    this.recordStartStep = this.positionStep;
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : '';
    this.mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.recordedChunks.push(ev.data);
    };
    this.mediaRecorder.start();
    this.isRecording = true;
    if (!this.isPlaying) this.start();
  }

  public async stopRecording(): Promise<{ blob: Blob; startStep: number } | null> {
    if (!this.mediaRecorder || !this.isRecording) return null;
    const recorder = this.mediaRecorder;
    const startStep = this.recordStartStep;
    this.isRecording = false;
    return new Promise((resolve) => {
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(this.recordedChunks, { type: recorder.mimeType || 'audio/webm' });
        this.mediaRecorder = null;
        resolve(blob.size > 0 ? { blob, startStep } : null);
      };
      recorder.stop();
    });
  }

  public getMeterSnapshot(): MeterSnapshot {
    const channelPeaks: Record<string, number> = {};
    const channelRms: Record<string, number> = {};

    let peakL = 0;
    let peakR = 0;
    let sumSq = 0;

    if (this.masterAnalyserL && this.masterAnalyserR) {
      this.masterAnalyserL.getFloatTimeDomainData(this.masterTimeBufL);
      this.masterAnalyserR.getFloatTimeDomainData(this.masterTimeBufR);
      for (let i = 0; i < this.masterTimeBufL.length; i++) {
        const l = Math.abs(this.masterTimeBufL[i]);
        const r = Math.abs(this.masterTimeBufR[i]);
        if (l > peakL) peakL = l;
        if (r > peakR) peakR = r;
        sumSq += (l * l + r * r) * 0.5;
      }
    }

    for (const [id, bundle] of this.mixerNodes) {
      bundle.analyser.getFloatTimeDomainData(bundle.buf);
      let pk = 0;
      let sq = 0;
      for (let i = 0; i < bundle.buf.length; i++) {
        const a = Math.abs(bundle.buf[i]);
        if (a > pk) pk = a;
        sq += a * a;
      }
      channelPeaks[id] = Math.min(1.2, pk);
      channelRms[id] = Math.min(1, Math.sqrt(sq / bundle.buf.length));
    }

    const bpm = this.project?.metadata.bpm ?? 120;
    const stepSec = 60 / bpm / 4;
    return {
      masterPeakL: Math.min(1.2, peakL),
      masterPeakR: Math.min(1.2, peakR),
      masterRms: Math.min(1, Math.sqrt(sumSq / Math.max(1, this.masterTimeBufL.length))),
      masterClip: peakL > 0.98 || peakR > 0.98,
      channelPeaks,
      channelRms,
      positionStep: this.positionStep,
      positionSec: this.positionStep * stepSec,
      isPlaying: this.isPlaying,
      isRecording: this.isRecording,
      countInRemaining: this.countInRemaining,
      detectedBpm: bpm,
      cpuEstimateMs: this.lastCpuMs,
    };
  }

  public getWaveformSamples(): Float32Array {
    if (this.masterAnalyser) {
      this.masterAnalyser.getFloatTimeDomainData(this.scopeBuf);
    }
    return this.scopeBuf;
  }

  public getSpectrumBins(): Uint8Array {
    if (this.masterAnalyser) {
      this.masterAnalyser.getByteFrequencyData(this.fftBuf);
    }
    return this.fftBuf;
  }

  public getHardwareInfo(): {
    sampleRate: number;
    baseLatencyMs: number | null;
    outputLatencyMs: number | null;
    state: string;
  } {
    if (!this.ctx) {
      return { sampleRate: 48000, baseLatencyMs: null, outputLatencyMs: null, state: 'idle' };
    }
    const base = typeof this.ctx.baseLatency === 'number' ? Math.round(this.ctx.baseLatency * 10000) / 10 : null;
    const out =
      'outputLatency' in this.ctx && typeof (this.ctx as AudioContext & { outputLatency: number }).outputLatency === 'number'
        ? Math.round((this.ctx as AudioContext & { outputLatency: number }).outputLatency * 10000) / 10
        : null;
    return {
      sampleRate: this.ctx.sampleRate,
      baseLatencyMs: base,
      outputLatencyMs: out,
      state: this.ctx.state,
    };
  }
}

export const audioEngine = new CadenceAudioEngine();
