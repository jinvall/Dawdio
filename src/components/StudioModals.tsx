import { Download, Save, Trash2, Upload, X } from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';
import { audioEngine } from '../engine/audioEngine';
import { ExportOptions, ExportResult, renderProjectToWav } from '../engine/exportEngine';
import {
  ProjectSnapshot,
  deleteSnapshot,
  exportProjectJson,
  listSnapshots,
  parseImportedProject,
  saveSnapshot,
} from '../engine/projectStore';
import { TemplateId } from '../engine/starterTemplates';
import { STUDIO_MEDIA } from '../engine/studioMedia';
import { UniversalProject } from '../engine/types';
import { StudioBackdropImage } from './StudioBackdropImage';

export function ProjectModal({
  project,
  onClose,
  onLoadProject,
  onLoadTemplate,
  onSaveNow,
}: {
  project: UniversalProject;
  onClose: () => void;
  onLoadProject: (p: UniversalProject) => void;
  onLoadTemplate: (id: TemplateId) => void;
  onSaveNow: () => void;
}) {
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>(() => listSnapshots());
  const [label, setLabel] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSaveSnap = () => {
    const next = saveSnapshot(project, label || project.metadata.title);
    setSnapshots(next);
    setLabel('');
    setStatusMsg('Saved local backup snapshot.');
  };

  const handleExportJson = () => {
    const blob = new Blob([exportProjectJson(project)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.metadata.title || 'slutty-rabbit-project').toLowerCase().replace(/\s+/g, '-')}.srp.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Exported universal project JSON (v1.0.0).');
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { project: parsed, validation } = parseImportedProject(text);
    if (!validation.valid || !parsed) {
      setStatusMsg(`Validation failed: ${validation.errors.join(' ')}`);
    } else {
      onLoadProject(parsed);
      setStatusMsg('Project imported and validated.');
    }
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-2xl overflow-hidden rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] shadow-2xl">
        <div className="relative flex items-center justify-between px-5 py-4">
          <StudioBackdropImage
            src={STUDIO_MEDIA.studioBooth}
            alt="Recording studio control room"
            scrimClassName="bg-gradient-to-r from-[#0e1014]/94 via-[#0e1014]/82 to-[#0e1014]/55"
          />
          <div className="relative">
            <h2 className="text-base font-semibold text-[#f3f5f8]">Project Manager</h2>
            <p className="text-xs text-[#c2c9d6]">
              Format {project.format} v{project.schemaVersion} · Local offline-first storage
            </p>
          </div>
          <button type="button" onClick={onClose} className="relative rounded p-1.5 text-[#f3f5f8] hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-xs">
          {statusMsg && <div className="text-[var(--daw-accent)]">{statusMsg}</div>}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { onSaveNow(); setStatusMsg('Saved active session atomically.'); }} className="flex h-8 items-center gap-1.5 rounded bg-[var(--daw-accent)] px-3 font-semibold text-[#111317]">
              <Save className="h-3.5 w-3.5" /> Save Now
            </button>
            <button type="button" onClick={handleExportJson} className="flex h-8 items-center gap-1.5 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-3 text-[var(--daw-text)]">
              <Download className="h-3.5 w-3.5" /> Export .srp.json
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex h-8 items-center gap-1.5 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-3 text-[var(--daw-text)]">
              <Upload className="h-3.5 w-3.5" /> Import JSON
            </button>
            <input ref={fileRef} type="file" accept=".json,.srp.json,.cadence.json" onChange={handleImportJson} className="hidden" />
          </div>

          <div>
            <h3 className="mb-2 font-semibold text-[var(--daw-text)]">Factory Session Templates</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ['blank', 'Blank Session'],
                  ['groove', 'House Sketch'],
                  ['ambient', 'Drift Study'],
                  ['breakbeat', 'Breakbeat Lab'],
                ] as Array<[TemplateId, string]>
              ).map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onLoadTemplate(id);
                    onClose();
                  }}
                  className="rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-3 py-2 text-left font-medium text-[var(--daw-text)] hover:border-[var(--daw-accent)]"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 font-semibold text-[var(--daw-text)]">Version Snapshots</h3>
            <div className="mb-2 flex gap-2">
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Snapshot label (optional)"
                className="h-8 flex-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2.5 text-[var(--daw-text)] focus:outline-none"
              />
              <button type="button" onClick={handleSaveSnap} className="h-8 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-3 font-medium text-[var(--daw-text)] hover:bg-[var(--daw-surface-raised)]">
                Create Snapshot
              </button>
            </div>
            {snapshots.length === 0 ? (
              <p className="text-[var(--daw-text-muted)]">No manual snapshots saved yet.</p>
            ) : (
              <div className="divide-y divide-[var(--daw-border-subtle)] rounded border border-[var(--daw-border)]">
                {snapshots.map((snap) => (
                  <div key={snap.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <div className="font-medium text-[var(--daw-text)]">{snap.title}</div>
                      <div className="font-mono text-[11px] text-[var(--daw-text-muted)]">
                        {new Date(snap.savedAt).toLocaleString()} · {snap.bpm} BPM
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const { project: parsed } = parseImportedProject(snap.projectJson);
                          if (parsed) {
                            onLoadProject(parsed);
                            onClose();
                          }
                        }}
                        className="rounded border border-[var(--daw-border)] px-2 py-1 text-[var(--daw-text)] hover:bg-[var(--daw-surface-alt)]"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => setSnapshots(deleteSnapshot(snap.id))}
                        className="rounded p-1 text-red-400 hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExportModal({
  project,
  onClose,
}: {
  project: UniversalProject;
  onClose: () => void;
}) {
  const [options, setOptions] = useState<ExportOptions>({
    scope: project.transport.mode === 'song' ? 'loop' : 'mix',
    channelId: project.channels[0]?.id,
    sampleRate: 48000,
    bitDepth: 24,
    normalize: true,
    tailSec: 1.5,
  });
  const [rendering, setRendering] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState('');

  const handleRender = async () => {
    setRendering(true);
    setError('');
    setResult(null);
    try {
      const res = await renderProjectToWav(project, audioEngine.getSampleBuffers(), options);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offline render failed.');
    } finally {
      setRendering(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    const base = (project.metadata.title || 'slutty-rabbit-mix').toLowerCase().replace(/\s+/g, '-');
    a.download = `${base}-${options.scope}-${options.sampleRate / 1000}k-${options.bitDepth}bit.wav`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] shadow-2xl">
        <div className="relative flex items-center justify-between px-5 py-4">
          <StudioBackdropImage
            src={STUDIO_MEDIA.masteringRack}
            alt="Analog mastering rackmount compressors and VU meters"
            scrimClassName="bg-gradient-to-r from-[#0e1014]/94 via-[#0e1014]/82 to-[#0e1014]/45"
          />
          <div className="relative">
            <h2 className="text-base font-semibold text-[#f3f5f8]">Render &amp; Mastering Export</h2>
            <p className="text-xs text-[#c2c9d6]">Offline PCM WAV rendering via Web Audio OfflineAudioContext</p>
          </div>
          <button type="button" onClick={onClose} className="relative rounded p-1.5 text-[#f3f5f8] hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="mb-1 block text-[var(--daw-text-muted)]">Render Scope</span>
              <select
                value={options.scope}
                onChange={(e) => setOptions({ ...options, scope: e.target.value as ExportOptions['scope'] })}
                className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]"
              >
                <option value="mix">Full Mix / Active Pattern</option>
                <option value="loop">Loop Bar Range</option>
                <option value="channel">Single Channel Stem</option>
              </select>
            </label>
            {options.scope === 'channel' && (
              <label>
                <span className="mb-1 block text-[var(--daw-text-muted)]">Channel Stem</span>
                <select
                  value={options.channelId ?? ''}
                  onChange={(e) => setOptions({ ...options, channelId: e.target.value })}
                  className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]"
                >
                  {project.channels.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span className="mb-1 block text-[var(--daw-text-muted)]">Sample Rate</span>
              <select
                value={options.sampleRate}
                onChange={(e) => setOptions({ ...options, sampleRate: Number(e.target.value) as 44100 | 48000 })}
                className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-[var(--daw-text)]"
              >
                <option value={44100}>44.1 kHz</option>
                <option value={48000}>48.0 kHz</option>
              </select>
            </label>
            <label>
              <span className="mb-1 block text-[var(--daw-text-muted)]">Bit Depth</span>
              <select
                value={options.bitDepth}
                onChange={(e) => setOptions({ ...options, bitDepth: Number(e.target.value) as 16 | 24 })}
                className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-[var(--daw-text)]"
              >
                <option value={16}>16-bit PCM</option>
                <option value={24}>24-bit PCM</option>
              </select>
            </label>
            <label>
              <span className="mb-1 block text-[var(--daw-text-muted)]">Reverb Tail (s)</span>
              <input
                type="number"
                min={0}
                max={6}
                step={0.5}
                value={options.tailSec}
                onChange={(e) => setOptions({ ...options, tailSec: Number(e.target.value) || 0 })}
                className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 font-mono text-[var(--daw-text)]"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-[var(--daw-text)]">
            <input
              type="checkbox"
              checked={options.normalize}
              onChange={(e) => setOptions({ ...options, normalize: e.target.checked })}
              className="accent-amber-500"
            />
            <span>Normalize peak output to -1.0 dBFS</span>
          </label>

          {error && <div className="text-red-400">{error}</div>}

          {result && (
            <div className="rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] p-3">
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums sm:grid-cols-4">
                <div><div className="text-[10px] text-[var(--daw-text-muted)]">Duration</div><div className="font-semibold text-[var(--daw-text)]">{result.durationSec.toFixed(2)}s</div></div>
                <div><div className="text-[10px] text-[var(--daw-text-muted)]">Peak</div><div className="font-semibold text-[var(--daw-text)]">{result.peakDb} dB</div></div>
                <div><div className="text-[10px] text-[var(--daw-text-muted)]">RMS</div><div className="font-semibold text-[var(--daw-text)]">{result.rmsDb} dB</div></div>
                <div><div className="text-[10px] text-[var(--daw-text-muted)]">Est. LUFS</div><div className="font-semibold text-[var(--daw-text)]">{result.approxLufs}</div></div>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[11px] text-[var(--daw-text-muted)]">
                  {(result.blob.size / (1024 * 1024)).toFixed(2)} MB · {result.clipCount} clipped samples
                </span>
                <button type="button" onClick={handleDownload} className="flex h-8 items-center gap-1.5 rounded bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-500">
                  <Download className="h-3.5 w-3.5" /> Download WAV
                </button>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="h-8 rounded border border-[var(--daw-border)] px-3 text-[var(--daw-text)]">
              Close
            </button>
            <button
              type="button"
              disabled={rendering}
              onClick={handleRender}
              className="h-8 rounded bg-[var(--daw-accent)] px-4 font-semibold text-[#111317] disabled:opacity-50"
            >
              {rendering ? 'Rendering...' : 'Render WAV'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const hw = audioEngine.getHardwareInfo();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--daw-text)]">Audio Engine &amp; Shortcuts</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-[var(--daw-text-muted)] hover:bg-[var(--daw-surface-alt)]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] p-3 font-mono tabular-nums">
            <div className="flex justify-between"><span className="text-[var(--daw-text-muted)]">AudioContext State</span><span className="text-[var(--daw-text)]">{hw.state}</span></div>
            <div className="flex justify-between"><span className="text-[var(--daw-text-muted)]">Sample Rate</span><span className="text-[var(--daw-text)]">{hw.sampleRate} Hz</span></div>
            <div className="flex justify-between"><span className="text-[var(--daw-text-muted)]">Base Latency</span><span className="text-[var(--daw-text)]">{hw.baseLatencyMs !== null ? `${hw.baseLatencyMs} ms` : 'Unavailable'}</span></div>
            <div className="flex justify-between"><span className="text-[var(--daw-text-muted)]">Output Latency</span><span className="text-[var(--daw-text)]">{hw.outputLatencyMs !== null ? `${hw.outputLatencyMs} ms` : 'Unavailable'}</span></div>
            <div className="flex justify-between"><span className="text-[var(--daw-text-muted)]">Scheduler Window</span><span className="text-[var(--daw-text)]">25ms / 100ms lookahead</span></div>
          </div>

          <div className="space-y-1.5 text-[var(--daw-text-muted)]">
            <div className="font-semibold text-[var(--daw-text)]">Keyboard Shortcuts</div>
            <div className="flex justify-between"><span>Play / Pause</span><span className="font-mono text-[var(--daw-text)]">Space</span></div>
            <div className="flex justify-between"><span>Stop &amp; Rewind</span><span className="font-mono text-[var(--daw-text)]">Home</span></div>
            <div className="flex justify-between"><span>Record Audio Input</span><span className="font-mono text-[var(--daw-text)]">R</span></div>
            <div className="flex justify-between"><span>Undo / Redo</span><span className="font-mono text-[var(--daw-text)]">Ctrl+Z / Ctrl+Y</span></div>
            <div className="flex justify-between"><span>Play Keyboard Notes</span><span className="font-mono text-[var(--daw-text)]">A–L / W,E,T,Y,U</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
