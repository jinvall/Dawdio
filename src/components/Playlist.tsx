import { Copy, Plus, Scissors, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { stepsPerBar } from '../engine/musicTheory';
import {
  ArrangementClip,
  AutomationCurve,
  CHANNEL_PALETTE,
  UniversalProject,
  uid,
} from '../engine/types';

interface PlaylistProps {
  project: UniversalProject;
  currentStep: number;
  isPlaying: boolean;
  onSeek: (step: number) => void;
  onUpdateProject: (fn: (prev: UniversalProject) => UniversalProject) => void;
}

const TOTAL_BARS = 16;
const PX_PER_STEP = 20;

export function Playlist({
  project,
  currentStep,
  isPlaying,
  onSeek,
  onUpdateProject,
}: PlaylistProps) {
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [paintPatternId, setPaintPatternId] = useState<string>(project.activePatternId);
  const spb = stepsPerBar(project.metadata.timeSignature.numerator, project.metadata.timeSignature.denominator);
  const totalSteps = TOTAL_BARS * spb;
  const activeAuto = project.automationLanes[0];

  const addTrack = (kind: 'pattern' | 'audio') => {
    const idx = project.tracks.length + 1;
    const color = CHANNEL_PALETTE[(idx - 1) % CHANNEL_PALETTE.length];
    const mxId = project.mixer.channels[0]?.id ?? '';
    onUpdateProject((prev) => ({
      ...prev,
      tracks: [
        ...prev.tracks,
        {
          id: uid('trk'),
          name: kind === 'audio' ? `Audio Track ${idx}` : `Track ${idx}`,
          kind,
          color,
          mute: false,
          solo: false,
          armed: false,
          height: 58,
          mixerChannelId: mxId,
        },
      ],
    }));
  };

  const placePatternClip = (trackId: string, stepIndex: number) => {
    const snapped = Math.floor(stepIndex / 4) * 4;
    const pat = project.patterns.find((p) => p.id === paintPatternId) ?? project.patterns[0];
    if (!pat) return;
    const existing = project.clips.find(
      (c) => c.trackId === trackId && snapped >= c.startStep && snapped < c.startStep + c.lengthSteps,
    );
    if (existing) {
      setSelectedClipId(existing.id);
      return;
    }
    const newClip: ArrangementClip = {
      id: uid('clip'),
      trackId,
      kind: 'pattern',
      name: pat.name,
      color: pat.color,
      startStep: snapped,
      lengthSteps: pat.lengthSteps,
      patternId: pat.id,
    };
    onUpdateProject((prev) => ({
      ...prev,
      clips: [...prev.clips, newClip],
    }));
    setSelectedClipId(newClip.id);
  };

  const splitSelected = () => {
    if (!selectedClipId) return;
    onUpdateProject((prev) => {
      const clip = prev.clips.find((c) => c.id === selectedClipId);
      if (!clip || clip.lengthSteps < 8) return prev;
      const half = Math.floor(clip.lengthSteps / 2);
      const first: ArrangementClip = { ...clip, lengthSteps: half };
      const second: ArrangementClip = {
        ...clip,
        id: uid('clip'),
        startStep: clip.startStep + half,
        lengthSteps: clip.lengthSteps - half,
        offsetSec:
          clip.kind === 'audio'
            ? (clip.offsetSec ?? 0) + (half * 60) / prev.metadata.bpm / 4
            : clip.offsetSec,
      };
      return {
        ...prev,
        clips: prev.clips.map((c) => (c.id === clip.id ? first : c)).concat(second),
      };
    });
  };

  const duplicateSelected = () => {
    if (!selectedClipId) return;
    onUpdateProject((prev) => {
      const clip = prev.clips.find((c) => c.id === selectedClipId);
      if (!clip) return prev;
      const clone: ArrangementClip = {
        ...clip,
        id: uid('clip'),
        startStep: clip.startStep + clip.lengthSteps,
      };
      return { ...prev, clips: [...prev.clips, clone] };
    });
  };

  const deleteSelected = () => {
    if (!selectedClipId) return;
    onUpdateProject((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== selectedClipId),
    }));
    setSelectedClipId(null);
  };

  const moveClip = (clipId: string, deltaSteps: number) => {
    onUpdateProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, startStep: Math.max(0, c.startStep + deltaSteps) } : c,
      ),
    }));
  };

  const resizeClip = (clipId: string, deltaSteps: number) => {
    onUpdateProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId ? { ...c, lengthSteps: Math.max(4, c.lengthSteps + deltaSteps) } : c,
      ),
    }));
  };

  const toggleTrackFlag = (trackId: string, field: 'mute' | 'solo') => {
    onUpdateProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, [field]: !t[field] } : t)),
    }));
  };

  const addAutomationPoint = (step: number, value: number) => {
    if (!activeAuto) return;
    onUpdateProject((prev) => ({
      ...prev,
      automationLanes: prev.automationLanes.map((lane) =>
        lane.id !== activeAuto.id
          ? lane
          : {
              ...lane,
              points: [
                ...lane.points.filter((p) => Math.abs(p.step - step) > 1),
                { id: uid('pt'), step, value: Number(value.toFixed(2)), curve: 'linear' as AutomationCurve },
              ].sort((a, b) => a.step - b.step),
            },
      ),
    }));
  };

  const setAutomationCurve = (curve: AutomationCurve) => {
    if (!activeAuto) return;
    onUpdateProject((prev) => ({
      ...prev,
      automationLanes: prev.automationLanes.map((lane) =>
        lane.id !== activeAuto.id
          ? lane
          : { ...lane, points: lane.points.map((p) => ({ ...p, curve })) },
      ),
    }));
  };

  const selectedClip = project.clips.find((c) => c.id === selectedClipId) ?? null;
  const playStepSong = project.transport.mode === 'song' ? currentStep : 0;

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden p-3 lg:p-4">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--daw-text)]">Playlist Arrangement</span>
          <span className="text-[var(--daw-text-muted)]">·</span>
          <label className="flex items-center gap-1.5 text-[var(--daw-text-muted)]">
            <span>Brush</span>
            <select
              value={paintPatternId}
              onChange={(e) => setPaintPatternId(e.target.value)}
              className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
            >
              {project.patterns.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.lengthSteps} st)
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1 text-[var(--daw-text-muted)]">
            <span>Loop Bars</span>
            <input
              type="number"
              min={0}
              max={TOTAL_BARS - 1}
              value={project.transport.loopStartBar}
              onChange={(e) =>
                onUpdateProject((prev) => ({
                  ...prev,
                  transport: { ...prev.transport, loopStartBar: Math.max(0, Number(e.target.value) || 0) },
                }))
              }
              className="w-11 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-1 py-0.5 font-mono text-xs text-[var(--daw-text)]"
            />
            <span>–</span>
            <input
              type="number"
              min={1}
              max={TOTAL_BARS}
              value={project.transport.loopEndBar}
              onChange={(e) =>
                onUpdateProject((prev) => ({
                  ...prev,
                  transport: {
                    ...prev.transport,
                    loopEndBar: Math.max(prev.transport.loopStartBar + 1, Number(e.target.value) || 4),
                  },
                }))
              }
              className="w-11 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-1 py-0.5 font-mono text-xs text-[var(--daw-text)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {selectedClip && (
            <>
              <button
                type="button"
                onClick={() => moveClip(selectedClip.id, -4)}
                className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-[11px] text-[var(--daw-text)]"
              >
                -Beat
              </button>
              <button
                type="button"
                onClick={() => moveClip(selectedClip.id, 4)}
                className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-[11px] text-[var(--daw-text)]"
              >
                +Beat
              </button>
              <button
                type="button"
                onClick={() => resizeClip(selectedClip.id, 4)}
                className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-[11px] text-[var(--daw-text)]"
              >
                Len+
              </button>
              <button
                type="button"
                onClick={splitSelected}
                className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
              >
                <Scissors className="h-3 w-3" /> Split
              </button>
              <button
                type="button"
                onClick={duplicateSelected}
                className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
              >
                <Copy className="h-3 w-3" /> Dup
              </button>
              <button
                type="button"
                onClick={deleteSelected}
                className="flex h-7 items-center rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => addTrack('pattern')}
            className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            <Plus className="h-3 w-3" /> Pattern Track
          </button>
          <button
            type="button"
            onClick={() => addTrack('audio')}
            className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            <Plus className="h-3 w-3" /> Audio Track
          </button>
        </div>
      </div>

      {/* Scrollable Timeline */}
      <div className="flex-1 overflow-auto rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)]">
        <div className="relative" style={{ width: 176 + totalSteps * PX_PER_STEP }}>
          {/* Ruler */}
          <div className="sticky top-0 z-20 flex h-8 border-b border-[var(--daw-border)] bg-[var(--daw-surface-alt)]">
            <div className="sticky left-0 z-30 flex w-44 shrink-0 items-center border-r border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-3 text-[11px] font-medium text-[var(--daw-text-muted)]">
              Tracks ({project.tracks.length})
            </div>
            <div
              className="relative flex-1 cursor-pointer"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const step = Math.floor((e.clientX - rect.left) / PX_PER_STEP);
                onSeek(step);
              }}
            >
              {/* Loop highlight */}
              {project.transport.loopEnabled && (
                <div
                  className="absolute top-0 bottom-0 bg-[var(--daw-accent-soft)] border-x border-[var(--daw-accent)]/60"
                  style={{
                    left: project.transport.loopStartBar * spb * PX_PER_STEP,
                    width: (project.transport.loopEndBar - project.transport.loopStartBar) * spb * PX_PER_STEP,
                  }}
                />
              )}
              {Array.from({ length: TOTAL_BARS }, (_, bar) => (
                <div
                  key={bar}
                  style={{ left: bar * spb * PX_PER_STEP, width: spb * PX_PER_STEP }}
                  className="absolute top-0 bottom-0 border-r border-[var(--daw-border)] px-1.5 font-mono text-[10px] leading-8 tabular-nums text-[var(--daw-text-muted)]"
                >
                  {bar + 1}
                </div>
              ))}
              {project.markers.map((mk) => (
                <span
                  key={mk.id}
                  style={{ left: mk.step * PX_PER_STEP, color: mk.color }}
                  className="absolute bottom-0.5 text-[9px] font-semibold"
                >
                  {mk.name}
                </span>
              ))}
            </div>
          </div>

          {/* Track Lanes */}
          {project.tracks.map((track) => {
            const trackClips = project.clips.filter((c) => c.trackId === track.id);
            return (
              <div
                key={track.id}
                style={{ height: track.height }}
                className="flex border-b border-[var(--daw-border-subtle)]"
              >
                <div className="sticky left-0 z-10 flex w-44 shrink-0 items-center justify-between gap-1.5 border-r border-[var(--daw-border)] bg-[var(--daw-surface)] px-2.5">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="h-6 w-1 rounded-full shrink-0" style={{ backgroundColor: track.color }} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--daw-text)]">{track.name}</div>
                      <div className="text-[10px] text-[var(--daw-text-muted)] capitalize">{track.kind}</div>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleTrackFlag(track.id, 'mute')}
                      className={`h-5 w-5 rounded text-[9px] font-semibold ${
                        track.mute ? 'bg-red-600/25 text-red-400' : 'bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)]'
                      }`}
                    >
                      M
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTrackFlag(track.id, 'solo')}
                      className={`h-5 w-5 rounded text-[9px] font-semibold ${
                        track.solo ? 'bg-amber-500/25 text-amber-400' : 'bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)]'
                      }`}
                    >
                      S
                    </button>
                  </div>
                </div>

                {/* Clip Canvas */}
                <div
                  className="relative flex-1 cursor-pointer bg-[var(--daw-bg)]/45"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const step = Math.floor((e.clientX - rect.left) / PX_PER_STEP);
                    if (track.kind === 'pattern') placePatternClip(track.id, step);
                  }}
                >
                  {/* Bar grid lines */}
                  {Array.from({ length: TOTAL_BARS }, (_, bar) => (
                    <div
                      key={bar}
                      style={{ left: bar * spb * PX_PER_STEP, width: spb * PX_PER_STEP }}
                      className="pointer-events-none absolute top-0 bottom-0 border-r border-[var(--daw-border-subtle)]"
                    />
                  ))}

                  {/* Clips */}
                  {trackClips.map((clip) => {
                    const asset = clip.assetId ? project.assets.find((a) => a.id === clip.assetId) : undefined;
                    const isSelected = clip.id === selectedClipId;
                    return (
                      <div
                        key={clip.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedClipId(clip.id);
                        }}
                        style={{
                          left: clip.startStep * PX_PER_STEP + 1,
                          width: Math.max(24, clip.lengthSteps * PX_PER_STEP - 2),
                          backgroundColor: `${clip.color}30`,
                          borderColor: isSelected ? '#ffffff' : clip.color,
                        }}
                        className="absolute top-1 bottom-1 flex flex-col justify-between overflow-hidden rounded border px-1.5 py-0.5 text-left"
                      >
                        <span className="truncate text-[10px] font-semibold text-[var(--daw-text)]">
                          {clip.name}
                        </span>
                        {asset && asset.peaks.length > 0 && (
                          <div className="flex h-6 items-center gap-[1px]">
                            {asset.peaks.slice(0, 48).map((pk, idx) => (
                              <span
                                key={idx}
                                className="flex-1 rounded-full"
                                style={{
                                  height: `${Math.max(10, Math.round(pk * 100))}%`,
                                  backgroundColor: clip.color,
                                }}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Playhead */}
                  {(isPlaying || playStepSong > 0) && (
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/85"
                      style={{ left: playStepSong * PX_PER_STEP }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Automation Lane Editor */}
      {activeAuto && (
        <div className="shrink-0 rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 font-semibold text-[var(--daw-text)]">
                <input
                  type="checkbox"
                  checked={activeAuto.enabled}
                  onChange={(e) =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      automationLanes: prev.automationLanes.map((l) =>
                        l.id === activeAuto.id ? { ...l, enabled: e.target.checked } : l,
                      ),
                    }))
                  }
                  className="accent-amber-500"
                />
                <span>Automation: {activeAuto.name}</span>
              </label>
              <span className="text-[11px] text-[var(--daw-text-muted)]">Click lane to add control points</span>
            </div>
            <div className="flex gap-1">
              {(['linear', 'step', 'bezier'] as const).map((curve) => (
                <button
                  key={curve}
                  type="button"
                  onClick={() => setAutomationCurve(curve)}
                  className={`rounded px-2 py-0.5 text-[11px] capitalize ${
                    activeAuto.points[0]?.curve === curve
                      ? 'bg-[var(--daw-accent)] text-[#111317] font-semibold'
                      : 'bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)]'
                  }`}
                >
                  {curve}
                </button>
              ))}
            </div>
          </div>
          <svg
            viewBox="0 0 640 72"
            preserveAspectRatio="none"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const xNorm = (e.clientX - rect.left) / rect.width;
              const yNorm = 1 - (e.clientY - rect.top) / rect.height;
              addAutomationPoint(Math.round(xNorm * 64), Math.max(0, Math.min(1, yNorm)));
            }}
            className="h-16 w-full cursor-crosshair rounded border border-[var(--daw-border-subtle)] bg-[var(--daw-bg)]"
          >
            <polyline
              fill="none"
              stroke={activeAuto.color}
              strokeWidth="2"
              points={[...activeAuto.points]
                .sort((a, b) => a.step - b.step)
                .map((p) => `${(p.step / 64) * 640},${(1 - p.value) * 68 + 2}`)
                .join(' ')}
            />
            {activeAuto.points.map((p) => (
              <circle
                key={p.id}
                cx={(p.step / 64) * 640}
                cy={(1 - p.value) * 68 + 2}
                r="4"
                fill={activeAuto.color}
              />
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}
