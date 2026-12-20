import {
  CHANNEL_PALETTE,
  Channel,
  MidiNote,
  MixerChannel,
  PROJECT_FORMAT,
  PROJECT_SCHEMA_VERSION,
  Pattern,
  PatternChannelData,
  StepEvent,
  UniversalProject,
  createDefaultEffects,
  createEmptyStep,
  uid,
} from './types';

function makeSteps(length: number, indices: number[], velocity = 108): StepEvent[] {
  return Array.from({ length }, (_, idx) => {
    const step = createEmptyStep();
    if (indices.includes(idx)) {
      step.active = true;
      step.velocity = idx % 4 === 0 ? Math.min(127, velocity + 10) : velocity;
    }
    return step;
  });
}

function makeNote(pitch: number, startStep: number, durationSteps: number, velocity = 98): MidiNote {
  return {
    id: uid('note'),
    pitch,
    startStep,
    durationSteps,
    velocity,
  };
}

function createCoreChannels(): { channels: Channel[]; mixerChannels: MixerChannel[] } {
  const specs: Array<{
    name: string;
    kind: Channel['kind'];
    color: string;
    volume: number;
    pan: number;
    presetName: string;
    params: Channel['params'];
    sendDelay?: number;
    sendReverb?: number;
  }> = [
    {
      name: 'Kick',
      kind: 'drum',
      color: CHANNEL_PALETTE[0],
      volume: 0.95,
      pan: 0,
      presetName: 'Punch Kick',
      params: { voice: 'kick', pitchHz: 54, decay: 0.28, tone: 0.45, drive: 0.28, snap: 0.65 },
    },
    {
      name: 'Snare',
      kind: 'drum',
      color: CHANNEL_PALETTE[3],
      volume: 0.8,
      pan: 0,
      presetName: 'Tight Snare',
      sendReverb: 0.16,
      params: { voice: 'snare', pitchHz: 185, decay: 0.18, tone: 0.58, drive: 0.2, snap: 0.72 },
    },
    {
      name: 'Hi-Hat',
      kind: 'drum',
      color: CHANNEL_PALETTE[6],
      volume: 0.62,
      pan: 0.12,
      presetName: 'Closed Hat',
      sendDelay: 0.08,
      params: { voice: 'hihatClosed', pitchHz: 420, decay: 0.07, tone: 0.75, drive: 0.12, snap: 0.5 },
    },
    {
      name: 'Bass',
      kind: 'subtractive',
      color: CHANNEL_PALETTE[1],
      volume: 0.82,
      pan: 0,
      presetName: 'Warm Mono Bass',
      params: {
        osc1Wave: 'sawtooth',
        osc2Wave: 'triangle',
        osc2DetuneCents: 6,
        osc2Semitones: -12,
        oscMix: 0.42,
        subLevel: 0.5,
        filterType: 'lowpass',
        filterCutoff: 620,
        filterResonance: 2.8,
        filterEnvAmount: 1400,
        attack: 0.008,
        decay: 0.2,
        sustain: 0.45,
        release: 0.16,
        lfoRate: 0.4,
        lfoDepth: 0,
      },
    },
    {
      name: 'Keys',
      kind: 'fm',
      color: CHANNEL_PALETTE[2],
      volume: 0.66,
      pan: -0.1,
      presetName: 'Glass FM E-Piano',
      sendDelay: 0.2,
      sendReverb: 0.28,
      params: {
        carrierWave: 'sine',
        modulatorWave: 'sine',
        harmonicity: 2,
        modIndex: 220,
        modDecay: 0.35,
        attack: 0.01,
        decay: 0.45,
        sustain: 0.32,
        release: 0.55,
        filterCutoff: 6800,
      },
    },
    {
      name: 'Pad',
      kind: 'wavetable',
      color: CHANNEL_PALETTE[4],
      volume: 0.56,
      pan: 0.08,
      presetName: 'Harmonic Air',
      sendDelay: 0.26,
      sendReverb: 0.42,
      params: {
        harmonics: [1, 0.55, 0.32, 0.22, 0.12, 0.08, 0.04, 0.02],
        detuneCents: 11,
        filterCutoff: 2400,
        filterResonance: 1.4,
        attack: 0.22,
        decay: 0.5,
        sustain: 0.72,
        release: 0.85,
      },
    },
  ];

  const channels: Channel[] = [];
  const mixerChannels: MixerChannel[] = [];

  for (const s of specs) {
    const mxId = uid('mx');
    mixerChannels.push({
      id: mxId,
      name: s.name,
      color: s.color,
      volume: s.volume,
      pan: s.pan,
      mute: false,
      solo: false,
      phaseInvert: false,
      sendDelay: s.sendDelay ?? 0,
      sendReverb: s.sendReverb ?? 0,
      effects: createDefaultEffects(),
    });
    channels.push({
      id: uid('ch'),
      name: s.name,
      kind: s.kind,
      color: s.color,
      mixerChannelId: mxId,
      volume: 1,
      pan: 0,
      mute: false,
      solo: false,
      octaveOffset: 0,
      params: s.params,
      presetName: s.presetName,
    });
  }

  return { channels, mixerChannels };
}

export type TemplateId = 'blank' | 'groove' | 'ambient' | 'breakbeat';

export function createProjectFromTemplate(template: TemplateId): UniversalProject {
  const { channels, mixerChannels } = createCoreChannels();
  const [kick, snare, hat, bass, keys, pad] = channels;
  const now = new Date().toISOString();

  const makeBlankPatternData = (len: number): Record<string, PatternChannelData> => {
    const out: Record<string, PatternChannelData> = {};
    for (const ch of channels) {
      out[ch.id] = {
        channelId: ch.id,
        steps: makeSteps(len, []),
        notes: [],
      };
    }
    return out;
  };

  let title = 'Untitled Session';
  let bpm = 120;
  let swing = 12;
  let keyRoot: UniversalProject['metadata']['keySignature']['root'] = 'A';
  let keyScale: UniversalProject['metadata']['keySignature']['scale'] = 'minor';
  const patterns: Pattern[] = [];

  if (template === 'blank') {
    title = 'Blank Session';
    bpm = 120;
    swing = 0;
    patterns.push({
      id: uid('pat'),
      name: 'Pattern 1',
      color: CHANNEL_PALETTE[0],
      lengthSteps: 16,
      channelData: makeBlankPatternData(16),
    });
  } else if (template === 'groove') {
    title = 'House Sketch';
    bpm = 122;
    swing = 16;
    const p1 = makeBlankPatternData(16);
    p1[kick.id].steps = makeSteps(16, [0, 4, 8, 12], 116);
    p1[snare.id].steps = makeSteps(16, [4, 12], 98);
    p1[hat.id].steps = makeSteps(16, [2, 6, 10, 14, 15], 88);
    p1[hat.id].steps[15].probability = 65;
    p1[bass.id].notes = [
      makeNote(45, 0, 1.5, 112),
      makeNote(45, 3, 1, 96),
      makeNote(48, 6, 1.5, 106),
      makeNote(43, 8, 1.5, 110),
      makeNote(43, 11, 1, 94),
      makeNote(40, 14, 1.5, 104),
    ];
    p1[keys.id].notes = [
      makeNote(57, 2, 1.5, 86),
      makeNote(60, 2, 1.5, 82),
      makeNote(64, 2, 1.5, 84),
      makeNote(55, 10, 1.5, 86),
      makeNote(59, 10, 1.5, 80),
      makeNote(62, 10, 1.5, 84),
    ];
    patterns.push({
      id: uid('pat'),
      name: 'Main Groove',
      color: CHANNEL_PALETTE[0],
      lengthSteps: 16,
      channelData: p1,
    });

    const p2 = makeBlankPatternData(16);
    p2[kick.id].steps = makeSteps(16, [0, 4, 8, 12], 114);
    p2[hat.id].steps = makeSteps(16, [2, 6, 10, 14], 84);
    p2[pad.id].notes = [
      makeNote(57, 0, 16, 78),
      makeNote(60, 0, 16, 72),
      makeNote(64, 0, 16, 76),
      makeNote(67, 0, 16, 70),
    ];
    patterns.push({
      id: uid('pat'),
      name: 'Chord Swell',
      color: CHANNEL_PALETTE[4],
      lengthSteps: 16,
      channelData: p2,
    });
  } else if (template === 'ambient') {
    title = 'Drift Study';
    bpm = 88;
    swing = 0;
    keyRoot = 'D';
    keyScale = 'dorian';
    const p1 = makeBlankPatternData(32);
    p1[kick.id].steps = makeSteps(32, [0, 14, 24], 88);
    p1[hat.id].steps = makeSteps(32, [4, 10, 18, 28], 66);
    p1[pad.id].notes = [
      makeNote(50, 0, 16, 82),
      makeNote(57, 0, 16, 74),
      makeNote(62, 0, 16, 78),
      makeNote(65, 0, 16, 70),
      makeNote(48, 16, 16, 80),
      makeNote(55, 16, 16, 74),
      makeNote(60, 16, 16, 76),
      makeNote(64, 16, 16, 72),
    ];
    p1[keys.id].notes = [
      makeNote(69, 2, 3, 74),
      makeNote(72, 6, 2.5, 68),
      makeNote(74, 12, 3.5, 76),
      makeNote(67, 18, 3, 72),
      makeNote(69, 22, 2.5, 66),
      makeNote(72, 28, 3, 74),
    ];
    patterns.push({
      id: uid('pat'),
      name: 'Atmosphere A',
      color: CHANNEL_PALETTE[4],
      lengthSteps: 32,
      channelData: p1,
    });
  } else {
    title = 'Breakbeat Lab';
    bpm = 138;
    swing = 18;
    keyRoot = 'F';
    keyScale = 'phrygian';
    const p1 = makeBlankPatternData(16);
    p1[kick.id].steps = makeSteps(16, [0, 10], 122);
    p1[snare.id].steps = makeSteps(16, [4, 7, 12, 15], 106);
    p1[snare.id].steps[7].velocity = 58;
    p1[snare.id].steps[15].ratchet = 2;
    p1[hat.id].steps = makeSteps(16, [0, 2, 4, 6, 8, 10, 12, 14], 84);
    p1[bass.id].notes = [
      makeNote(41, 0, 2.5, 114),
      makeNote(41, 3, 1, 92),
      makeNote(42, 6, 2, 104),
      makeNote(41, 10, 2, 114),
      makeNote(44, 13, 2, 102),
    ];
    patterns.push({
      id: uid('pat'),
      name: 'Break A',
      color: CHANNEL_PALETTE[3],
      lengthSteps: 16,
      channelData: p1,
    });
  }

  const tracks = [
    {
      id: uid('trk'),
      name: 'Drums & Groove',
      kind: 'pattern' as const,
      color: CHANNEL_PALETTE[0],
      mute: false,
      solo: false,
      armed: false,
      height: 58,
      mixerChannelId: mixerChannels[0].id,
    },
    {
      id: uid('trk'),
      name: 'Harmony & Keys',
      kind: 'pattern' as const,
      color: CHANNEL_PALETTE[4],
      mute: false,
      solo: false,
      armed: false,
      height: 58,
      mixerChannelId: mixerChannels[4].id,
    },
    {
      id: uid('trk'),
      name: 'Audio Track 1',
      kind: 'audio' as const,
      color: CHANNEL_PALETTE[7],
      mute: false,
      solo: false,
      armed: false,
      height: 58,
      mixerChannelId: mixerChannels[5].id,
    },
  ];

  const clips =
    template === 'blank'
      ? []
      : patterns.length > 1
        ? [
            {
              id: uid('clip'),
              trackId: tracks[0].id,
              kind: 'pattern' as const,
              name: patterns[0].name,
              color: patterns[0].color,
              startStep: 0,
              lengthSteps: 16,
              patternId: patterns[0].id,
            },
            {
              id: uid('clip'),
              trackId: tracks[0].id,
              kind: 'pattern' as const,
              name: patterns[0].name,
              color: patterns[0].color,
              startStep: 16,
              lengthSteps: 16,
              patternId: patterns[0].id,
            },
            {
              id: uid('clip'),
              trackId: tracks[0].id,
              kind: 'pattern' as const,
              name: patterns[0].name,
              color: patterns[0].color,
              startStep: 32,
              lengthSteps: 16,
              patternId: patterns[0].id,
            },
            {
              id: uid('clip'),
              trackId: tracks[1].id,
              kind: 'pattern' as const,
              name: patterns[1].name,
              color: patterns[1].color,
              startStep: 16,
              lengthSteps: 16,
              patternId: patterns[1].id,
            },
            {
              id: uid('clip'),
              trackId: tracks[1].id,
              kind: 'pattern' as const,
              name: patterns[1].name,
              color: patterns[1].color,
              startStep: 32,
              lengthSteps: 16,
              patternId: patterns[1].id,
            },
          ]
        : [
            {
              id: uid('clip'),
              trackId: tracks[0].id,
              kind: 'pattern' as const,
              name: patterns[0].name,
              color: patterns[0].color,
              startStep: 0,
              lengthSteps: patterns[0].lengthSteps,
              patternId: patterns[0].id,
            },
            {
              id: uid('clip'),
              trackId: tracks[0].id,
              kind: 'pattern' as const,
              name: patterns[0].name,
              color: patterns[0].color,
              startStep: patterns[0].lengthSteps,
              lengthSteps: patterns[0].lengthSteps,
              patternId: patterns[0].id,
            },
          ];

  const autoLaneId = uid('auto');
  return {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: uid('proj'),
    metadata: {
      title,
      author: '',
      createdAt: now,
      updatedAt: now,
      bpm,
      timeSignature: { numerator: 4, denominator: 4 },
      swing,
      keySignature: { root: keyRoot, scale: keyScale },
      notes: '',
    },
    transport: {
      loopEnabled: true,
      loopStartBar: 0,
      loopEndBar: 4,
      mode: 'pattern',
      metronomeEnabled: false,
      countInBars: 0,
    },
    channels,
    patterns,
    activePatternId: patterns[0].id,
    tracks,
    clips,
    automationLanes: [
      {
        id: autoLaneId,
        name: 'Master Volume',
        target: { type: 'masterVolume' },
        color: CHANNEL_PALETTE[5],
        enabled: false,
        points: [
          { id: uid('pt'), step: 0, value: 0.72, curve: 'linear' },
          { id: uid('pt'), step: 32, value: 0.88, curve: 'linear' },
          { id: uid('pt'), step: 64, value: 0.72, curve: 'linear' },
        ],
      },
    ],
    markers: [
      { id: uid('mk'), name: 'Intro', step: 0, color: '#e59a2a' },
      { id: uid('mk'), name: 'Main', step: 16, color: '#38bdf8' },
    ],
    mixer: {
      channels: mixerChannels,
      master: {
        volume: 0.88,
        mute: false,
        limiterEnabled: true,
        limiterCeilingDb: -1,
        eqLowDb: 0,
        eqMidDb: 0,
        eqHighDb: 0.5,
        compEnabled: false,
        compThresholdDb: -14,
        compRatio: 2.5,
        delayTimeSec: 0.375,
        delayFeedback: 0.38,
        delayMix: 0.45,
        reverbDecaySec: 2.1,
        reverbMix: 0.5,
      },
    },
    assets: [],
    externalPlugins: [],
  };
}
