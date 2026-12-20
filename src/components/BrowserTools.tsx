import { Play, Plus, Upload } from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';
import { audioEngine } from '../engine/audioEngine';
import { MidiDeviceSummary, connectWebMidi } from '../engine/midiEngine';
import { STUDIO_MEDIA } from '../engine/studioMedia';
import { AudioAssetMeta, UniversalProject, uid } from '../engine/types';
import { StudioBackdropImage } from './StudioBackdropImage';

interface BrowserToolsProps {
  project: UniversalProject;
  selectedChannelId: string;
  onImportAudioFile: (file: File) => Promise<void>;
  onAuditionMidiNote: (pitch: number, velocity: number) => void;
  onUpdateProject: (fn: (prev: UniversalProject) => UniversalProject) => void;
}

const ROADMAP_ROWS = [
  ['Foundation', 'Universal Project Schema v1.0.0', 'Implemented', 'Validated JSON, backup rotation, migration'],
  ['Foundation', 'Headless Web Audio Engine', 'Implemented', 'Lookahead scheduler, sample-accurate triggers'],
  ['Music Creation', 'Step Sequencer & Euclidean Gen', 'Implemented', '8–64 steps, velocity, probability, ratchet'],
  ['Music Creation', 'Piano Roll & Binary .mid I/O', 'Implemented', 'Scale highlight, chords, quantize, humanize'],
  ['Arrangement', 'Multitrack Playlist & Automation', 'Implemented', 'Pattern/Audio clips, linear/step/bezier lanes'],
  ['Audio', 'Mic/Line Recording & Asset Store', 'Implemented', 'MediaRecorder to IndexedDB with peaks'],
  ['Mixing', 'Console, Sends & FX Rack', 'Implemented', '3-band EQ, Comp, Sat, Chorus, Delay, Reverb'],
  ['Instruments', 'Subtractive / FM / Harmonic / Drum', 'Implemented', 'Live Oscilloscope & FFT Spectrum'],
  ['Export', 'Offline PCM WAV (16/24-bit)', 'Implemented', 'Mix, loop range, stem export & LUFS stats'],
  ['Native Targets', 'VST3 / CLAP / LV2 Plugin Host', 'Planned', 'Requires C++20 desktop build target'],
  ['Cloud', 'Multi-Device Sync & Collaboration', 'Planned', 'Schema ready; requires auth & storage backend'],
];

export function BrowserTools({
  project,
  selectedChannelId,
  onImportAudioFile,
  onAuditionMidiNote,
  onUpdateProject,
}: BrowserToolsProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [midiStatus, setMidiStatus] = useState<string>('Not connected');
  const [midiDevices, setMidiDevices] = useState<MidiDeviceSummary[]>([]);
  const [lastMidiMsg, setLastMidiMsg] = useState<string>('');
  const [uploadError, setUploadError] = useState<string>('');
  const [subTab, setSubTab] = useState<'assets' | 'tools' | 'status'>('assets');

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    try {
      await onImportAudioFile(file);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to decode audio file.');
    } finally {
      e.target.value = '';
    }
  };

  const addAssetToPlaylist = (asset: AudioAssetMeta) => {
    const audioTrack = project.tracks.find((t) => t.kind === 'audio') ?? project.tracks[0];
    if (!audioTrack) return;
    const stepSec = 60 / project.metadata.bpm / 4;
    const lenSteps = Math.max(4, Math.round(asset.durationSec / stepSec));
    onUpdateProject((prev) => ({
      ...prev,
      clips: [
        ...prev.clips,
        {
          id: uid('clip'),
          trackId: audioTrack.id,
          kind: 'audio',
          name: asset.name,
          color: audioTrack.color,
          startStep: 0,
          lengthSteps: lenSteps,
          assetId: asset.id,
          clipGain: 1,
        },
      ],
      transport: { ...prev.transport, mode: 'song' },
    }));
  };

  const assignToSampler = (asset: AudioAssetMeta) => {
    onUpdateProject((prev) => ({
      ...prev,
      channels: prev.channels.map((c) => {
        if (c.id !== selectedChannelId) return c;
        if (c.kind === 'sampler' || c.kind === 'drum') {
          return { ...c, params: { ...c.params, assetId: asset.id } };
        }
        return c;
      }),
    }));
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = [...tapTimes.filter((t) => now - t < 2500), now].slice(-6);
    setTapTimes(recent);
    if (recent.length >= 2) {
      const intervals = recent.slice(1).map((t, i) => t - recent[i]);
      const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const bpm = Math.round(Math.max(40, Math.min(240, 60000 / avgMs)));
      onUpdateProject((prev) => ({ ...prev, metadata: { ...prev.metadata, bpm } }));
    }
  };

  const handleConnectMidi = async () => {
    const res = await connectWebMidi(
      (pitch, vel, name) => {
        setLastMidiMsg(`${name}: Note ${pitch} (vel ${vel})`);
        onAuditionMidiNote(pitch, vel);
      },
      () => {},
    );
    setMidiDevices(res.devices);
    if (res.error) setMidiStatus(res.error);
    else if (res.devices.length === 0) setMidiStatus('Connected — no external MIDI inputs detected');
    else setMidiStatus(`Connected (${res.devices.length} input${res.devices.length === 1 ? '' : 's'})`);
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-3 lg:p-4">
      {/* Studio Booth Photographic Banner */}
      <div className="relative overflow-hidden rounded-lg border border-[var(--daw-border)]">
        <StudioBackdropImage
          src={STUDIO_MEDIA.studioBooth}
          alt="Acoustic recording studio control room with oak diffusers and condenser microphone"
          scrimClassName="bg-gradient-to-r from-[#0e1014]/94 via-[#0e1014]/78 to-[#0e1014]/35"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#f3f5f8]">Media Browser, Tools &amp; Architecture</h2>
            <p className="text-xs text-[#c2c9d6]">
              Import WAV/MP3/OGG/FLAC samples, tap tempo, connect MIDI hardware, and inspect platform build status.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-md border border-white/15 bg-[#15181f]/85 p-0.5 text-xs">
            {(
              [
                ['assets', 'Samples'],
                ['tools', 'MIDI & Tools'],
                ['status', 'Roadmap & Specs'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`rounded px-2.5 py-1 whitespace-nowrap ${
                  subTab === id
                    ? 'bg-[var(--daw-accent)] text-[#111317] font-semibold'
                    : 'text-[#d2d7e0] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {subTab === 'assets' && (
        <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--daw-text)]">Audio Asset Library ({project.assets.length})</h3>
              <p className="text-xs text-[var(--daw-text-muted)]">Stored locally in IndexedDB with FNV checksums</p>
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex h-8 items-center gap-1.5 rounded-md bg-[var(--daw-accent)] px-3 text-xs font-semibold text-[#111317] hover:bg-[var(--daw-accent-hover)]"
            >
              <Upload className="h-3.5 w-3.5" /> Import Audio File
            </button>
            <input ref={fileRef} type="file" accept="audio/*" onChange={handleFile} className="hidden" />
          </div>

          {uploadError && <div className="mb-3 text-xs text-red-400">{uploadError}</div>}

          {project.assets.length === 0 ? (
            <div className="rounded-md border border-dashed border-[var(--daw-border)] py-10 text-center text-xs text-[var(--daw-text-muted)]">
              No imported or recorded audio files yet. Click Import Audio File above or use the Record button in the transport bar.
            </div>
          ) : (
            <div className="divide-y divide-[var(--daw-border-subtle)]">
              {project.assets.map((asset) => (
                <div key={asset.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--daw-text)]">{asset.name}</span>
                      <span className="text-[11px] text-[var(--daw-text-muted)] capitalize">
                        · {asset.source} · {asset.durationSec.toFixed(2)}s · {asset.sampleRate} Hz · #{asset.checksum}
                      </span>
                    </div>
                    <div className="mt-1 flex h-6 max-w-md items-center gap-[1px]">
                      {asset.peaks.slice(0, 72).map((pk, idx) => (
                        <span
                          key={idx}
                          className="flex-1 rounded-full bg-[var(--daw-accent)]/75"
                          style={{ height: `${Math.max(8, Math.round(pk * 100))}%` }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => audioEngine.auditionAsset(asset.id)}
                      className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
                    >
                      <Play className="h-3 w-3" /> Play
                    </button>
                    <button
                      type="button"
                      onClick={() => addAssetToPlaylist(asset)}
                      className="flex h-7 items-center gap-1 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
                    >
                      <Plus className="h-3 w-3" /> To Playlist
                    </button>
                    <button
                      type="button"
                      onClick={() => assignToSampler(asset)}
                      className="h-7 rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-xs text-[var(--daw-text)]"
                    >
                      To Channel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'tools' && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--daw-text)]">Tap Tempo</h3>
            <p className="mt-1 text-xs text-[var(--daw-text-muted)]">
              Current project tempo: <span className="font-mono font-semibold text-[var(--daw-text)]">{project.metadata.bpm} BPM</span>
            </p>
            <button
              type="button"
              onClick={handleTapTempo}
              className="mt-3 h-14 w-full rounded-md border border-[var(--daw-accent)] bg-[var(--daw-accent-soft)] text-sm font-semibold text-[var(--daw-accent)] active:scale-[0.98]"
            >
              Tap to Set Tempo
            </button>
          </div>

          <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--daw-text)]">Hardware MIDI Controllers</h3>
              <button
                type="button"
                onClick={handleConnectMidi}
                className="h-7 rounded bg-[var(--daw-accent)] px-2.5 text-xs font-semibold text-[#111317]"
              >
                Scan MIDI
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--daw-text-muted)]">{midiStatus}</p>
            {lastMidiMsg && <p className="mt-1 font-mono text-xs text-[var(--daw-accent)]">{lastMidiMsg}</p>}
            {midiDevices.length > 0 && (
              <ul className="mt-2 divide-y divide-[var(--daw-border-subtle)] text-xs">
                {midiDevices.map((d) => (
                  <li key={d.id} className="flex justify-between py-1.5">
                    <span className="text-[var(--daw-text)]">{d.name}</span>
                    <span className="text-[var(--daw-text-muted)]">{d.manufacturer} · {d.state}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {subTab === 'status' && (
        <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-4">
          <h3 className="mb-1 text-sm font-semibold text-[var(--daw-text)]">Implementation Status Matrix</h3>
          <p className="mb-3 text-xs text-[var(--daw-text-muted)]">
            Full documentation available in <span className="font-mono">docs/ARCHITECTURE.md</span>, <span className="font-mono">docs/TECH_STACK.md</span>, <span className="font-mono">docs/PROJECT_FORMAT.md</span>, and <span className="font-mono">docs/ROADMAP_AND_TESTING.md</span>.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--daw-border)] text-[var(--daw-text-muted)]">
                  <th className="py-2 pr-3 font-medium">Subsystem</th>
                  <th className="py-2 pr-3 font-medium">Feature</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--daw-border-subtle)]">
                {ROADMAP_ROWS.map(([sub, feat, status, note]) => (
                  <tr key={feat}>
                    <td className="py-2 pr-3 text-[var(--daw-text-muted)]">{sub}</td>
                    <td className="py-2 pr-3 font-medium text-[var(--daw-text)]">{feat}</td>
                    <td className={`py-2 pr-3 font-medium ${status === 'Implemented' ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {status}
                    </td>
                    <td className="py-2 text-[var(--daw-text-muted)]">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
