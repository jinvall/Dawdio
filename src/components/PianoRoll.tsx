import { Download, Trash2, Upload } from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { exportNotesToMidiBlob, parseMidiArrayBuffer } from '../engine/midiEngine';
import {
  CHORD_TYPES,
  NOTE_NAMES,
  SCALE_LABELS,
  arpeggiateNotes,
  humanizeNotes,
  identifyChord,
  isBlackKey,
  isInScale,
  midiToName,
  quantizeNotes,
  transposeNotes,
} from '../engine/musicTheory';
import {
  MidiNote,
  NoteName,
  Pattern,
  ScaleName,
  UniversalProject,
  uid,
} from '../engine/types';

interface PianoRollProps {
  project: UniversalProject;
  activePattern: Pattern;
  selectedChannelId: string;
  currentStep: number;
  isPlaying: boolean;
  onSelectChannel: (channelId: string) => void;
  onAudition: (channelId: string, midi: number, velocity?: number) => void;
  onUpdateProject: (fn: (prev: UniversalProject) => UniversalProject) => void;
}

const MIN_MIDI = 36; // C2
const MAX_MIDI = 84; // C6
const ROW_HEIGHT = 18;
const STEP_WIDTH = 34;

export function PianoRoll({
  project,
  activePattern,
  selectedChannelId,
  currentStep,
  isPlaying,
  onSelectChannel,
  onAudition,
  onUpdateProject,
}: PianoRollProps) {
  const [snapStep, setSnapStep] = useState(0.5);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [chordStamp, setChordStamp] = useState<string>('none');
  const [midiNotice, setMidiNotice] = useState<string>('');
  const fileRef = useRef<HTMLInputElement>(null);

  const channel = project.channels.find((c) => c.id === selectedChannelId) ?? project.channels[0];
  const notes = useMemo(
    () => (channel ? activePattern.channelData[channel.id]?.notes ?? [] : []),
    [activePattern, channel],
  );
  const totalSteps = activePattern.lengthSteps;
  const pitches = useMemo(() => {
    const arr: number[] = [];
    for (let m = MAX_MIDI; m >= MIN_MIDI; m--) arr.push(m);
    return arr;
  }, []);

  const detectedChord = useMemo(() => {
    if (notes.length === 0) return '';
    const refNote = selectedNoteId ? notes.find((n) => n.id === selectedNoteId) : notes[0];
    if (!refNote) return '';
    const concurrent = notes
      .filter((n) => Math.abs(n.startStep - refNote.startStep) < 0.26)
      .map((n) => n.pitch);
    return identifyChord(concurrent);
  }, [notes, selectedNoteId]);

  const setChannelNotes = (updater: (curr: MidiNote[]) => MidiNote[]) => {
    if (!channel) return;
    onUpdateProject((prev) => ({
      ...prev,
      patterns: prev.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const currData = pat.channelData[channel.id] ?? { channelId: channel.id, steps: [], notes: [] };
        return {
          ...pat,
          channelData: {
            ...pat.channelData,
            [channel.id]: { ...currData, notes: updater(currData.notes) },
          },
        };
      }),
    }));
  };

  const handleGridClick = (pitch: number, stepIndex: number) => {
    if (!channel) return;
    const quantized = Math.floor(stepIndex / Math.max(0.25, snapStep)) * Math.max(0.25, snapStep);
    const existing = notes.find(
      (n) => n.pitch === pitch && quantized >= n.startStep && quantized < n.startStep + n.durationSteps,
    );
    if (existing) {
      setChannelNotes((curr) => curr.filter((n) => n.id !== existing.id));
      if (selectedNoteId === existing.id) setSelectedNoteId(null);
      return;
    }

    onAudition(channel.id, pitch, 102);

    if (chordStamp !== 'none') {
      const def = CHORD_TYPES.find((c) => c.id === chordStamp);
      const intervals = def?.intervals ?? [0];
      const stamped = intervals
        .map((iv) => ({
          id: uid('note'),
          pitch: Math.min(127, pitch + iv),
          startStep: quantized,
          durationSteps: Math.max(1, snapStep * 2),
          velocity: 94,
        }));
      setChannelNotes((curr) => [...curr, ...stamped]);
      setSelectedNoteId(stamped[0]?.id ?? null);
    } else {
      const created: MidiNote = {
        id: uid('note'),
        pitch,
        startStep: quantized,
        durationSteps: Math.max(0.5, snapStep * 2),
        velocity: 100,
      };
      setChannelNotes((curr) => [...curr, created]);
      setSelectedNoteId(created.id);
    }
  };

  const resizeNote = (noteId: string, deltaSteps: number) => {
    setChannelNotes((curr) =>
      curr.map((n) =>
        n.id === noteId
          ? { ...n, durationSteps: Math.max(0.25, Number((n.durationSteps + deltaSteps).toFixed(2))) }
          : n,
      ),
    );
  };

  const updateNoteVelocity = (noteId: string, velocity: number) => {
    setChannelNotes((curr) =>
      curr.map((n) => (n.id === noteId ? { ...n, velocity } : n)),
    );
  };

  const handleExportMidi = () => {
    if (!channel) return;
    const blob = exportNotesToMidiBlob(notes, project.metadata.bpm, `${project.metadata.title} - ${channel.name}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${channel.name.toLowerCase().replace(/\s+/g, '-')}.mid`;
    a.click();
    URL.revokeObjectURL(url);
    setMidiNotice(`Exported ${notes.length} notes to .mid`);
  };

  const handleImportMidi = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const ab = await file.arrayBuffer();
      const parsed = parseMidiArrayBuffer(ab);
      if (parsed.notes.length === 0) {
        setMidiNotice('No note events found in MIDI file.');
        return;
      }
      setChannelNotes(() => parsed.notes);
      if (parsed.bpm && parsed.bpm >= 30 && parsed.bpm <= 300) {
        onUpdateProject((prev) => ({ ...prev, metadata: { ...prev.metadata, bpm: parsed.bpm! } }));
      }
      setMidiNotice(`Imported ${parsed.notes.length} MIDI notes`);
    } catch (err) {
      setMidiNotice(err instanceof Error ? err.message : 'Failed to parse MIDI file.');
    } finally {
      e.target.value = '';
    }
  };

  const playStep = isPlaying && project.transport.mode === 'pattern' ? currentStep % totalSteps : -1;
  const { root, scale } = project.metadata.keySignature;

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-hidden p-3 lg:p-4">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Channel"
            value={channel?.id ?? ''}
            onChange={(e) => onSelectChannel(e.target.value)}
            className="h-8 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs font-semibold text-[var(--daw-text)] focus:outline-none"
          >
            {project.channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Scale root"
            value={root}
            onChange={(e) =>
              onUpdateProject((prev) => ({
                ...prev,
                metadata: {
                  ...prev.metadata,
                  keySignature: { ...prev.metadata.keySignature, root: e.target.value as NoteName },
                },
              }))
            }
            className="h-8 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-xs text-[var(--daw-text)]"
          >
            {NOTE_NAMES.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>

          <select
            aria-label="Scale type"
            value={scale}
            onChange={(e) =>
              onUpdateProject((prev) => ({
                ...prev,
                metadata: {
                  ...prev.metadata,
                  keySignature: { ...prev.metadata.keySignature, scale: e.target.value as ScaleName },
                },
              }))
            }
            className="h-8 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
          >
            {(Object.keys(SCALE_LABELS) as ScaleName[]).map((s) => (
              <option key={s} value={s}>{SCALE_LABELS[s]}</option>
            ))}
          </select>

          <select
            aria-label="Snap grid"
            value={snapStep}
            onChange={(e) => setSnapStep(Number(e.target.value))}
            className="h-8 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-xs text-[var(--daw-text)]"
          >
            <option value={0.25}>1/64</option>
            <option value={0.5}>1/32</option>
            <option value={1}>1/16</option>
            <option value={2}>1/8</option>
            <option value={4}>1/4</option>
          </select>

          <select
            aria-label="Chord stamp"
            value={chordStamp}
            onChange={(e) => setChordStamp(e.target.value)}
            className="h-8 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
          >
            <option value="none">Single Note</option>
            {CHORD_TYPES.map((c) => (
              <option key={c.id} value={c.id}>Stamp {c.label}</option>
            ))}
          </select>

          {detectedChord && (
            <span className="font-mono text-xs text-[var(--daw-accent)]">{detectedChord}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChannelNotes((curr) => quantizeNotes(curr, snapStep))}
            className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            Quantize
          </button>
          <button
            type="button"
            onClick={() => setChannelNotes((curr) => humanizeNotes(curr))}
            className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            Humanize
          </button>
          <button
            type="button"
            onClick={() => setChannelNotes((curr) => arpeggiateNotes(curr, 0.5, 'upDown'))}
            className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            Arp
          </button>
          <button
            type="button"
            onClick={() => setChannelNotes((curr) => transposeNotes(curr, 1))}
            className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            +1st
          </button>
          <button
            type="button"
            onClick={() => setChannelNotes((curr) => transposeNotes(curr, -1))}
            className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            -1st
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            <Upload className="h-3 w-3" /> Import .mid
          </button>
          <input ref={fileRef} type="file" accept=".mid,.midi" onChange={handleImportMidi} className="hidden" />
          <button
            type="button"
            onClick={handleExportMidi}
            className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            <Download className="h-3 w-3" /> .mid
          </button>
          <button
            type="button"
            onClick={() => setChannelNotes(() => [])}
            title="Clear all notes"
            className="flex h-7 items-center rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-red-400 hover:bg-red-500/15"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {midiNotice && (
        <div className="shrink-0 text-xs text-[var(--daw-accent)]">{midiNotice}</div>
      )}

      {/* Main Scrollable Grid */}
      <div className="flex-1 overflow-auto rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)]">
        <div className="relative flex" style={{ width: 62 + totalSteps * STEP_WIDTH }}>
          {/* Piano Keys Column */}
          <div className="sticky left-0 z-10 w-[62px] shrink-0 border-r border-[var(--daw-border)] bg-[var(--daw-surface)]">
            <div className="sticky top-0 z-20 h-6 border-b border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-1.5 font-mono text-[10px] leading-6 text-[var(--daw-text-muted)]">
              Pitch
            </div>
            {pitches.map((pitch) => {
              const black = isBlackKey(pitch);
              const inScale = isInScale(pitch, root, scale);
              return (
                <button
                  key={pitch}
                  type="button"
                  onPointerDown={() => channel && onAudition(channel.id, pitch, 102)}
                  style={{ height: ROW_HEIGHT }}
                  className={`flex w-full items-center justify-between border-b border-[var(--daw-border-subtle)] px-1.5 font-mono text-[10px] transition-colors ${
                    black
                      ? 'bg-[#1a1e27] text-[#a5aebc] hover:bg-[#2a303e]'
                      : 'bg-[#e7eaf0] text-[#22262e] hover:bg-white'
                  }`}
                >
                  <span>{pitch % 12 === 0 ? midiToName(pitch) : midiToName(pitch).replace(/\d+/, '')}</span>
                  {inScale && scale !== 'chromatic' && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--daw-accent)]" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Note Grid */}
          <div className="relative flex-1">
            {/* Step Ruler */}
            <div className="sticky top-0 z-10 flex h-6 border-b border-[var(--daw-border)] bg-[var(--daw-surface-alt)]">
              {Array.from({ length: totalSteps }, (_, s) => (
                <div
                  key={s}
                  style={{ width: STEP_WIDTH }}
                  className={`shrink-0 border-r px-1 font-mono text-[10px] leading-6 tabular-nums ${
                    s % 4 === 0
                      ? 'border-[var(--daw-border)] text-[var(--daw-text)] font-semibold'
                      : 'border-[var(--daw-border-subtle)] text-[var(--daw-text-muted)]'
                  }`}
                >
                  {s % 4 === 0 ? `${Math.floor(s / 16) + 1}.${(Math.floor(s / 4) % 4) + 1}` : ''}
                </div>
              ))}
            </div>

            {/* Grid Rows */}
            <div className="relative">
              {pitches.map((pitch) => {
                const black = isBlackKey(pitch);
                const inScale = isInScale(pitch, root, scale);
                return (
                  <div
                    key={pitch}
                    style={{ height: ROW_HEIGHT }}
                    className={`flex border-b border-[var(--daw-border-subtle)] ${
                      !inScale && scale !== 'chromatic'
                        ? 'bg-black/25'
                        : black
                          ? 'bg-[var(--daw-bg)]/70'
                          : 'bg-[var(--daw-surface)]'
                    }`}
                  >
                    {Array.from({ length: totalSteps }, (_, s) => (
                      <div
                        key={s}
                        onClick={() => handleGridClick(pitch, s)}
                        style={{ width: STEP_WIDTH }}
                        className={`h-full shrink-0 cursor-crosshair border-r hover:bg-[var(--daw-accent-soft)] ${
                          s % 4 === 0 ? 'border-[var(--daw-border)]' : 'border-[var(--daw-border-subtle)]/70'
                        }`}
                      />
                    ))}
                  </div>
                );
              })}

              {/* Rendered Notes */}
              {notes.map((note) => {
                if (note.pitch < MIN_MIDI || note.pitch > MAX_MIDI) return null;
                const rowIdx = MAX_MIDI - note.pitch;
                const isSelected = note.id === selectedNoteId;
                return (
                  <div
                    key={note.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedNoteId(note.id);
                      if (channel) onAudition(channel.id, note.pitch, note.velocity);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setChannelNotes((curr) => curr.filter((n) => n.id !== note.id));
                    }}
                    style={{
                      top: rowIdx * ROW_HEIGHT + 1,
                      left: note.startStep * STEP_WIDTH + 1,
                      width: Math.max(12, note.durationSteps * STEP_WIDTH - 2),
                      height: ROW_HEIGHT - 2,
                      backgroundColor: channel?.color ?? '#e59a2a',
                      opacity: Math.max(0.45, note.velocity / 127),
                    }}
                    title={`${midiToName(note.pitch)} · Vel ${note.velocity} · Double-click to delete`}
                    className={`group absolute flex cursor-pointer items-center justify-between overflow-hidden rounded-[2px] px-1 text-[9px] font-semibold text-[#111317] ${
                      isSelected ? 'ring-1 ring-white' : ''
                    }`}
                  >
                    <span className="truncate">{midiToName(note.pitch)}</span>
                    <button
                      type="button"
                      aria-label="Extend note"
                      onClick={(e) => {
                        e.stopPropagation();
                        resizeNote(note.id, 0.5);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        resizeNote(note.id, -0.5);
                      }}
                      className="h-full w-2 shrink-0 cursor-ew-resize bg-black/25 opacity-0 group-hover:opacity-100"
                    />
                  </div>
                );
              })}

              {/* Playhead */}
              {playStep >= 0 && (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/90"
                  style={{ left: playStep * STEP_WIDTH }}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Velocity Lane */}
      <div className="shrink-0 rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] px-3 py-2">
        <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--daw-text-muted)]">
          <span>Velocity Lane</span>
          <span>
            {selectedNoteId
              ? `Selected: ${midiToName(notes.find((n) => n.id === selectedNoteId)?.pitch ?? 60)} · Drag/click bar to adjust`
              : `${notes.length} notes in ${channel?.name ?? 'channel'}`}
          </span>
        </div>
        <div className="flex h-12 items-end gap-1 overflow-x-auto">
          {notes.length === 0 ? (
            <span className="text-xs text-[var(--daw-text-muted)]">Click the grid above to compose MIDI notes.</span>
          ) : (
            [...notes]
              .sort((a, b) => a.startStep - b.startStep)
              .map((note) => (
                <input
                  key={note.id}
                  type="range"
                  min={10}
                  max={127}
                  value={note.velocity}
                  title={`${midiToName(note.pitch)} velocity: ${note.velocity}`}
                  onChange={(e) => updateNoteVelocity(note.id, Number(e.target.value))}
                  className="h-10 w-5 cursor-pointer accent-amber-500"
                  style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                />
              ))
          )}
        </div>
      </div>
    </div>
  );
}
