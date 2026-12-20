import { MidiNote, uid } from './types';

function writeVarLen(value: number): number[] {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function writeU32(val: number): number[] {
  return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
}

function writeU16(val: number): number[] {
  return [(val >>> 8) & 0xff, val & 0xff];
}

/**
 * Pure TypeScript Standard MIDI File (Format 0) exporter.
 */
export function exportNotesToMidiBlob(notes: MidiNote[], bpm: number, trackName = 'Slutty Rabbit Pattern'): Blob {
  const ticksPerQuarter = 480;
  const ticksPerStep = ticksPerQuarter / 4; // 16th-note step = 120 ticks

  interface Ev {
    tick: number;
    bytes: number[];
    order: number;
  }

  const events: Ev[] = [];
  const mpqn = Math.round(60_000_000 / Math.max(30, Math.min(300, bpm)));
  events.push({
    tick: 0,
    order: 0,
    bytes: [0xff, 0x51, 0x03, (mpqn >>> 16) & 0xff, (mpqn >>> 8) & 0xff, mpqn & 0xff],
  });

  const nameBytes = Array.from(new TextEncoder().encode(trackName));
  events.push({
    tick: 0,
    order: 1,
    bytes: [0xff, 0x03, ...writeVarLen(nameBytes.length), ...nameBytes],
  });

  for (const note of notes) {
    const startTick = Math.max(0, Math.round(note.startStep * ticksPerStep));
    const endTick = Math.max(startTick + 12, Math.round((note.startStep + note.durationSteps) * ticksPerStep));
    const pitch = Math.max(0, Math.min(127, Math.round(note.pitch)));
    const vel = Math.max(1, Math.min(127, Math.round(note.velocity)));
    events.push({ tick: startTick, order: 3, bytes: [0x90, pitch, vel] });
    events.push({ tick: endTick, order: 2, bytes: [0x80, pitch, 0] });
  }

  events.sort((a, b) => (a.tick === b.tick ? a.order - b.order : a.tick - b.tick));

  const trackBytes: number[] = [];
  let lastTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - lastTick);
    trackBytes.push(...writeVarLen(delta), ...ev.bytes);
    lastTick = ev.tick;
  }
  // End of track
  trackBytes.push(0x00, 0xff, 0x2f, 0x00);

  const fileBytes = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, ...writeU32(6), ...writeU16(0), ...writeU16(1), ...writeU16(ticksPerQuarter),
    0x4d, 0x54, 0x72, 0x6b, ...writeU32(trackBytes.length), ...trackBytes,
  ]);

  return new Blob([fileBytes], { type: 'audio/midi' });
}

/**
 * Pure TypeScript Standard MIDI File (Format 0/1) note importer.
 */
export function parseMidiArrayBuffer(buffer: ArrayBuffer): { notes: MidiNote[]; bpm?: number } {
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  const readU32 = () => {
    const v = ((bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]) >>> 0;
    pos += 4;
    return v;
  };
  const readU16 = () => {
    const v = (bytes[pos] << 8) | bytes[pos + 1];
    pos += 2;
    return v;
  };
  const readVarLen = () => {
    let val = 0;
    while (pos < bytes.length) {
      const b = bytes[pos++];
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return val;
  };

  if (bytes.length < 14 || String.fromCharCode(...bytes.slice(0, 4)) !== 'MThd') {
    throw new Error('Not a valid Standard MIDI File (.mid).');
  }
  pos = 4;
  const headerLen = readU32();
  readU16(); // format
  const trackCount = readU16();
  const division = readU16();
  const tpq = division & 0x7fff || 480;
  pos = 8 + headerLen;

  const notes: MidiNote[] = [];
  let bpm: number | undefined;

  for (let t = 0; t < trackCount && pos + 8 <= bytes.length; t++) {
    const id = String.fromCharCode(...bytes.slice(pos, pos + 4));
    pos += 4;
    const len = readU32();
    const endPos = Math.min(bytes.length, pos + len);
    if (id !== 'MTrk') {
      pos = endPos;
      continue;
    }

    let tick = 0;
    let runningStatus = 0;
    const active = new Map<number, { startTick: number; velocity: number }[]>();

    while (pos < endPos) {
      tick += readVarLen();
      let status = bytes[pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        const metaType = bytes[pos++];
        const metaLen = readVarLen();
        if (metaType === 0x51 && metaLen === 3 && pos + 3 <= endPos) {
          const mpqn = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
          if (mpqn > 0) bpm = Math.round(60_000_000 / mpqn);
        }
        pos += metaLen;
      } else if (status === 0xf0 || status === 0xf7) {
        const sysLen = readVarLen();
        pos += sysLen;
      } else {
        const cmd = status & 0xf0;
        const d1 = bytes[pos++];
        const d2 = cmd === 0xc0 || cmd === 0xd0 ? 0 : bytes[pos++];

        if (cmd === 0x90 && d2 > 0) {
          const list = active.get(d1) ?? [];
          list.push({ startTick: tick, velocity: d2 });
          active.set(d1, list);
        } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
          const list = active.get(d1);
          if (list && list.length > 0) {
            const on = list.shift()!;
            const startStep = (on.startTick / tpq) * 4;
            const durationSteps = Math.max(0.25, ((tick - on.startTick) / tpq) * 4);
            notes.push({
              id: uid('note'),
              pitch: d1,
              startStep: Number(startStep.toFixed(3)),
              durationSteps: Number(durationSteps.toFixed(3)),
              velocity: on.velocity,
            });
          }
        }
      }
    }
    pos = endPos;
  }

  return { notes, bpm };
}

export interface MidiDeviceSummary {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export async function connectWebMidi(
  onNoteOn: (pitch: number, velocity: number, deviceName: string) => void,
  onNoteOff: (pitch: number) => void,
  onCc?: (cc: number, value: number) => void,
): Promise<{ supported: boolean; devices: MidiDeviceSummary[]; error?: string }> {
  const nav = navigator as Navigator & {
    requestMIDIAccess?: (opts?: { sysex: boolean }) => Promise<{
      inputs: Map<
        string,
        {
          id: string;
          name?: string;
          manufacturer?: string;
          state: string;
          onmidimessage: ((event: { data: Uint8Array }) => void) | null;
        }
      >;
    }>;
  };
  if (typeof nav.requestMIDIAccess !== 'function') {
    return {
      supported: false,
      devices: [],
      error: 'Web MIDI API is not supported in this browser (Chromium recommended).',
    };
  }
  try {
    const access = await nav.requestMIDIAccess({ sysex: false });
    const devices: MidiDeviceSummary[] = [];
    access.inputs.forEach((input) => {
      const name = input.name || 'MIDI Controller';
      devices.push({
        id: input.id,
        name,
        manufacturer: input.manufacturer || 'Hardware',
        state: input.state,
      });
      input.onmidimessage = (ev) => {
        if (!ev.data || ev.data.length < 2) return;
        const status = ev.data[0];
        const data1 = ev.data[1];
        const data2 = ev.data[2] ?? 0;
        const cmd = status & 0xf0;
        if (cmd === 0x90 && data2 > 0) {
          onNoteOn(data1, data2, name);
        } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
          onNoteOff(data1);
        } else if (cmd === 0xb0 && onCc) {
          onCc(data1, data2);
        }
      };
    });
    return { supported: true, devices };
  } catch (err) {
    return {
      supported: true,
      devices: [],
      error: err instanceof Error ? err.message : 'MIDI access was denied.',
    };
  }
}
