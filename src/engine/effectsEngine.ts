import { makeSoftClipCurve } from './synthEngine';
import { EffectSlot, MasterBus, clamp } from './types';

export function buildImpulseResponse(
  ctx: BaseAudioContext,
  decaySec: number,
  damp = 0.45,
): AudioBuffer {
  const safeDecay = clamp(decaySec, 0.2, 6);
  const length = Math.floor(ctx.sampleRate * safeDecay);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, 2.4);
      const white = Math.random() * 2 - 1;
      lp = lp * damp + white * (1 - damp);
      data[i] = lp * env * 0.65;
    }
  }
  return impulse;
}

export interface ChannelEffectNodes {
  input: GainNode;
  output: GainNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  satDry: GainNode;
  satWet: GainNode;
  satShaper: WaveShaperNode;
  chorusDry: GainNode;
  chorusWet: GainNode;
  chorusLfo: OscillatorNode;
  chorusDepth: GainNode;
}

export function createChannelEffectChain(ctx: BaseAudioContext): ChannelEffectNodes {
  const input = ctx.createGain();
  const output = ctx.createGain();

  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 180;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1200;
  eqMid.Q.value = 1.1;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 6000;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -1;
  comp.ratio.value = 1;
  comp.attack.value = 0.01;
  comp.release.value = 0.16;

  // Saturation parallel blend
  const satIn = ctx.createGain();
  const satOut = ctx.createGain();
  const satDry = ctx.createGain();
  const satWet = ctx.createGain();
  satDry.gain.value = 1;
  satWet.gain.value = 0;
  const satShaper = ctx.createWaveShaper();
  satShaper.curve = makeSoftClipCurve(2);

  // Chorus parallel modulated delay
  const chorusIn = ctx.createGain();
  const chorusDry = ctx.createGain();
  const chorusWet = ctx.createGain();
  chorusDry.gain.value = 1;
  chorusWet.gain.value = 0;
  const chorusDelay = ctx.createDelay(0.05);
  chorusDelay.delayTime.value = 0.018;
  const chorusLfo = ctx.createOscillator();
  chorusLfo.type = 'sine';
  chorusLfo.frequency.value = 1.4;
  const chorusDepth = ctx.createGain();
  chorusDepth.gain.value = 0.003;
  chorusLfo.connect(chorusDepth).connect(chorusDelay.delayTime);
  chorusLfo.start();

  // Wire chain: input -> EQ -> Comp -> Saturation -> Chorus -> output
  input.connect(eqLow).connect(eqMid).connect(eqHigh).connect(comp).connect(satIn);
  satIn.connect(satDry).connect(satOut);
  satIn.connect(satShaper).connect(satWet).connect(satOut);
  satOut.connect(chorusIn);
  chorusIn.connect(chorusDry).connect(output);
  chorusIn.connect(chorusDelay).connect(chorusWet).connect(output);

  return {
    input,
    output,
    eqLow,
    eqMid,
    eqHigh,
    comp,
    satDry,
    satWet,
    satShaper,
    chorusDry,
    chorusWet,
    chorusLfo,
    chorusDepth,
  };
}

export function applyChannelEffects(
  nodes: ChannelEffectNodes,
  effects: EffectSlot[],
  ctx: BaseAudioContext,
): void {
  const now = ctx.currentTime;
  const eq = effects.find((e) => e.kind === 'eq3');
  if (eq && eq.enabled) {
    nodes.eqLow.gain.setTargetAtTime(clamp(eq.params.lowDb ?? 0, -18, 18), now, 0.02);
    nodes.eqMid.gain.setTargetAtTime(clamp(eq.params.midDb ?? 0, -18, 18), now, 0.02);
    nodes.eqMid.frequency.setTargetAtTime(clamp(eq.params.midFreq ?? 1200, 200, 6000), now, 0.02);
    nodes.eqHigh.gain.setTargetAtTime(clamp(eq.params.highDb ?? 0, -18, 18), now, 0.02);
  } else {
    nodes.eqLow.gain.setTargetAtTime(0, now, 0.02);
    nodes.eqMid.gain.setTargetAtTime(0, now, 0.02);
    nodes.eqHigh.gain.setTargetAtTime(0, now, 0.02);
  }

  const comp = effects.find((e) => e.kind === 'compressor');
  if (comp && comp.enabled) {
    nodes.comp.threshold.setTargetAtTime(clamp(comp.params.thresholdDb ?? -18, -50, 0), now, 0.02);
    nodes.comp.ratio.setTargetAtTime(clamp(comp.params.ratio ?? 4, 1, 20), now, 0.02);
    nodes.comp.attack.setTargetAtTime(clamp(comp.params.attack ?? 0.01, 0.001, 0.2), now, 0.02);
    nodes.comp.release.setTargetAtTime(clamp(comp.params.release ?? 0.16, 0.02, 1), now, 0.02);
  } else {
    nodes.comp.threshold.setTargetAtTime(0, now, 0.02);
    nodes.comp.ratio.setTargetAtTime(1, now, 0.02);
  }

  const sat = effects.find((e) => e.kind === 'saturation');
  if (sat && sat.enabled) {
    const mix = clamp(sat.params.mix ?? 0.5, 0, 1);
    const drive = clamp(sat.params.drive ?? 0.25, 0.05, 1);
    nodes.satShaper.curve = makeSoftClipCurve(1 + drive * 14);
    nodes.satDry.gain.setTargetAtTime(1 - mix * 0.65, now, 0.02);
    nodes.satWet.gain.setTargetAtTime(mix, now, 0.02);
  } else {
    nodes.satDry.gain.setTargetAtTime(1, now, 0.02);
    nodes.satWet.gain.setTargetAtTime(0, now, 0.02);
  }

  const chorus = effects.find((e) => e.kind === 'chorus');
  if (chorus && chorus.enabled) {
    const mix = clamp(chorus.params.mix ?? 0.35, 0, 1);
    nodes.chorusLfo.frequency.setTargetAtTime(clamp(chorus.params.rate ?? 1.4, 0.1, 8), now, 0.03);
    nodes.chorusDepth.gain.setTargetAtTime(clamp(chorus.params.depth ?? 0.003, 0.0005, 0.012), now, 0.03);
    nodes.chorusDry.gain.setTargetAtTime(1 - mix * 0.4, now, 0.02);
    nodes.chorusWet.gain.setTargetAtTime(mix, now, 0.02);
  } else {
    nodes.chorusDry.gain.setTargetAtTime(1, now, 0.02);
    nodes.chorusWet.gain.setTargetAtTime(0, now, 0.02);
  }
}

export interface SendBusNodes {
  delayIn: GainNode;
  delayNode: DelayNode;
  delayFeedback: GainNode;
  delayWet: GainNode;
  reverbIn: GainNode;
  convolver: ConvolverNode;
  reverbWet: GainNode;
  lastReverbDecay: number;
}

export function createSendBuses(ctx: BaseAudioContext, destination: AudioNode, master: MasterBus): SendBusNodes {
  const delayIn = ctx.createGain();
  const delayNode = ctx.createDelay(2.0);
  delayNode.delayTime.value = clamp(master.delayTimeSec, 0.04, 1.5);
  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = clamp(master.delayFeedback, 0, 0.85);
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 4200;
  const delayWet = ctx.createGain();
  delayWet.gain.value = clamp(master.delayMix, 0, 1);

  delayIn.connect(delayNode);
  delayNode.connect(delayFilter).connect(delayFeedback).connect(delayNode);
  delayFilter.connect(delayWet).connect(destination);

  const reverbIn = ctx.createGain();
  const convolver = ctx.createConvolver();
  convolver.buffer = buildImpulseResponse(ctx, master.reverbDecaySec || 2.1);
  const reverbWet = ctx.createGain();
  reverbWet.gain.value = clamp(master.reverbMix, 0, 1);
  reverbIn.connect(convolver).connect(reverbWet).connect(destination);

  return {
    delayIn,
    delayNode,
    delayFeedback,
    delayWet,
    reverbIn,
    convolver,
    reverbWet,
    lastReverbDecay: master.reverbDecaySec || 2.1,
  };
}
