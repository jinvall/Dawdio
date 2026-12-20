import {
  FolderKanban,
  Grid3X3,
  LayoutList,
  Piano,
  Sliders,
  Waves,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserTools } from './components/BrowserTools';
import { ChannelRack } from './components/ChannelRack';
import { InstrumentView } from './components/InstrumentView';
import { Mixer } from './components/Mixer';
import { PianoRoll } from './components/PianoRoll';
import { Playlist } from './components/Playlist';
import { ExportModal, ProjectModal, SettingsModal } from './components/StudioModals';
import { TransportBar } from './components/TransportBar';
import { ingestAudioBlob } from './engine/assetStore';
import { audioEngine } from './engine/audioEngine';
import { atomicSaveProject, loadSavedProject } from './engine/projectStore';
import { TemplateId, createProjectFromTemplate } from './engine/starterTemplates';
import {
  CHANNEL_PALETTE,
  Channel,
  InstrumentKind,
  MeterSnapshot,
  UniversalProject,
  clamp,
  createDefaultEffects,
  createEmptyStep,
  uid,
} from './engine/types';

type WorkspaceTab = 'rack' | 'pianoroll' | 'playlist' | 'mixer' | 'instrument' | 'browser';

const INITIAL_METERS: MeterSnapshot = {
  masterPeakL: 0,
  masterPeakR: 0,
  masterRms: 0,
  masterClip: false,
  channelPeaks: {},
  channelRms: {},
  positionStep: 0,
  positionSec: 0,
  isPlaying: false,
  isRecording: false,
  countInRemaining: 0,
  detectedBpm: 120,
  cpuEstimateMs: 0,
};

export default function App() {
  const initialLoad = useMemo(() => loadSavedProject(), []);
  const initialProject = useMemo(
    () => initialLoad.project ?? createProjectFromTemplate('groove'),
    [initialLoad],
  );
  const [project, setProject] = useState<UniversalProject>(initialProject);
  const [historyPast, setHistoryPast] = useState<UniversalProject[]>([]);
  const [historyFuture, setHistoryFuture] = useState<UniversalProject[]>([]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('rack');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    () => initialProject.channels[0]?.id ?? '',
  );
  const [meters, setMeters] = useState<MeterSnapshot>(INITIAL_METERS);
  const [isDark, setIsDark] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [toast, setToast] = useState<string>(initialLoad.message ?? '');
  const [modal, setModal] = useState<'none' | 'project' | 'export' | 'settings'>('none');

  const projectRef = useRef(project);
  projectRef.current = project;

  const ensureSelectedChannel = useCallback((p: UniversalProject) => {
    setSelectedChannelId((prev) =>
      p.channels.some((c) => c.id === prev) ? prev : p.channels[0]?.id ?? '',
    );
  }, []);

  // Theme class sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // Sync engine whenever project updates
  useEffect(() => {
    audioEngine.syncProject(project);
    ensureSelectedChannel(project);
  }, [project, ensureSelectedChannel]);

  // Hydrate binary audio assets from IndexedDB on initial load
  useEffect(() => {
    if (project.assets.length > 0) {
      void audioEngine.hydrateAssets(project).then((missing) => {
        if (missing.length > 0) {
          setToast(`${missing.length} audio asset(s) missing from local browser storage.`);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced atomic autosave
  useEffect(() => {
    setSaveStatus('dirty');
    const id = window.setTimeout(() => {
      setSaveStatus('saving');
      const res = atomicSaveProject(projectRef.current);
      setSaveStatus(res.ok ? 'saved' : 'error');
    }, 900);
    return () => window.clearTimeout(id);
  }, [project]);

  // Polling audio engine meters via rAF (keeps DSP thread free of React)
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setMeters(audioEngine.getMeterSnapshot());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Auto-clear transient toast
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 4200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const updateProject = useCallback((fn: (prev: UniversalProject) => UniversalProject) => {
    setProject((prev) => {
      const next = fn(prev);
      if (next === prev) return prev;
      setHistoryPast((past) => [...past.slice(-39), prev]);
      setHistoryFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((fut) => [projectRef.current, ...fut.slice(0, 39)]);
      setProject(previous);
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setHistoryPast((past) => [...past.slice(-39), projectRef.current]);
      setProject(next);
      return fut.slice(1);
    });
  }, []);

  const handleTogglePlay = useCallback(() => {
    audioEngine.syncProject(projectRef.current);
    const snap = audioEngine.getMeterSnapshot();
    if (snap.isPlaying) audioEngine.pause();
    else audioEngine.start();
  }, []);

  const handleStop = useCallback(() => {
    audioEngine.stop();
  }, []);

  const handleToggleRecord = useCallback(async () => {
    const snap = audioEngine.getMeterSnapshot();
    if (snap.isRecording) {
      const recorded = await audioEngine.stopRecording();
      if (recorded) {
        try {
          const ctx = audioEngine.ensureContext();
          const name = `Take ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
          const { meta, buffer } = await ingestAudioBlob(recorded.blob, name, 'recorded', ctx);
          audioEngine.setSampleBuffer(meta.id, buffer);
          updateProject((prev) => {
            const stepSec = 60 / prev.metadata.bpm / 4;
            const lenSteps = Math.max(4, Math.round(meta.durationSec / stepSec));
            const audioTrack = prev.tracks.find((t) => t.kind === 'audio') ?? prev.tracks[0];
            if (!audioTrack) return { ...prev, assets: [meta, ...prev.assets] };
            return {
              ...prev,
              assets: [meta, ...prev.assets],
              clips: [
                ...prev.clips,
                {
                  id: uid('clip'),
                  trackId: audioTrack.id,
                  kind: 'audio',
                  name: meta.name,
                  color: audioTrack.color,
                  startStep: Math.floor(recorded.startStep),
                  lengthSteps: lenSteps,
                  assetId: meta.id,
                  clipGain: 1,
                },
              ],
              transport: { ...prev.transport, mode: 'song' },
            };
          });
          setToast(`Recorded audio clip: ${name}`);
        } catch (err) {
          setToast(err instanceof Error ? err.message : 'Failed to decode recording.');
        }
      }
    } else {
      try {
        await audioEngine.startRecording();
        setToast('Recording microphone input...');
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Microphone access unavailable.');
      }
    }
  }, [updateProject]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'Home') {
        e.preventDefault();
        handleStop();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        void handleToggleRecord();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleStop, handleUndo, handleRedo, handleToggleRecord]);

  const handleImportAudioFile = async (file: File) => {
    const ctx = audioEngine.ensureContext();
    const { meta, buffer } = await ingestAudioBlob(file, file.name, 'imported', ctx);
    audioEngine.setSampleBuffer(meta.id, buffer);
    updateProject((prev) => ({
      ...prev,
      assets: [meta, ...prev.assets],
    }));
    setToast(`Imported ${file.name}`);
  };

  const handleAddChannel = (kind: InstrumentKind) => {
    const idx = project.channels.length + 1;
    const color = CHANNEL_PALETTE[(idx - 1) % CHANNEL_PALETTE.length];
    const mxId = uid('mx');
    const chId = uid('ch');
    const baseName =
      kind === 'subtractive'
        ? `Synth ${idx}`
        : kind === 'fm'
          ? `FM ${idx}`
          : kind === 'wavetable'
            ? `Harmonic ${idx}`
            : kind === 'drum'
              ? `Drum ${idx}`
              : `Sampler ${idx}`;

    const params: Channel['params'] =
      kind === 'subtractive'
        ? {
            osc1Wave: 'sawtooth',
            osc2Wave: 'square',
            osc2DetuneCents: 8,
            osc2Semitones: 0,
            oscMix: 0.4,
            subLevel: 0.35,
            filterType: 'lowpass',
            filterCutoff: 1400,
            filterResonance: 2.2,
            filterEnvAmount: 1800,
            attack: 0.01,
            decay: 0.25,
            sustain: 0.5,
            release: 0.25,
            lfoRate: 1.5,
            lfoDepth: 0,
          }
        : kind === 'fm'
          ? {
              carrierWave: 'sine',
              modulatorWave: 'sine',
              harmonicity: 3,
              modIndex: 280,
              modDecay: 0.32,
              attack: 0.01,
              decay: 0.35,
              sustain: 0.35,
              release: 0.4,
              filterCutoff: 7200,
            }
          : kind === 'wavetable'
            ? {
                harmonics: [1, 0.5, 0.28, 0.16, 0.1, 0.06, 0.03, 0.02],
                detuneCents: 10,
                filterCutoff: 3200,
                filterResonance: 1.2,
                attack: 0.06,
                decay: 0.35,
                sustain: 0.65,
                release: 0.55,
              }
            : kind === 'drum'
              ? {
                  voice: 'perc',
                  pitchHz: 240,
                  decay: 0.14,
                  tone: 0.55,
                  drive: 0.15,
                  snap: 0.4,
                }
              : {
                  rootMidi: 60,
                  trimStart: 0,
                  trimEnd: 1,
                  loop: false,
                  reverse: false,
                  attack: 0.005,
                  decay: 0.2,
                  sustain: 1,
                  release: 0.15,
                  filterCutoff: 16000,
                };

    const newCh: Channel = {
      id: chId,
      name: baseName,
      kind,
      color,
      mixerChannelId: mxId,
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      octaveOffset: 0,
      params,
      presetName: 'Init',
    };

    updateProject((prev) => ({
      ...prev,
      channels: [...prev.channels, newCh],
      mixer: {
        ...prev.mixer,
        channels: [
          ...prev.mixer.channels,
          {
            id: mxId,
            name: baseName,
            color,
            volume: 0.85,
            pan: 0,
            mute: false,
            solo: false,
            phaseInvert: false,
            sendDelay: 0,
            sendReverb: 0,
            effects: createDefaultEffects(),
          },
        ],
      },
      patterns: prev.patterns.map((pat) => ({
        ...pat,
        channelData: {
          ...pat.channelData,
          [chId]: {
            channelId: chId,
            steps: Array.from({ length: pat.lengthSteps }, () => createEmptyStep()),
            notes: [],
          },
        },
      })),
    }));
    setSelectedChannelId(chId);
  };

  const handleLoadTemplate = (id: TemplateId) => {
    audioEngine.stop();
    const created = createProjectFromTemplate(id);
    setProject(created);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedChannelId(created.channels[0]?.id ?? '');
    setToast(`Loaded template: ${created.metadata.title}`);
  };

  const handleLoadProject = (loaded: UniversalProject) => {
    audioEngine.stop();
    setProject(loaded);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedChannelId(loaded.channels[0]?.id ?? '');
    void audioEngine.hydrateAssets(loaded);
  };

  const activePattern =
    project.patterns.find((p) => p.id === project.activePatternId) ?? project.patterns[0];

  const navItems: Array<{ id: WorkspaceTab; label: string; icon: typeof Grid3X3 }> = [
    { id: 'rack', label: 'Sequencer', icon: Grid3X3 },
    { id: 'pianoroll', label: 'Piano Roll', icon: Piano },
    { id: 'playlist', label: 'Playlist', icon: LayoutList },
    { id: 'mixer', label: 'Mixer', icon: Sliders },
    { id: 'instrument', label: 'Synth', icon: Waves },
    { id: 'browser', label: 'Browser', icon: FolderKanban },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--daw-bg)] text-[var(--daw-text)]">
      <TransportBar
        project={project}
        meters={meters}
        isDark={isDark}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        saveStatus={saveStatus}
        onTogglePlay={handleTogglePlay}
        onStop={handleStop}
        onToggleRecord={() => void handleToggleRecord()}
        onToggleLoop={() =>
          updateProject((prev) => ({
            ...prev,
            transport: { ...prev.transport, loopEnabled: !prev.transport.loopEnabled },
          }))
        }
        onToggleMetronome={() =>
          updateProject((prev) => ({
            ...prev,
            transport: { ...prev.transport, metronomeEnabled: !prev.transport.metronomeEnabled },
          }))
        }
        onChangeMode={(mode) => {
          audioEngine.seekStep(0);
          updateProject((prev) => ({ ...prev, transport: { ...prev.transport, mode } }));
        }}
        onChangeBpm={(bpm) =>
          updateProject((prev) => ({
            ...prev,
            metadata: { ...prev.metadata, bpm: clamp(bpm, 30, 300) },
          }))
        }
        onChangeTimeSig={(numerator, denominator) =>
          updateProject((prev) => ({
            ...prev,
            metadata: { ...prev.metadata, timeSignature: { numerator, denominator } },
          }))
        }
        onChangeSwing={(swing) =>
          updateProject((prev) => ({
            ...prev,
            metadata: { ...prev.metadata, swing: clamp(swing, 0, 75) },
          }))
        }
        onChangeCountIn={(countInBars) =>
          updateProject((prev) => ({
            ...prev,
            transport: { ...prev.transport, countInBars },
          }))
        }
        onRenameProject={(title) =>
          updateProject((prev) => ({ ...prev, metadata: { ...prev.metadata, title } }))
        }
        onUndo={handleUndo}
        onRedo={handleRedo}
        onToggleTheme={() => setIsDark((d) => !d)}
        onOpenProject={() => setModal('project')}
        onOpenExport={() => setModal('export')}
        onOpenSettings={() => setModal('settings')}
      />

      {/* Main Workspace Area: Desktop Left Rail + Active Panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <nav
          aria-label="Studio workspace views"
          className="hidden w-16 shrink-0 flex-col items-center gap-1 border-r border-[var(--daw-border)] bg-[var(--daw-surface)] py-2 md:flex"
        >
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex w-14 flex-col items-center gap-1 rounded-md px-1 py-2 text-[10px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                    : 'text-[var(--daw-text-muted)] hover:bg-[var(--daw-surface-alt)] hover:text-[var(--daw-text)]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <main className="min-w-0 flex-1 overflow-hidden">
          {activeTab === 'rack' && activePattern && (
            <ChannelRack
              project={project}
              activePattern={activePattern}
              selectedChannelId={selectedChannelId}
              currentStep={meters.positionStep}
              isPlaying={meters.isPlaying}
              onSelectChannel={setSelectedChannelId}
              onOpenPianoRoll={(id) => {
                setSelectedChannelId(id);
                setActiveTab('pianoroll');
              }}
              onOpenInstrument={(id) => {
                setSelectedChannelId(id);
                setActiveTab('instrument');
              }}
              onAudition={(id, pitch = 60) => audioEngine.auditionNote(id, pitch, 106)}
              onUpdateProject={updateProject}
              onAddChannel={handleAddChannel}
            />
          )}
          {activeTab === 'pianoroll' && activePattern && (
            <PianoRoll
              project={project}
              activePattern={activePattern}
              selectedChannelId={selectedChannelId}
              currentStep={meters.positionStep}
              isPlaying={meters.isPlaying}
              onSelectChannel={setSelectedChannelId}
              onAudition={(id, midi, vel = 104) => audioEngine.auditionNote(id, midi, vel)}
              onUpdateProject={updateProject}
            />
          )}
          {activeTab === 'playlist' && (
            <Playlist
              project={project}
              currentStep={meters.positionStep}
              isPlaying={meters.isPlaying}
              onSeek={(step) => audioEngine.seekStep(step)}
              onUpdateProject={updateProject}
            />
          )}
          {activeTab === 'mixer' && (
            <Mixer
              project={project}
              meters={meters}
              onUpdateProject={updateProject}
            />
          )}
          {activeTab === 'instrument' && (
            <InstrumentView
              project={project}
              selectedChannelId={selectedChannelId}
              onSelectChannel={setSelectedChannelId}
              onAudition={(id, midi, vel = 104) => audioEngine.auditionNote(id, midi, vel, 0.36)}
              onUpdateProject={updateProject}
            />
          )}
          {activeTab === 'browser' && (
            <BrowserTools
              project={project}
              selectedChannelId={selectedChannelId}
              onImportAudioFile={handleImportAudioFile}
              onAuditionMidiNote={(pitch, vel) => audioEngine.auditionNote(selectedChannelId, pitch, vel, 0.32)}
              onUpdateProject={updateProject}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Thumb Navigation */}
      <nav
        aria-label="Mobile workspace views"
        className="flex shrink-0 items-center justify-around border-t border-[var(--daw-border)] bg-[var(--daw-surface)] px-1 py-1 md:hidden"
      >
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded py-1.5 text-[10px] font-medium ${
                active ? 'text-[var(--daw-accent)]' : 'text-[var(--daw-text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-blocking Transient Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-16 right-4 z-40 rounded-md border border-[var(--daw-border)] bg-[var(--daw-surface-raised)] px-3 py-2 text-xs font-medium text-[var(--daw-text)] shadow-lg md:bottom-4"
        >
          {toast}
        </div>
      )}

      {/* Modals */}
      {modal === 'project' && (
        <ProjectModal
          project={project}
          onClose={() => setModal('none')}
          onLoadProject={handleLoadProject}
          onLoadTemplate={handleLoadTemplate}
          onSaveNow={() => {
            const res = atomicSaveProject(project);
            setSaveStatus(res.ok ? 'saved' : 'error');
          }}
        />
      )}
      {modal === 'export' && (
        <ExportModal project={project} onClose={() => setModal('none')} />
      )}
      {modal === 'settings' && (
        <SettingsModal onClose={() => setModal('none')} />
      )}
    </div>
  );
}
