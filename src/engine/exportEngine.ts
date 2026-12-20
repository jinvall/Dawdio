import { applyChannelEffects, createChannelEffectChain, createSendBuses } from './effectsEngine';
import { triggerInstrumentNote } from './synthEngine';
import { UniversalProject, clamp } from './types';

export interface ExportOptions {
  scope: 'mix' | 'loop' | 'channel';
  channelId?: string;
  sampleRate: 44100 | 48000;
  bitDepth: 16 | 24;
  normalize: boolean;
  tailSec: number;
}

export interface ExportResult {
  blob: Blob;
  durationSec: number;
  peakDb: number;
  rmsDb: number;
  approxLufs: number;
  clipCount: number;
}

export function encodeAudioBufferToWav(
  buffer: AudioBuffer,
  bitDepth: 16 | 24 = 16,
): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) channels.push(buffer.getChannelData(ch));

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = clamp(channels[ch][i], -1, 1);
      if (bitDepth === 16) {
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      } else {
        const s24 = Math.round(sample * 0x7fffff);
        view.setUint8(offset, s24 & 0xff);
        view.setUint8(offset + 1, (s24 >>> 8) & 0xff);
        view.setUint8(offset + 2, (s24 >>> 16) & 0xff);
        offset += 3;
      }
    }
  }

  return new Blob([ab], { type: 'audio/wav' });
}

export async function renderProjectToWav(
  project: UniversalProject,
  sampleBuffers: Map<string, AudioBuffer>,
  options: ExportOptions,
): Promise<ExportResult> {
  const bpm = clamp(project.metadata.bpm, 30, 300);
  const stepSec = 60 / bpm / 4;
  const activePattern = project.patterns.find((p) => p.id === project.activePatternId) ?? project.patterns[0];

  let startStep = 0;
  let endStep = activePattern?.lengthSteps ?? 16;

  if (options.scope === 'loop' || project.transport.mode === 'song') {
    const spb = Math.max(4, Math.round(project.metadata.timeSignature.numerator * (16 / project.metadata.timeSignature.denominator)));
    if (options.scope === 'loop') {
      startStep = project.transport.loopStartBar * spb;
      endStep = Math.max(startStep + spb, project.transport.loopEndBar * spb);
    } else if (project.clips.length > 0) {
      startStep = 0;
      endStep = Math.max(...project.clips.map((c) => c.startStep + c.lengthSteps), spb * 2);
    }
  }

  const totalSec = Math.max(1, (endStep - startStep) * stepSec + clamp(options.tailSec, 0, 6));
  const totalFrames = Math.ceil(totalSec * options.sampleRate);
  const offline = new OfflineAudioContext(2, totalFrames, options.sampleRate);

  const masterGain = offline.createGain();
  masterGain.gain.value = project.mixer.master.mute ? 0 : project.mixer.master.volume;

  const masterEqLow = offline.createBiquadFilter();
  masterEqLow.type = 'lowshelf';
  masterEqLow.frequency.value = 120;
  masterEqLow.gain.value = project.mixer.master.eqLowDb;

  const masterEqMid = offline.createBiquadFilter();
  masterEqMid.type = 'peaking';
  masterEqMid.frequency.value = 1000;
  masterEqMid.gain.value = project.mixer.master.eqMidDb;

  const masterEqHigh = offline.createBiquadFilter();
  masterEqHigh.type = 'highshelf';
  masterEqHigh.frequency.value = 7000;
  masterEqHigh.gain.value = project.mixer.master.eqHighDb;

  const limiter = offline.createDynamicsCompressor();
  if (project.mixer.master.limiterEnabled) {
    limiter.threshold.value = clamp(project.mixer.master.limiterCeilingDb, -12, 0);
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
  } else {
    limiter.threshold.value = 0;
    limiter.ratio.value = 1;
  }

  masterGain.connect(masterEqLow).connect(masterEqMid).connect(masterEqHigh).connect(limiter).connect(offline.destination);
  const sends = createSendBuses(offline, masterGain, project.mixer.master);

  const anySolo = project.mixer.channels.some((m) => m.solo);
  const channelInputs = new Map<string, AudioNode>();

  for (const mx of project.mixer.channels) {
    const chain = createChannelEffectChain(offline);
    applyChannelEffects(chain, mx.effects, offline);
    const gain = offline.createGain();
    const isAudible = anySolo ? mx.solo : !mx.mute;
    gain.gain.value = isAudible ? mx.volume * (mx.phaseInvert ? -1 : 1) : 0;
    const pan = offline.createStereoPanner();
    pan.pan.value = clamp(mx.pan, -1, 1);

    chain.output.connect(gain).connect(pan).connect(masterGain);

    if (mx.sendDelay > 0.01) {
      const sD = offline.createGain();
      sD.gain.value = mx.sendDelay;
      gain.connect(sD).connect(sends.delayIn);
    }
    if (mx.sendReverb > 0.01) {
      const sR = offline.createGain();
      sR.gain.value = mx.sendReverb;
      gain.connect(sR).connect(sends.reverbIn);
    }

    channelInputs.set(mx.id, chain.input);
  }

  const schedulePattern = (patternId: string, baseOffsetStep: number, maxLenStep: number) => {
    const pat = project.patterns.find((p) => p.id === patternId);
    if (!pat) return;
    for (const ch of project.channels) {
      if (options.scope === 'channel' && ch.id !== options.channelId) continue;
      if (ch.mute) continue;
      const dest = channelInputs.get(ch.mixerChannelId) ?? masterGain;
      const data = pat.channelData[ch.id];
      if (!data) continue;

      data.steps.forEach((step, idx) => {
        if (!step.active || idx >= pat.lengthSteps || idx >= maxLenStep) return;
        const absStep = baseOffsetStep + idx;
        if (absStep < startStep || absStep >= endStep) return;
        const swingDelay = idx % 2 === 1 ? (project.metadata.swing / 100) * stepSec * 0.5 : 0;
        const triggerTime = (absStep - startStep) * stepSec + swingDelay;
        for (let r = 0; r < step.ratchet; r++) {
          triggerInstrumentNote(
            offline,
            dest,
            ch,
            60 + step.pitchOffset,
            step.velocity,
            triggerTime + r * (stepSec / step.ratchet),
            stepSec * 0.85,
            sampleBuffers,
          );
        }
      });

      data.notes.forEach((note) => {
        if (note.startStep >= pat.lengthSteps || note.startStep >= maxLenStep) return;
        const absStep = baseOffsetStep + note.startStep;
        if (absStep < startStep || absStep >= endStep) return;
        triggerInstrumentNote(
          offline,
          dest,
          ch,
          note.pitch,
          note.velocity,
          (absStep - startStep) * stepSec,
          note.durationSteps * stepSec,
          sampleBuffers,
        );
      });
    }
  };

  if (project.transport.mode === 'song' && project.clips.length > 0 && options.scope !== 'channel') {
    const trackAnySolo = project.tracks.some((t) => t.solo);
    for (const clip of project.clips) {
      const trk = project.tracks.find((t) => t.id === clip.trackId);
      if (trk && (trackAnySolo ? !trk.solo : trk.mute)) continue;

      if (clip.kind === 'pattern' && clip.patternId) {
        schedulePattern(clip.patternId, clip.startStep, clip.lengthSteps);
      } else if (clip.kind === 'audio' && clip.assetId) {
        const buf = sampleBuffers.get(clip.assetId);
        if (buf && clip.startStep + clip.lengthSteps > startStep && clip.startStep < endStep) {
          const src = offline.createBufferSource();
          src.buffer = buf;
          const cg = offline.createGain();
          cg.gain.value = clip.clipGain ?? 1;
          const dest = (trk && channelInputs.get(trk.mixerChannelId)) || masterGain;
          src.connect(cg).connect(dest);
          const startAt = Math.max(0, (clip.startStep - startStep) * stepSec);
          const offset = Math.max(0, clip.offsetSec ?? 0);
          src.start(startAt, offset, clip.lengthSteps * stepSec);
        }
      }
    }
  } else if (activePattern) {
    schedulePattern(activePattern.id, startStep, endStep - startStep);
  }

  const rendered = await offline.startRendering();

  // Compute real peak, RMS, and normalization if requested
  let maxAbs = 0;
  let sumSq = 0;
  let count = 0;
  let clipCount = 0;

  for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
    const d = rendered.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > maxAbs) maxAbs = a;
      if (a >= 0.999) clipCount++;
      sumSq += d[i] * d[i];
      count++;
    }
  }

  if (options.normalize && maxAbs > 0.0001) {
    const target = 0.891; // -1 dBFS true headroom
    const ratio = target / maxAbs;
    for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
      const d = rendered.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] *= ratio;
    }
    maxAbs = target;
    clipCount = 0;
  }

  const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
  const peakDb = maxAbs > 0.0001 ? 20 * Math.log10(maxAbs) : -60;
  const rmsDb = rms > 0.0001 ? 20 * Math.log10(rms) : -60;
  // Approximate integrated loudness offset aligned with K-weighted stereo average
  const approxLufs = Math.max(-60, rmsDb + 2.4);

  return {
    blob: encodeAudioBufferToWav(rendered, options.bitDepth),
    durationSec: rendered.duration,
    peakDb: Number(peakDb.toFixed(1)),
    rmsDb: Number(rmsDb.toFixed(1)),
    approxLufs: Number(approxLufs.toFixed(1)),
    clipCount,
  };
}
