import { MidiNote, NoteName, ScaleName, StepEvent, createEmptyStep, uid } from './types';

export const NOTE_NAMES: NoteName[] = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
];

export const SCALE_INTERVALS: Record<ScaleName, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonicMajor: [0, 2, 4, 7, 9],
  pentatonicMinor: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
};

export const SCALE_LABELS: Record<ScaleName, string> = {
  chromatic: 'Chromatic',
  major: 'Major',
  minor: 'Natural Minor',
  harmonicMinor: 'Harmonic Minor',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  pentatonicMajor: 'Major Pentatonic',
  pentatonicMinor: 'Minor Pentatonic',
  blues: 'Blues',
};

export const CHORD_TYPES: { id: string; label: string; intervals: number[] }[] = [
  { id: 'maj', label: 'Major', intervals: [0, 4, 7] },
  { id: 'min', label: 'Minor', intervals: [0, 3, 7] },
  { id: 'dim', label: 'Dim', intervals: [0, 3, 6] },
  { id: 'aug', label: 'Aug', intervals: [0, 4, 8] },
  { id: 'sus2', label: 'Sus2', intervals: [0, 2, 7] },
  { id: 'sus4', label: 'Sus4', intervals: [0, 5, 7] },
  { id: 'maj7', label: 'Maj7', intervals: [0, 4, 7, 11] },
  { id: 'min7', label: 'Min7', intervals: [0, 3, 7, 10] },
  { id: 'dom7', label: 'Dom7', intervals: [0, 4, 7, 10] },
  { id: 'add9', label: 'Add9', intervals: [0, 4, 7, 14] },
  { id: 'min9', label: 'Min9', intervals: [0, 3, 7, 10, 14] },
];

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToName(midi: number): string {
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function isInScale(midi: number, root: NoteName, scale: ScaleName): boolean {
  if (scale === 'chromatic') return true;
  const rootPc = NOTE_NAMES.indexOf(root);
  const pc = (((midi - rootPc) % 12) + 12) % 12;
  return SCALE_INTERVALS[scale].includes(pc);
}

export function identifyChord(pitches: number[]): string {
  if (pitches.length < 2) return '';
  const uniquePcs = Array.from(new Set(pitches.map((p) => ((p % 12) + 12) % 12))).sort((a, b) => a - b);
  if (uniquePcs.length < 2) return NOTE_NAMES[uniquePcs[0]];
  if (uniquePcs.length === 2) {
    const interval = (uniquePcs[1] - uniquePcs[0] + 12) % 12;
    if (interval === 7) return `${NOTE_NAMES[uniquePcs[0]]}5`;
    return `${NOTE_NAMES[uniquePcs[0]]} + ${NOTE_NAMES[uniquePcs[1]]}`;
  }
  for (const rootPc of uniquePcs) {
    const normalized = uniquePcs.map((pc) => (pc - rootPc + 12) % 12).sort((a, b) => a - b);
    for (const chord of CHORD_TYPES) {
      const target = Array.from(new Set(chord.intervals.map((i) => i % 12))).sort((a, b) => a - b);
      if (target.length === normalized.length && target.every((v, idx) => v === normalized[idx])) {
        return `${NOTE_NAMES[rootPc]} ${chord.label}`;
      }
    }
  }
  return uniquePcs.map((pc) => NOTE_NAMES[pc]).join(' · ');
}

/**
 * Bjorklund Euclidean rhythm generator.
 * Distributes `pulses` hits as evenly as possible across `steps`.
 */
export function generateEuclidean(steps: number, pulses: number, rotation = 0): boolean[] {
  const safeSteps = Math.max(1, Math.floor(steps));
  const safePulses = Math.max(0, Math.min(safeSteps, Math.floor(pulses)));
  if (safePulses === 0) return Array(safeSteps).fill(false);
  if (safePulses === safeSteps) return Array(safeSteps).fill(true);

  const pattern: boolean[] = [];
  for (let i = 0; i < safeSteps; i++) {
    pattern.push(Math.floor(((i + 1) * safePulses) / safeSteps) > Math.floor((i * safePulses) / safeSteps));
  }
  const shift = ((rotation % safeSteps) + safeSteps) % safeSteps;
  if (shift === 0) return pattern;
  return pattern.map((_, idx) => pattern[(idx - shift + safeSteps) % safeSteps]);
}

export function applyEuclideanToSteps(
  existing: StepEvent[],
  steps: number,
  pulses: number,
  rotation = 0,
  baseVelocity = 104,
): StepEvent[] {
  const hits = generateEuclidean(steps, pulses, rotation);
  return hits.map((hit, idx) => {
    const prev = existing[idx] ?? createEmptyStep();
    return {
      ...prev,
      active: hit,
      velocity: hit ? (idx % 4 === 0 ? Math.min(127, baseVelocity + 12) : baseVelocity) : prev.velocity,
    };
  });
}

export function quantizeNotes(notes: MidiNote[], gridStep: number): MidiNote[] {
  if (gridStep <= 0) return notes;
  return notes.map((n) => ({
    ...n,
    startStep: Math.max(0, Math.round(n.startStep / gridStep) * gridStep),
    durationSteps: Math.max(gridStep * 0.5, Math.round(n.durationSteps / gridStep) * gridStep),
  }));
}

export function humanizeNotes(notes: MidiNote[], timingAmount = 0.08, velocityAmount = 14): MidiNote[] {
  return notes.map((n) => {
    const dt = (Math.random() * 2 - 1) * timingAmount;
    const dv = Math.round((Math.random() * 2 - 1) * velocityAmount);
    return {
      ...n,
      startStep: Math.max(0, Number((n.startStep + dt).toFixed(3))),
      velocity: Math.max(24, Math.min(127, n.velocity + dv)),
    };
  });
}

export function arpeggiateNotes(
  notes: MidiNote[],
  stepSize = 0.5,
  mode: 'up' | 'down' | 'upDown' = 'up',
): MidiNote[] {
  if (notes.length < 2) return notes;
  const start = Math.min(...notes.map((n) => n.startStep));
  const end = Math.max(...notes.map((n) => n.startStep + n.durationSteps));
  const pitches = Array.from(new Set(notes.map((n) => n.pitch))).sort((a, b) => a - b);
  let seq = [...pitches];
  if (mode === 'down') seq = seq.reverse();
  if (mode === 'upDown' && seq.length > 2) seq = [...seq, ...seq.slice(1, -1).reverse()];

  const avgVel = Math.round(notes.reduce((sum, n) => sum + n.velocity, 0) / notes.length);
  const result: MidiNote[] = [];
  let cursor = start;
  let i = 0;
  while (cursor + 0.01 < end) {
    result.push({
      id: uid('note'),
      pitch: seq[i % seq.length],
      startStep: Number(cursor.toFixed(3)),
      durationSteps: Number(Math.min(stepSize * 0.9, end - cursor).toFixed(3)),
      velocity: avgVel,
    });
    cursor += stepSize;
    i++;
  }
  return result;
}

export function transposeNotes(notes: MidiNote[], semitones: number): MidiNote[] {
  return notes.map((n) => ({
    ...n,
    pitch: Math.max(0, Math.min(127, n.pitch + semitones)),
  }));
}

export function stepsPerBar(numerator: number, denominator: number): number {
  return Math.max(4, Math.round(numerator * (16 / denominator)));
}

export function formatPosition(
  positionStep: number,
  numerator: number,
  denominator: number,
): string {
  const spb = stepsPerBar(numerator, denominator);
  const stepsPerBeat = 16 / denominator;
  const safeStep = Math.max(0, positionStep);
  const bar = Math.floor(safeStep / spb) + 1;
  const beat = Math.floor((safeStep % spb) / stepsPerBeat) + 1;
  const tick = Math.floor(((safeStep % stepsPerBeat) / stepsPerBeat) * 96);
  return `${String(bar).padStart(3, '0')}.${beat}.${String(tick).padStart(2, '0')}`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}
