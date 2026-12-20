import { Copy, Plus, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { applyEuclideanToSteps } from '../engine/musicTheory';
import { STUDIO_MEDIA } from '../engine/studioMedia';
import {
  CHANNEL_PALETTE,
  Channel,
  InstrumentKind,
  Pattern,
  StepEvent,
  UniversalProject,
  createEmptyStep,
  uid,
} from '../engine/types';
import { StudioBackdropImage } from './StudioBackdropImage';

interface ChannelRackProps {
  project: UniversalProject;
  activePattern: Pattern;
  selectedChannelId: string;
  currentStep: number;
  isPlaying: boolean;
  onSelectChannel: (channelId: string) => void;
  onOpenPianoRoll: (channelId: string) => void;
  onOpenInstrument: (channelId: string) => void;
  onAudition: (channelId: string, pitch?: number) => void;
  onUpdateProject: (fn: (prev: UniversalProject) => UniversalProject) => void;
  onAddChannel: (kind: InstrumentKind) => void;
}

export function ChannelRack({
  project,
  activePattern,
  selectedChannelId,
  currentStep,
  isPlaying,
  onSelectChannel,
  onOpenPianoRoll,
  onOpenInstrument,
  onAudition,
  onUpdateProject,
  onAddChannel,
}: ChannelRackProps) {
  const [selectedStep, setSelectedStep] = useState<{ channelId: string; index: number } | null>(null);
  const [euclidPulses, setEuclidPulses] = useState(5);
  const [euclidRot, setEuclidRot] = useState(0);
  const [showAddMenu, setShowAddMenu] = useState(false);

  const toggleStep = (channelId: string, stepIdx: number) => {
    onUpdateProject((prev) => ({
      ...prev,
      patterns: prev.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const chData = pat.channelData[channelId] ?? {
          channelId,
          steps: Array.from({ length: pat.lengthSteps }, () => createEmptyStep()),
          notes: [],
        };
        const nextSteps = [...chData.steps];
        while (nextSteps.length < pat.lengthSteps) nextSteps.push(createEmptyStep());
        const current = nextSteps[stepIdx] ?? createEmptyStep();
        nextSteps[stepIdx] = { ...current, active: !current.active };
        if (!current.active) onAudition(channelId, 60 + current.pitchOffset);
        return {
          ...pat,
          channelData: {
            ...pat.channelData,
            [channelId]: { ...chData, steps: nextSteps },
          },
        };
      }),
    }));
    setSelectedStep({ channelId, index: stepIdx });
    onSelectChannel(channelId);
  };

  const updateStepProp = (
    channelId: string,
    stepIdx: number,
    patch: Partial<StepEvent>,
  ) => {
    onUpdateProject((prev) => ({
      ...prev,
      patterns: prev.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const chData = pat.channelData[channelId];
        if (!chData) return pat;
        const nextSteps = [...chData.steps];
        nextSteps[stepIdx] = { ...(nextSteps[stepIdx] ?? createEmptyStep()), ...patch };
        return {
          ...pat,
          channelData: {
            ...pat.channelData,
            [channelId]: { ...chData, steps: nextSteps },
          },
        };
      }),
    }));
  };

  const applyEuclidean = () => {
    onUpdateProject((prev) => ({
      ...prev,
      patterns: prev.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const chData = pat.channelData[selectedChannelId] ?? {
          channelId: selectedChannelId,
          steps: [],
          notes: [],
        };
        const nextSteps = applyEuclideanToSteps(chData.steps, pat.lengthSteps, euclidPulses, euclidRot);
        return {
          ...pat,
          channelData: {
            ...pat.channelData,
            [selectedChannelId]: { ...chData, steps: nextSteps },
          },
        };
      }),
    }));
  };

  const setPatternLength = (len: number) => {
    onUpdateProject((prev) => ({
      ...prev,
      patterns: prev.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const nextChannelData = { ...pat.channelData };
        for (const ch of prev.channels) {
          const data = nextChannelData[ch.id] ?? { channelId: ch.id, steps: [], notes: [] };
          const steps = [...data.steps];
          while (steps.length < len) steps.push(createEmptyStep());
          nextChannelData[ch.id] = { ...data, steps: steps.slice(0, len) };
        }
        return { ...pat, lengthSteps: len, channelData: nextChannelData };
      }),
    }));
  };

  const addPattern = () => {
    const newId = uid('pat');
    const idx = project.patterns.length + 1;
    onUpdateProject((prev) => {
      const blankData: Pattern['channelData'] = {};
      for (const ch of prev.channels) {
        blankData[ch.id] = {
          channelId: ch.id,
          steps: Array.from({ length: 16 }, () => createEmptyStep()),
          notes: [],
        };
      }
      return {
        ...prev,
        activePatternId: newId,
        patterns: [
          ...prev.patterns,
          {
            id: newId,
            name: `Pattern ${idx}`,
            color: CHANNEL_PALETTE[(idx - 1) % CHANNEL_PALETTE.length],
            lengthSteps: 16,
            channelData: blankData,
          },
        ],
      };
    });
  };

  const duplicatePattern = () => {
    const cloneId = uid('pat');
    onUpdateProject((prev) => {
      const src = prev.patterns.find((p) => p.id === activePattern.id);
      if (!src) return prev;
      const cloned: Pattern = JSON.parse(JSON.stringify(src));
      cloned.id = cloneId;
      cloned.name = `${src.name} (Var)`;
      return {
        ...prev,
        activePatternId: cloneId,
        patterns: [...prev.patterns, cloned],
      };
    });
  };

  const clearChannel = (channelId: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      patterns: prev.patterns.map((pat) => {
        if (pat.id !== activePattern.id) return pat;
        const chData = pat.channelData[channelId];
        if (!chData) return pat;
        return {
          ...pat,
          channelData: {
            ...pat.channelData,
            [channelId]: {
              ...chData,
              steps: Array.from({ length: pat.lengthSteps }, () => createEmptyStep()),
              notes: [],
            },
          },
        };
      }),
    }));
  };

  const toggleMuteSolo = (channelId: string, field: 'mute' | 'solo') => {
    onUpdateProject((prev) => ({
      ...prev,
      channels: prev.channels.map((c) => (c.id === channelId ? { ...c, [field]: !c[field] } : c)),
    }));
  };

  const inspectedStepData =
    selectedStep && activePattern.channelData[selectedStep.channelId]?.steps[selectedStep.index];
  const inspectedChannel = selectedStep
    ? project.channels.find((c) => c.id === selectedStep.channelId)
    : null;
  const playStep = isPlaying && project.transport.mode === 'pattern' ? Math.floor(currentStep) % activePattern.lengthSteps : -1;

  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-3 lg:p-4">
      {/* Compact Realistic Drum Hardware Header */}
      <div className="relative overflow-hidden rounded-lg border border-[var(--daw-border)]">
        <StudioBackdropImage
          src={STUDIO_MEDIA.drumPads}
          alt="Hardware drum machine velocity pads on a slate studio desk"
          scrimClassName="bg-gradient-to-r from-[#0e1014]/94 via-[#0e1014]/82 to-[#0e1014]/45"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-[#f3f5f8]">Channel Rack &amp; Step Sequencer</h2>
            <p className="text-xs text-[#b7bfcc]">
              {activePattern.name} · {activePattern.lengthSteps} steps · Click pads to audition or toggle steps
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Active pattern"
              value={activePattern.id}
              onChange={(e) => onUpdateProject((prev) => ({ ...prev, activePatternId: e.target.value }))}
              className="h-8 rounded-md border border-white/15 bg-[#15181f]/90 px-2.5 text-xs font-medium text-[#f3f5f8] focus:outline-none"
            >
              {project.patterns.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.lengthSteps})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addPattern}
              className="flex h-8 items-center gap-1 rounded-md border border-white/15 bg-[#15181f]/90 px-2.5 text-xs font-medium text-[#f3f5f8] hover:bg-[#222733]"
            >
              <Plus className="h-3.5 w-3.5" /> New
            </button>
            <button
              type="button"
              onClick={duplicatePattern}
              title="Duplicate Pattern"
              className="flex h-8 items-center gap-1 rounded-md border border-white/15 bg-[#15181f]/90 px-2.5 text-xs font-medium text-[#f3f5f8] hover:bg-[#222733]"
            >
              <Copy className="h-3.5 w-3.5" /> Clone
            </button>
            <select
              aria-label="Pattern length"
              value={activePattern.lengthSteps}
              onChange={(e) => setPatternLength(Number(e.target.value))}
              className="h-8 rounded-md border border-white/15 bg-[#15181f]/90 px-2 font-mono text-xs text-[#f3f5f8] focus:outline-none"
            >
              <option value={8}>8 steps</option>
              <option value={16}>16 steps</option>
              <option value={32}>32 steps</option>
              <option value={64}>64 steps</option>
            </select>
          </div>
        </div>
      </div>

      {/* Step Sequencer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-medium text-[var(--daw-text)]">Euclidean Generator</span>
          <label className="flex items-center gap-1.5 text-[var(--daw-text-muted)]">
            <span>Pulses</span>
            <input
              type="number"
              min={0}
              max={activePattern.lengthSteps}
              value={euclidPulses}
              onChange={(e) => setEuclidPulses(Math.max(0, Math.min(activePattern.lengthSteps, Number(e.target.value) || 0)))}
              className="w-12 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--daw-text)]"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[var(--daw-text-muted)]">
            <span>Rotate</span>
            <input
              type="number"
              min={0}
              max={activePattern.lengthSteps - 1}
              value={euclidRot}
              onChange={(e) => setEuclidRot(Math.max(0, Number(e.target.value) || 0))}
              className="w-11 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-1.5 py-0.5 font-mono text-xs tabular-nums text-[var(--daw-text)]"
            />
          </label>
          <button
            type="button"
            onClick={applyEuclidean}
            className="flex h-7 items-center gap-1.5 rounded bg-[var(--daw-accent-soft)] px-2.5 text-xs font-medium text-[var(--daw-accent)] hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" /> Apply to selected channel
          </button>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAddMenu((v) => !v)}
            className="flex h-7 items-center gap-1 rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2.5 text-xs font-medium text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Channel
          </button>
          {showAddMenu && (
            <div className="absolute right-0 top-8 z-20 w-44 rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface)] p-1 shadow-lg">
              {(
                [
                  ['subtractive', 'Subtractive Synth'],
                  ['fm', 'FM Synth'],
                  ['wavetable', 'Harmonic Synth'],
                  ['drum', 'Drum Voice'],
                  ['sampler', 'Sample Player'],
                ] as Array<[InstrumentKind, string]>
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    onAddChannel(kind);
                    setShowAddMenu(false);
                  }}
                  className="block w-full rounded px-2.5 py-1.5 text-left text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-alt)]"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Step Grid */}
      <div className="overflow-x-auto rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)]">
        <div className="min-w-[820px]">
          {project.channels.map((ch: Channel) => {
            const data = activePattern.channelData[ch.id];
            const steps = data?.steps ?? [];
            const noteCount = data?.notes.length ?? 0;
            const isSelected = ch.id === selectedChannelId;

            return (
              <div
                key={ch.id}
                className={`flex items-center gap-2 border-b border-[var(--daw-border-subtle)] px-3 py-2 last:border-b-0 ${
                  isSelected ? 'bg-[var(--daw-surface-alt)]' : ''
                }`}
              >
                {/* Channel Header Controls */}
                <div className="flex w-56 shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleMuteSolo(ch.id, 'mute')}
                    title="Mute channel"
                    className={`h-6 w-6 rounded text-[10px] font-semibold transition-colors ${
                      ch.mute
                        ? 'bg-red-600/20 text-red-400 border border-red-500/40'
                        : 'bg-[var(--daw-surface-raised)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMuteSolo(ch.id, 'solo')}
                    title="Solo channel"
                    className={`h-6 w-6 rounded text-[10px] font-semibold transition-colors ${
                      ch.solo
                        ? 'bg-amber-500/25 text-amber-400 border border-amber-500/50'
                        : 'bg-[var(--daw-surface-raised)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChannel(ch.id);
                      onAudition(ch.id);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-[var(--daw-surface-raised)]"
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: ch.color }}
                    />
                    <span className="truncate text-xs font-semibold text-[var(--daw-text)]">{ch.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChannel(ch.id);
                      onOpenInstrument(ch.id);
                    }}
                    title="Edit instrument synth"
                    className="flex h-6 w-6 items-center justify-center rounded text-[var(--daw-text-muted)] hover:bg-[var(--daw-surface-raised)] hover:text-[var(--daw-text)]"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => clearChannel(ch.id)}
                    title="Clear steps and notes"
                    className="flex h-6 w-6 items-center justify-center rounded text-[var(--daw-text-muted)] hover:bg-red-500/15 hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>

                {/* Step Buttons or Piano Roll Summary */}
                <div className="flex flex-1 items-center gap-1">
                  {Array.from({ length: activePattern.lengthSteps }, (_, idx) => {
                    const step = steps[idx];
                    const active = Boolean(step?.active);
                    const isBeatGroup = Math.floor(idx / 4) % 2 === 1;
                    const isPlayhead = playStep === idx;
                    const isInspected = selectedStep?.channelId === ch.id && selectedStep?.index === idx;
                    const velHeight = active ? Math.max(20, Math.round(((step?.velocity ?? 100) / 127) * 100)) : 0;

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleStep(ch.id, idx)}
                        aria-label={`${ch.name} step ${idx + 1}`}
                        className={`relative h-9 min-w-[24px] flex-1 overflow-hidden rounded-[3px] border transition-colors ${
                          isPlayhead
                            ? 'border-white ring-1 ring-white/50'
                            : isInspected
                              ? 'border-[var(--daw-accent)]'
                              : isBeatGroup
                                ? 'border-[var(--daw-border)]'
                                : 'border-[var(--daw-border-subtle)]'
                        } ${
                          active
                            ? 'bg-[var(--daw-surface-raised)]'
                            : isBeatGroup
                              ? 'bg-[var(--daw-surface-alt)] hover:bg-[var(--daw-surface-raised)]'
                              : 'bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-alt)]'
                        }`}
                      >
                        {active && (
                          <div
                            className="absolute bottom-0 left-0 right-0 opacity-90"
                            style={{
                              height: `${velHeight}%`,
                              backgroundColor: ch.color,
                            }}
                          />
                        )}
                        {active && step && step.ratchet > 1 && (
                          <span className="absolute top-0.5 right-0.5 font-mono text-[9px] font-bold leading-none text-[#111317]">
                            {step.ratchet}x
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Open Piano Roll */}
                <button
                  type="button"
                  onClick={() => {
                    onSelectChannel(ch.id);
                    onOpenPianoRoll(ch.id);
                  }}
                  className="shrink-0 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 py-1 font-mono text-[11px] tabular-nums text-[var(--daw-text-muted)] hover:border-[var(--daw-accent)] hover:text-[var(--daw-text)]"
                >
                  {noteCount > 0 ? `${noteCount} MIDI` : 'Roll'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Split: Per-Step Parameter Inspector + Performance Drum Pads */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--daw-text)]">
              {selectedStep && inspectedChannel
                ? `Step Inspector — ${inspectedChannel.name} · Step ${selectedStep.index + 1}`
                : 'Step Inspector'}
            </h3>
            <span className="text-[11px] text-[var(--daw-text-muted)]">
              Click any step to edit velocity, probability &amp; ratchet
            </span>
          </div>
          {selectedStep && inspectedStepData ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-[11px] text-[var(--daw-text-muted)]">
                <div className="flex justify-between">
                  <span>Velocity</span>
                  <span className="font-mono tabular-nums text-[var(--daw-text)]">{inspectedStepData.velocity}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={127}
                  value={inspectedStepData.velocity}
                  onChange={(e) => updateStepProp(selectedStep.channelId, selectedStep.index, { velocity: Number(e.target.value) })}
                  className="daw-slider w-full"
                />
              </label>
              <label className="space-y-1 text-[11px] text-[var(--daw-text-muted)]">
                <div className="flex justify-between">
                  <span>Probability</span>
                  <span className="font-mono tabular-nums text-[var(--daw-text)]">{inspectedStepData.probability}%</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  value={inspectedStepData.probability}
                  onChange={(e) => updateStepProp(selectedStep.channelId, selectedStep.index, { probability: Number(e.target.value) })}
                  className="daw-slider w-full"
                />
              </label>
              <label className="space-y-1 text-[11px] text-[var(--daw-text-muted)]">
                <div className="flex justify-between">
                  <span>Pitch Shift</span>
                  <span className="font-mono tabular-nums text-[var(--daw-text)]">
                    {inspectedStepData.pitchOffset > 0 ? `+${inspectedStepData.pitchOffset}` : inspectedStepData.pitchOffset} st
                  </span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={inspectedStepData.pitchOffset}
                  onChange={(e) => updateStepProp(selectedStep.channelId, selectedStep.index, { pitchOffset: Number(e.target.value) })}
                  className="daw-slider w-full"
                />
              </label>
              <div className="space-y-1 text-[11px] text-[var(--daw-text-muted)]">
                <span>Ratchet</span>
                <div className="flex gap-1">
                  {([1, 2, 3, 4] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => updateStepProp(selectedStep.channelId, selectedStep.index, { ratchet: r })}
                      className={`flex-1 rounded py-1 font-mono text-[11px] ${
                        inspectedStepData.ratchet === r
                          ? 'bg-[var(--daw-accent)] text-[#111317] font-semibold'
                          : 'bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)]'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="py-2 text-xs text-[var(--daw-text-muted)]">
              No step selected. Click a step cell above to fine-tune velocity, trigger probability, sub-step ratcheting, or pitch offset.
            </p>
          )}
        </div>

        {/* Performance Pads */}
        <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--daw-text)]">Live Trigger Pads</h3>
            <span className="text-[11px] text-[var(--daw-text-muted)]">Tap or click to trigger live voices</span>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {project.channels.slice(0, 6).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onPointerDown={() => {
                  onSelectChannel(ch.id);
                  onAudition(ch.id, ch.kind === 'drum' ? 60 : 57);
                }}
                className="flex h-14 flex-col items-start justify-between rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] p-2 text-left transition-transform active:scale-95 hover:border-[var(--daw-accent)]"
              >
                <span className="h-1.5 w-6 rounded-full" style={{ backgroundColor: ch.color }} />
                <span className="w-full truncate text-[11px] font-semibold text-[var(--daw-text)]">{ch.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
