import {
  Circle,
  Download,
  FolderOpen,
  Moon,
  Pause,
  Play,
  Redo2,
  Repeat,
  Settings,
  Square,
  Sun,
  Undo2,
} from 'lucide-react';
import { formatClock, formatPosition } from '../engine/musicTheory';
import { MeterSnapshot, UniversalProject } from '../engine/types';

interface TransportBarProps {
  project: UniversalProject;
  meters: MeterSnapshot;
  isDark: boolean;
  canUndo: boolean;
  canRedo: boolean;
  saveStatus: 'saved' | 'dirty' | 'saving' | 'error';
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleRecord: () => void;
  onToggleLoop: () => void;
  onToggleMetronome: () => void;
  onChangeMode: (mode: 'pattern' | 'song') => void;
  onChangeBpm: (bpm: number) => void;
  onChangeTimeSig: (num: number, den: number) => void;
  onChangeSwing: (swing: number) => void;
  onChangeCountIn: (bars: 0 | 1 | 2) => void;
  onRenameProject: (title: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleTheme: () => void;
  onOpenProject: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
}

export function TransportBar({
  project,
  meters,
  isDark,
  canUndo,
  canRedo,
  saveStatus,
  onTogglePlay,
  onStop,
  onToggleRecord,
  onToggleLoop,
  onToggleMetronome,
  onChangeMode,
  onChangeBpm,
  onChangeTimeSig,
  onChangeSwing,
  onChangeCountIn,
  onRenameProject,
  onUndo,
  onRedo,
  onToggleTheme,
  onOpenProject,
  onOpenExport,
  onOpenSettings,
}: TransportBarProps) {
  const { numerator, denominator } = project.metadata.timeSignature;
  const peakPctL = Math.min(100, Math.round(meters.masterPeakL * 92));
  const peakPctR = Math.min(100, Math.round(meters.masterPeakR * 92));

  return (
    <header className="shrink-0 border-b border-[var(--daw-border)] bg-[var(--daw-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 lg:flex-nowrap lg:px-4">
        {/* Brand + Project Name */}
        <div className="flex min-w-0 items-center gap-3 shrink-0">
          <span className="text-sm font-bold tracking-tight text-[var(--daw-text)] whitespace-nowrap shrink-0 sm:text-base">
            Slutty Rabbit Productions
          </span>
          <span className="hidden h-4 w-px bg-[var(--daw-border)] sm:inline-block" aria-hidden="true" />
          <input
            aria-label="Project title"
            value={project.metadata.title}
            onChange={(e) => onRenameProject(e.target.value)}
            className="w-24 truncate rounded bg-transparent px-1.5 py-1 text-sm font-medium text-[var(--daw-text)] hover:bg-[var(--daw-surface-alt)] focus:bg-[var(--daw-surface-alt)] focus:outline-none focus:ring-1 focus:ring-[var(--daw-accent)] sm:w-32"
          />
          <span className="hidden text-[11px] text-[var(--daw-text-muted)] xl:inline whitespace-nowrap">
            {saveStatus === 'saved'
              ? 'Saved'
              : saveStatus === 'saving'
                ? 'Saving'
                : saveStatus === 'error'
                  ? 'Save error'
                  : 'Unsaved'}
          </span>
        </div>

        {/* Center Transport Controls */}
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <div className="flex items-center gap-1 rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] p-0.5">
            <button
              type="button"
              onClick={onStop}
              title="Stop (Home)"
              aria-label="Stop"
              className="flex h-8 w-8 items-center justify-center rounded text-[var(--daw-text)] transition-colors hover:bg-[var(--daw-surface-raised)]"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              title="Play / Pause (Space)"
              aria-label={meters.isPlaying ? 'Pause' : 'Play'}
              className={`flex h-8 w-9 items-center justify-center rounded transition-colors ${
                meters.isPlaying
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                  : 'text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]'
              }`}
            >
              {meters.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
            </button>
            <button
              type="button"
              onClick={onToggleRecord}
              title="Record Audio Input (R)"
              aria-label="Record"
              className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
                meters.isRecording
                  ? 'bg-red-600 text-white hover:bg-red-500'
                  : 'text-red-500 hover:bg-[var(--daw-surface-raised)]'
              }`}
            >
              <Circle className={`h-3.5 w-3.5 ${meters.isRecording ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Mode Toggle */}
          <div className="flex items-center rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => onChangeMode('pattern')}
              className={`rounded px-2 py-1.5 whitespace-nowrap shrink-0 transition-colors ${
                project.transport.mode === 'pattern'
                  ? 'bg-[var(--daw-accent)] text-[#111317] font-semibold'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
            >
              Pattern
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('song')}
              className={`rounded px-2 py-1.5 whitespace-nowrap shrink-0 transition-colors ${
                project.transport.mode === 'song'
                  ? 'bg-[var(--daw-accent)] text-[#111317] font-semibold'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
            >
              Song
            </button>
          </div>

          {/* Position LCD */}
          <div className="flex items-center gap-2.5 rounded-md border border-[var(--daw-border)] bg-[#0b0d11] px-2.5 py-1 font-mono tabular-nums text-[#f2f4f8]">
            <div className="text-sm font-semibold tracking-tight leading-none">
              {meters.countInRemaining > 0
                ? `CNT ${Math.ceil(meters.countInRemaining / 4)}`
                : formatPosition(meters.positionStep, numerator, denominator)}
            </div>
            <span className="h-3.5 w-px bg-[#2a303e]" aria-hidden="true" />
            <div className="text-xs text-[#98a2b3] leading-none">
              {formatClock(meters.positionSec)}
            </div>
          </div>

          {/* Tempo / Time Sig / Swing */}
          <div className="flex items-center gap-1.5 rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 py-1">
            <label className="flex items-center gap-1 text-[11px] text-[var(--daw-text-muted)]">
              <span>BPM</span>
              <input
                type="number"
                min={30}
                max={300}
                value={project.metadata.bpm}
                onChange={(e) => onChangeBpm(Number(e.target.value) || 120)}
                className="w-12 rounded bg-[var(--daw-surface)] px-1 py-0.5 text-center font-mono text-xs font-semibold tabular-nums text-[var(--daw-text)] focus:outline-none focus:ring-1 focus:ring-[var(--daw-accent)]"
              />
            </label>
            <span className="h-3.5 w-px bg-[var(--daw-border)]" aria-hidden="true" />
            <select
              aria-label="Time signature"
              value={`${numerator}/${denominator}`}
              onChange={(e) => {
                const [n, d] = e.target.value.split('/').map(Number);
                onChangeTimeSig(n, d);
              }}
              className="rounded bg-[var(--daw-surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--daw-text)] focus:outline-none"
            >
              <option value="4/4">4/4</option>
              <option value="3/4">3/4</option>
              <option value="5/4">5/4</option>
              <option value="6/8">6/8</option>
              <option value="7/8">7/8</option>
            </select>
            <span className="hidden h-3.5 w-px bg-[var(--daw-border)] sm:inline-block" aria-hidden="true" />
            <label className="hidden items-center gap-1 text-[11px] text-[var(--daw-text-muted)] sm:flex">
              <span>Swing</span>
              <input
                type="number"
                min={0}
                max={75}
                value={project.metadata.swing}
                onChange={(e) => onChangeSwing(Number(e.target.value) || 0)}
                className="w-10 rounded bg-[var(--daw-surface)] px-1 py-0.5 text-center font-mono text-xs tabular-nums text-[var(--daw-text)] focus:outline-none"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={onToggleLoop}
            title="Toggle Loop"
            aria-label="Toggle Loop"
            className={`flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              project.transport.loopEnabled
                ? 'border-[var(--daw-accent)] bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                : 'border-[var(--daw-border)] bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Loop</span>
          </button>

          <button
            type="button"
            onClick={onToggleMetronome}
            title="Toggle Metronome"
            className={`flex h-8 items-center rounded-md border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              project.transport.metronomeEnabled
                ? 'border-[var(--daw-accent)] bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                : 'border-[var(--daw-border)] bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
          >
            Click
          </button>

          <select
            aria-label="Count-in bars"
            title="Count-in bars before playback"
            value={project.transport.countInBars}
            onChange={(e) => onChangeCountIn(Number(e.target.value) as 0 | 1 | 2)}
            className="hidden h-8 rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-1.5 text-xs text-[var(--daw-text-muted)] focus:outline-none xl:block"
          >
            <option value={0}>No Cnt</option>
            <option value={1}>1 Bar Cnt</option>
            <option value={2}>2 Bar Cnt</option>
          </select>
        </div>

        {/* Right Actions + Master Meter */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Stereo mini master meter */}
          <div className="hidden h-7 w-16 flex-col justify-center gap-1 rounded border border-[var(--daw-border)] bg-[#0b0d11] px-1.5 xl:flex" title="Master output level">
            <div className="h-1.5 w-full overflow-hidden rounded-[1px] bg-[#1e232d]">
              <div
                className={`h-full transition-[width] duration-75 ${
                  meters.masterClip ? 'bg-red-500' : peakPctL > 75 ? 'bg-amber-400' : 'bg-emerald-500'
                }`}
                style={{ width: `${peakPctL}%` }}
              />
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-[1px] bg-[#1e232d]">
              <div
                className={`h-full transition-[width] duration-75 ${
                  meters.masterClip ? 'bg-red-500' : peakPctR > 75 ? 'bg-amber-400' : 'bg-emerald-500'
                }`}
                style={{ width: `${peakPctR}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] text-[var(--daw-text)] disabled:opacity-35 hover:bg-[var(--daw-surface-raised)]"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] text-[var(--daw-text)] disabled:opacity-35 hover:bg-[var(--daw-surface-raised)]"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenProject}
            title="Project & Snapshots"
            className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2.5 text-xs font-medium text-[var(--daw-text)] whitespace-nowrap shrink-0 hover:bg-[var(--daw-surface-raised)]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Project</span>
          </button>
          <button
            type="button"
            onClick={onOpenExport}
            title="Render & Export WAV"
            className="flex h-8 items-center gap-1.5 rounded-md bg-[var(--daw-accent)] px-2.5 text-xs font-semibold text-[#111317] whitespace-nowrap shrink-0 hover:bg-[var(--daw-accent-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label="Toggle theme"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            title="Audio Engine & MIDI Settings"
            aria-label="Settings"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
