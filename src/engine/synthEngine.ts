import { midiToFreq } from './musicTheory';
import {
  Channel,
  DrumParams,
  FMParams,
  SamplerParams,
  SubtractiveParams,
  WavetableParams,
  clamp,
} from './types';

let noiseBufferCache: WeakMap<BaseAudioContext, AudioBuffer> = new WeakMap();

export function getWhiteNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const existing = noiseBufferCache.get(ctx);
  if (existing) return existing;
  const length = Math.floor(ctx.sampleRate * 1.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache.set(ctx, buffer);
  return buffer;
}

export function triggerInstrumentNote(
  ctx: BaseAudioContext,
  destination: AudioNode,
  channel: Channel,
  midiPitch: number,
  velocity: number,
  startTime: number,
  durationSec: number,
  sampleBuffers: Map<string, AudioBuffer>,
): void {
  const velGain = clamp(velocity / 127, 0.05, 1) * clamp(channel.volume, 0, 1.5);
  const adjustedMidi = clamp(midiPitch + channel.octaveOffset * 12, 12, 115);
  const freq = midiToFreq(adjustedMidi);
  const safeStart = Math.max(ctx.currentTime, startTime);
  const safeDur = Math.max(0.03, durationSec);

  switch (channel.kind) {
    case 'subtractive':
      triggerSubtractive(ctx, destination, channel.params as SubtractiveParams, freq, velGain, safeStart, safeDur);
      break;
    case 'fm':
      triggerFM(ctx, destination, channel.params as FMParams, freq, velGain, safeStart, safeDur);
      break;
    case 'wavetable':
      triggerWavetable(ctx, destination, channel.params as WavetableParams, freq, velGain, safeStart, safeDur);
      break;
    case 'drum':
      triggerDrum(ctx, destination, channel.params as DrumParams, midiPitch, velGain, safeStart, sampleBuffers);
      break;
    case 'sampler':
      triggerSampler(ctx, destination, channel.params as SamplerParams, adjustedMidi, velGain, safeStart, safeDur, sampleBuffers);
      break;
  }
}

function triggerSubtractive(
  ctx: BaseAudioContext,
  destination: AudioNode,
  p: SubtractiveParams,
  freq: number,
  velGain: number,
  t: number,
  dur: number,
): void {
  const filter = ctx.createBiquadFilter();
  filter.type = p.filterType || 'lowpass';
  filter.Q.setValueAtTime(clamp(p.filterResonance, 0.1, 18), t);
  const baseCutoff = clamp(p.filterCutoff, 60, 18000);
  const peakCutoff = clamp(baseCutoff + p.filterEnvAmount, 60, 18000);
  filter.frequency.setValueAtTime(baseCutoff, t);
  filter.frequency.linearRampToValueAtTime(peakCutoff, t + Math.max(0.005, p.attack));
  filter.frequency.exponentialRampToValueAtTime(Math.max(60, baseCutoff), t + Math.max(0.02, p.attack + p.decay));

  const env = ctx.createGain();
  const a = clamp(p.attack, 0.002, 2);
  const d = clamp(p.decay, 0.01, 3);
  const s = clamp(p.sustain, 0.01, 1);
  const r = clamp(p.release, 0.02, 4);
  const end = t + dur;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(velGain * 0.48, t + a);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0001, velGain * 0.48 * s), t + a + d);
  env.gain.setValueAtTime(Math.max(0.0001, velGain * 0.48 * s), end);
  env.gain.exponentialRampToValueAtTime(0.0001, end + r);

  const osc1 = ctx.createOscillator();
  osc1.type = p.osc1Wave;
  osc1.frequency.setValueAtTime(freq, t);
  const g1 = ctx.createGain();
  g1.gain.setValueAtTime(1 - clamp(p.oscMix, 0, 1) * 0.5, t);
  osc1.connect(g1).connect(filter);

  const osc2 = ctx.createOscillator();
  osc2.type = p.osc2Wave;
  osc2.frequency.setValueAtTime(freq * Math.pow(2, (p.osc2Semitones || 0) / 12), t);
  osc2.detune.setValueAtTime(p.osc2DetuneCents || 0, t);
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(clamp(p.oscMix, 0, 1) * 0.85, t);
  osc2.connect(g2).connect(filter);

  let sub: OscillatorNode | null = null;
  if (p.subLevel > 0.01) {
    sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, t);
    const gSub = ctx.createGain();
    gSub.gain.setValueAtTime(clamp(p.subLevel, 0, 1) * 0.55, t);
    sub.connect(gSub).connect(filter);
  }

  let lfo: OscillatorNode | null = null;
  if (p.lfoDepth > 5 && p.lfoRate > 0.05) {
    lfo = ctx.createOscillator();
    lfo.frequency.setValueAtTime(clamp(p.lfoRate, 0.05, 20), t);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(clamp(p.lfoDepth, 0, 4000), t);
    lfo.connect(lfoGain).connect(filter.frequency);
  }

  filter.connect(env).connect(destination);

  const stopAt = end + r + 0.04;
  osc1.start(t);
  osc2.start(t);
  sub?.start(t);
  lfo?.start(t);

  osc1.stop(stopAt);
  osc2.stop(stopAt);
  sub?.stop(stopAt);
  lfo?.stop(stopAt);
}

function triggerFM(
  ctx: BaseAudioContext,
  destination: AudioNode,
  p: FMParams,
  freq: number,
  velGain: number,
  t: number,
  dur: number,
): void {
  const carrier = ctx.createOscillator();
  carrier.type = p.carrierWave;
  carrier.frequency.setValueAtTime(freq, t);

  const modulator = ctx.createOscillator();
  modulator.type = p.modulatorWave;
  modulator.frequency.setValueAtTime(freq * clamp(p.harmonicity, 0.5, 16), t);

  const modGain = ctx.createGain();
  const idx = clamp(p.modIndex, 0, 1600);
  modGain.gain.setValueAtTime(idx, t);
  modGain.gain.exponentialRampToValueAtTime(Math.max(1, idx * 0.15), t + Math.max(0.03, p.modDecay));
  modulator.connect(modGain).connect(carrier.frequency);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(clamp(p.filterCutoff, 200, 18000), t);

  const env = ctx.createGain();
  const a = clamp(p.attack, 0.002, 2);
  const d = clamp(p.decay, 0.02, 3);
  const s = clamp(p.sustain, 0.01, 1);
  const r = clamp(p.release, 0.02, 4);
  const end = t + dur;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(velGain * 0.42, t + a);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0001, velGain * 0.42 * s), t + a + d);
  env.gain.setValueAtTime(Math.max(0.0001, velGain * 0.42 * s), end);
  env.gain.exponentialRampToValueAtTime(0.0001, end + r);

  carrier.connect(filter).connect(env).connect(destination);

  const stopAt = end + r + 0.04;
  carrier.start(t);
  modulator.start(t);
  carrier.stop(stopAt);
  modulator.stop(stopAt);
}

function triggerWavetable(
  ctx: BaseAudioContext,
  destination: AudioNode,
  p: WavetableParams,
  freq: number,
  velGain: number,
  t: number,
  dur: number,
): void {
  const real = new Float32Array(p.harmonics.length + 1);
  const imag = new Float32Array(p.harmonics.length + 1);
  for (let i = 0; i < p.harmonics.length; i++) {
    imag[i + 1] = clamp(p.harmonics[i] ?? 0, 0, 1);
  }
  const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });

  const oscA = ctx.createOscillator();
  oscA.setPeriodicWave(wave);
  oscA.frequency.setValueAtTime(freq, t);
  oscA.detune.setValueAtTime(-clamp(p.detuneCents, 0, 50), t);

  const oscB = ctx.createOscillator();
  oscB.setPeriodicWave(wave);
  oscB.frequency.setValueAtTime(freq, t);
  oscB.detune.setValueAtTime(clamp(p.detuneCents, 0, 50), t);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(clamp(p.filterCutoff, 120, 18000), t);
  filter.Q.setValueAtTime(clamp(p.filterResonance, 0.2, 12), t);

  const env = ctx.createGain();
  const a = clamp(p.attack, 0.005, 3);
  const d = clamp(p.decay, 0.02, 4);
  const s = clamp(p.sustain, 0.01, 1);
  const r = clamp(p.release, 0.03, 5);
  const end = t + dur;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(velGain * 0.36, t + a);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0001, velGain * 0.36 * s), t + a + d);
  env.gain.setValueAtTime(Math.max(0.0001, velGain * 0.36 * s), end);
  env.gain.exponentialRampToValueAtTime(0.0001, end + r);

  oscA.connect(filter);
  oscB.connect(filter);
  filter.connect(env).connect(destination);

  const stopAt = end + r + 0.04;
  oscA.start(t);
  oscB.start(t);
  oscA.stop(stopAt);
  oscB.stop(stopAt);
}

function triggerDrum(
  ctx: BaseAudioContext,
  destination: AudioNode,
  p: DrumParams,
  midiPitch: number,
  velGain: number,
  t: number,
  sampleBuffers: Map<string, AudioBuffer>,
): void {
  if (p.assetId) {
    const custom = sampleBuffers.get(p.assetId);
    if (custom) {
      const src = ctx.createBufferSource();
      src.buffer = custom;
      src.playbackRate.setValueAtTime(Math.pow(2, (midiPitch - 60) / 12), t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(velGain, t);
      src.connect(gain).connect(destination);
      src.start(t);
      return;
    }
  }

  const pitchRatio = Math.pow(2, (midiPitch - 60) / 12);
  const baseHz = clamp(p.pitchHz * pitchRatio, 28, 1800);
  const decay = clamp(p.decay, 0.03, 1.8);

  if (p.voice === 'kick') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startHz = baseHz * (2.6 + p.snap * 1.8);
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(baseHz, t + 0.045);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, baseHz * 0.65), t + decay);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(velGain * 1.05, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + decay);

    // Optional soft drive
    if (p.drive > 0.05) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeSoftClipCurve(p.drive * 8);
      osc.connect(shaper).connect(gain).connect(destination);
    } else {
      osc.connect(gain).connect(destination);
    }
    osc.start(t);
    osc.stop(t + decay + 0.03);

    // Transient click
    if (p.snap > 0.05) {
      const click = ctx.createBufferSource();
      click.buffer = getWhiteNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600 + p.tone * 2800, t);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(velGain * p.snap * 0.28, t);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
      click.connect(bp).connect(cg).connect(destination);
      click.start(t);
      click.stop(t + 0.025);
    }
    return;
  }

  if (p.voice === 'snare') {
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(baseHz * 1.4, t);
    body.frequency.exponentialRampToValueAtTime(baseHz * 0.72, t + 0.08);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(velGain * 0.55, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.14, decay));
    body.connect(bg).connect(destination);
    body.start(t);
    body.stop(t + 0.16);

    const noise = ctx.createBufferSource();
    noise.buffer = getWhiteNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(900 + p.tone * 2600, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(velGain * (0.42 + p.snap * 0.35), t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    noise.connect(hp).connect(ng).connect(destination);
    noise.start(t);
    noise.stop(t + decay + 0.03);
    return;
  }

  if (p.voice === 'clap') {
    const taps = [0, 0.012, 0.024, 0.038];
    taps.forEach((offset, idx) => {
      const noise = ctx.createBufferSource();
      noise.buffer = getWhiteNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100 + p.tone * 1800, t + offset);
      bp.Q.setValueAtTime(1.1, t + offset);
      const g = ctx.createGain();
      const tail = idx === taps.length - 1 ? decay : 0.032;
      g.gain.setValueAtTime(velGain * 0.55, t + offset);
      g.gain.exponentialRampToValueAtTime(0.0001, t + offset + tail);
      noise.connect(bp).connect(g).connect(destination);
      noise.start(t + offset);
      noise.stop(t + offset + tail + 0.02);
    });
    return;
  }

  if (p.voice === 'hihatClosed' || p.voice === 'hihatOpen') {
    const hatDecay = p.voice === 'hihatOpen' ? Math.max(0.24, decay) : Math.min(0.14, decay);
    const noise = ctx.createBufferSource();
    noise.buffer = getWhiteNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4800 + p.tone * 4500, t);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(8200, t);
    bp.Q.setValueAtTime(0.9, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(velGain * 0.48, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + hatDecay);
    noise.connect(hp).connect(bp).connect(g).connect(destination);
    noise.start(t);
    noise.stop(t + hatDecay + 0.02);
    return;
  }

  // Tom / Rim / Perc fallback tonal synthesis
  const osc = ctx.createOscillator();
  osc.type = p.voice === 'rim' ? 'square' : 'sine';
  osc.frequency.setValueAtTime(baseHz * (p.voice === 'tom' ? 1.7 : 1.1), t);
  osc.frequency.exponentialRampToValueAtTime(baseHz, t + 0.06);
  const g = ctx.createGain();
  g.gain.setValueAtTime(velGain * 0.65, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  osc.connect(g).connect(destination);
  osc.start(t);
  osc.stop(t + decay + 0.03);
}

function triggerSampler(
  ctx: BaseAudioContext,
  destination: AudioNode,
  p: SamplerParams,
  midiPitch: number,
  velGain: number,
  t: number,
  dur: number,
  sampleBuffers: Map<string, AudioBuffer>,
): void {
  if (!p.assetId) return;
  const orig = sampleBuffers.get(p.assetId);
  if (!orig) return;

  const src = ctx.createBufferSource();
  src.buffer = p.reverse ? cloneReversedBuffer(ctx, orig) : orig;
  const rate = Math.pow(2, (midiPitch - (p.rootMidi || 60)) / 12);
  src.playbackRate.setValueAtTime(rate, t);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(clamp(p.filterCutoff || 16000, 120, 18000), t);

  const env = ctx.createGain();
  const a = clamp(p.attack, 0.002, 2);
  const r = clamp(p.release, 0.02, 3);
  const startOffset = clamp(p.trimStart, 0, 0.95) * orig.duration;
  const endOffset = clamp(p.trimEnd, 0.05, 1) * orig.duration;
  const playLen = Math.max(0.03, endOffset - startOffset);

  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(velGain, t + a);
  const stopTime = t + Math.min(dur + r, playLen / rate);
  env.gain.setValueAtTime(velGain, Math.max(t + a, stopTime - r));
  env.gain.exponentialRampToValueAtTime(0.0001, stopTime);

  src.connect(filter).connect(env).connect(destination);
  if (p.loop && endOffset > startOffset + 0.05) {
    src.loop = true;
    src.loopStart = startOffset;
    src.loopEnd = endOffset;
    src.start(t, startOffset);
    src.stop(t + dur + r + 0.02);
  } else {
    src.start(t, startOffset, playLen);
    src.stop(stopTime + 0.02);
  }
}

export function cloneReversedBuffer(ctx: BaseAudioContext, source: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    for (let i = 0; i < srcData.length; i++) {
      dstData[i] = srcData[srcData.length - 1 - i];
    }
  }
  return out;
}

export function makeSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0.1, amount);
  const samples = 256;
  const buf = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buf);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}
