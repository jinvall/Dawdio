export const PROJECT_FORMAT = 'slutty-rabbit-project';
export const PROJECT_SCHEMA_VERSION = '1.0.0';

export type ScaleName =
  | 'chromatic'
  | 'major'
  | 'minor'
  | 'harmonicMinor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'pentatonicMajor'
  | 'pentatonicMinor'
  | 'blues';

export type NoteName =
  | 'C' | 'C#' | 'D' | 'D#' | 'E' | 'F'
  | 'F#' | 'G' | 'G#' | 'A' | 'A#' | 'B';

export type WaveformType = 'sine' | 'triangle' | 'sawtooth' | 'square';

export type InstrumentKind =
  | 'subtractive'
  | 'fm'
  | 'wavetable'
  | 'drum'
  | 'sampler';

export type DrumVoiceType =
  | 'kick'
  | 'snare'
  | 'clap'
  | 'hihatClosed'
  | 'hihatOpen'
  | 'tom'
  | 'rim'
  | 'perc';

export type EffectKind =
  | 'eq3'
  | 'compressor'
  | 'saturation'
  | 'chorus'
  | 'delay'
  | 'reverb'
  | 'limiter';

export interface TimeSignature {
  numerator: number;
  denominator: number;
}

export interface SubtractiveParams {
  osc1Wave: WaveformType;
  osc2Wave: WaveformType;
  osc2DetuneCents: number;
  osc2Semitones: number;
  oscMix: number; // 0..1
  subLevel: number; // 0..1
  filterType: BiquadFilterType;
  filterCutoff: number; // Hz 60..18000
  filterResonance: number; // Q 0.1..18
  filterEnvAmount: number; // Hz -6000..10000
  attack: number; // seconds
  decay: number;
  sustain: number; // 0..1
  release: number;
  lfoRate: number; // Hz
  lfoDepth: number; // Hz filter mod
}

export interface FMParams {
  carrierWave: WaveformType;
  modulatorWave: WaveformType;
  harmonicity: number; // ratio 0.5..12
  modIndex: number; // Hz scale 0..1200
  modDecay: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  filterCutoff: number;
}

export interface WavetableParams {
  harmonics: number[]; // 8 partial amplitudes 0..1
  detuneCents: number;
  filterCutoff: number;
  filterResonance: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

export interface DrumParams {
  voice: DrumVoiceType;
  pitchHz: number;
  decay: number;
  tone: number; // 0..1
  drive: number; // 0..1
  snap: number; // 0..1
  assetId?: string; // optional custom sample override
}

export interface SamplerParams {
  assetId?: string;
  rootMidi: number;
  trimStart: number; // 0..1
  trimEnd: number; // 0..1
  loop: boolean;
  reverse: boolean;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  filterCutoff: number;
}

export type InstrumentParams =
  | SubtractiveParams
  | FMParams
  | WavetableParams
  | DrumParams
  | SamplerParams;

export interface Channel {
  id: string;
  name: string;
  kind: InstrumentKind;
  color: string;
  mixerChannelId: string;
  volume: number; // 0..1.5
  pan: number; // -1..1
  mute: boolean;
  solo: boolean;
  octaveOffset: number; // -2..2
  params: InstrumentParams;
  presetName: string;
}

export interface StepEvent {
  active: boolean;
  velocity: number; // 1..127
  probability: number; // 0..100
  ratchet: 1 | 2 | 3 | 4;
  pitchOffset: number; // semitones -12..12
}

export interface MidiNote {
  id: string;
  pitch: number; // MIDI 0..127
  startStep: number; // float in 16th-note steps
  durationSteps: number; // float in 16th-note steps
  velocity: number; // 1..127
  releaseVelocity?: number;
}

export interface PatternChannelData {
  channelId: string;
  steps: StepEvent[];
  notes: MidiNote[];
}

export interface Pattern {
  id: string;
  name: string;
  color: string;
  lengthSteps: number; // 8, 16, 32, 64
  channelData: Record<string, PatternChannelData>;
}

export type TrackKind = 'pattern' | 'audio' | 'automation';

export interface ArrangementTrack {
  id: string;
  name: string;
  kind: TrackKind;
  color: string;
  mute: boolean;
  solo: boolean;
  armed: boolean;
  height: number;
  channelId?: string;
  mixerChannelId: string;
}

export interface ArrangementClip {
  id: string;
  trackId: string;
  kind: TrackKind;
  name: string;
  color: string;
  startStep: number; // float in 16th-note steps
  lengthSteps: number;
  patternId?: string;
  assetId?: string;
  clipGain?: number; // linear 0..2
  fadeInSec?: number;
  fadeOutSec?: number;
  offsetSec?: number;
  reverse?: boolean;
  automationLaneId?: string;
}

export type AutomationCurve = 'linear' | 'step' | 'bezier';

export type AutomationTarget =
  | { type: 'mixerVolume'; mixerChannelId: string }
  | { type: 'mixerPan'; mixerChannelId: string }
  | { type: 'masterVolume' }
  | { type: 'tempo' };

export interface AutomationPoint {
  id: string;
  step: number;
  value: number; // normalized 0..1
  curve: AutomationCurve;
}

export interface AutomationLane {
  id: string;
  name: string;
  target: AutomationTarget;
  color: string;
  enabled: boolean;
  points: AutomationPoint[];
}

export interface Marker {
  id: string;
  name: string;
  step: number;
  color: string;
}

export interface EffectSlot {
  id: string;
  kind: EffectKind;
  enabled: boolean;
  params: Record<string, number>;
}

export interface MixerChannel {
  id: string;
  name: string;
  color: string;
  volume: number; // linear 0..1.5 (1.0 = 0dB)
  pan: number; // -1..1
  mute: boolean;
  solo: boolean;
  phaseInvert: boolean;
  sendDelay: number; // 0..1
  sendReverb: number; // 0..1
  effects: EffectSlot[];
}

export interface MasterBus {
  volume: number; // linear 0..1.5
  mute: boolean;
  limiterEnabled: boolean;
  limiterCeilingDb: number;
  eqLowDb: number;
  eqMidDb: number;
  eqHighDb: number;
  compEnabled: boolean;
  compThresholdDb: number;
  compRatio: number;
  delayTimeSec: number;
  delayFeedback: number;
  delayMix: number;
  reverbDecaySec: number;
  reverbMix: number;
}

export interface AudioAssetMeta {
  id: string;
  name: string;
  mimeType: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  sizeBytes: number;
  checksum: string;
  source: 'imported' | 'recorded';
  createdAt: string;
  peaks: number[]; // downsampled 0..1 waveform envelope
  missing?: boolean;
}

export interface ExternalPluginRef {
  id: string;
  name: string;
  format: 'VST3' | 'CLAP' | 'LV2' | 'AU';
  vendor: string;
  channelId: string;
  status: 'unavailable-in-browser';
}

export interface ProjectMetadata {
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  bpm: number;
  timeSignature: TimeSignature;
  swing: number; // 0..75
  keySignature: { root: NoteName; scale: ScaleName };
  notes: string;
}

export interface TransportConfig {
  loopEnabled: boolean;
  loopStartBar: number;
  loopEndBar: number;
  mode: 'pattern' | 'song';
  metronomeEnabled: boolean;
  countInBars: 0 | 1 | 2;
}

export interface UniversalProject {
  format: typeof PROJECT_FORMAT;
  schemaVersion: string;
  id: string;
  metadata: ProjectMetadata;
  transport: TransportConfig;
  channels: Channel[];
  patterns: Pattern[];
  activePatternId: string;
  tracks: ArrangementTrack[];
  clips: ArrangementClip[];
  automationLanes: AutomationLane[];
  markers: Marker[];
  mixer: {
    channels: MixerChannel[];
    master: MasterBus;
  };
  assets: AudioAssetMeta[];
  externalPlugins: ExternalPluginRef[];
}

export interface MeterSnapshot {
  masterPeakL: number;
  masterPeakR: number;
  masterRms: number;
  masterClip: boolean;
  channelPeaks: Record<string, number>;
  channelRms: Record<string, number>;
  positionStep: number;
  positionSec: number;
  isPlaying: boolean;
  isRecording: boolean;
  countInRemaining: number;
  detectedBpm: number;
  cpuEstimateMs: number;
}

export const CHANNEL_PALETTE = [
  '#e59a2a',
  '#38bdf8',
  '#34d399',
  '#f87171',
  '#a78bfa',
  '#fb7185',
  '#facc15',
  '#2dd4bf',
];

export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyStep(): StepEvent {
  return {
    active: false,
    velocity: 100,
    probability: 100,
    ratchet: 1,
    pitchOffset: 0,
  };
}

export function linearToDb(gain: number): number {
  if (gain <= 0.0001) return -Infinity;
  return 20 * Math.log10(gain);
}

export function formatDb(gain: number): string {
  const db = linearToDb(gain);
  if (!Number.isFinite(db) || db < -60) return '-inf';
  const rounded = Math.round(db * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function createDefaultEffects(): EffectSlot[] {
  return [
    {
      id: uid('fx'),
      kind: 'eq3',
      enabled: true,
      params: { lowDb: 0, midDb: 0, highDb: 0, midFreq: 1200 },
    },
    {
      id: uid('fx'),
      kind: 'compressor',
      enabled: false,
      params: { thresholdDb: -18, ratio: 4, attack: 0.01, release: 0.16 },
    },
    {
      id: uid('fx'),
      kind: 'saturation',
      enabled: false,
      params: { drive: 0.25, mix: 0.5 },
    },
    {
      id: uid('fx'),
      kind: 'chorus',
      enabled: false,
      params: { rate: 1.4, depth: 0.003, mix: 0.35 },
    },
  ];
}
