# Slutty Rabbit Productions Universal DAW — System Architecture

## 1. Environment Audit

Inspected runtime environment (build sandbox):

| Component | Detected |
| --- | --- |
| OS / Architecture | Linux `x86_64` (2 vCPU, 4.0 GiB RAM) |
| Node.js / npm | `v22.24.0` / `10.9.9` |
| C++ Compiler | `/usr/bin/g++` |
| Python | `/usr/bin/python3` |
| Native GUI / Build SDKs | Qt 6, CMake, Rust/Cargo, Android SDK, Xcode not installed |
| Target Delivery Runtime | Modern Web Platform (Web Audio API, Web MIDI API, MediaRecorder, IndexedDB) with Vite + React 19 + TypeScript |

Because this environment is a web-first workspace without native desktop/mobile compilers (Qt 6, CMake, Android NDK, iOS Xcode), the live build ships a **complete Web Audio runtime implementation** backed by a **portable, platform-agnostic versioned project schema (`slutty-rabbit-project` v1.0.0)** that maps directly onto the long-term C++20 / Qt / native mobile core engine architecture.

## 2. High-Level Architectural Principles

1. **Headless Audio Engine**: All scheduling, synthesis, DSP effects, metering, recording, MIDI I/O, and offline rendering live inside `src/engine/` with zero dependency on React or DOM layout.
2. **Real-Time Safety Discipline**: The lookahead scheduler computes sample-accurate `AudioContext.currentTime` timestamps without blocking network requests, disk writes, or UI re-renders. UI meters pull snapshots on `requestAnimationFrame`.
3. **Single Source of Truth**: Every project edit operates on an immutable `UniversalProject` state tree with undo/redo snapshots and transactional persistence (IndexedDB for binary audio assets, `localStorage` for metadata with backup/recovery slots).
4. **Honest Portability**: Desktop plugin binaries (VST3/CLAP/LV2) cannot execute inside browsers. The project schema stores portable instrument/effect descriptors and flags unavailable external plugins rather than silently discarding data.

## 3. Subsystem Dependency Map

```text
+------------------------------------------------------------------------+
|                          UI Workspace Layer                            |
|  Transport | Channel Rack | Piano Roll | Playlist | Mixer | Instruments|
|  Browser & Tools | Export Dialog | Project Manager | Audio Settings    |
+------------------------------------------------------------------------+
            | commands / selectors                ^ rAF meter snapshots
            v                                     | & event callbacks
+------------------------------------------------------------------------+
|                     Project & State Management                         |
|  projectStore.ts  (Validation, Migrations, Undo/Redo, Autosave, Backup)|
|  assetStore.ts    (IndexedDB Audio Assets, Checksums, Missing-File)    |
+------------------------------------------------------------------------+
            | UniversalProject v1.0.0             ^ decoded AudioBuffers
            v                                     |
+------------------------------------------------------------------------+
|                     Headless Audio & MIDI Core                         |
|  audioEngine.ts   (Lookahead Scheduler, Transport, Metronome, Metering)|
|  synthEngine.ts   (Subtractive, FM, Wavetable/Additive, Drum, Sampler) |
|  effectsEngine.ts (EQ, Comp, Delay, Reverb, Saturation, Chorus, Limit) |
|  midiEngine.ts    (SMF Import/Export, Web MIDI Input/Learn)            |
|  exportEngine.ts  (OfflineAudioContext PCM WAV Render & LUFS Analysis) |
|  musicTheory.ts   (Scales, Chords, Euclidean Rhythms, Quantize/Human.) |
+------------------------------------------------------------------------+
            | Web Audio API / Web MIDI / MediaRecorder
            v
+------------------------------------------------------------------------+
|                      Platform Abstraction Layer                        |
|  Web (Active): Web Audio API, AudioContext, OfflineAudioContext        |
|  Future Desktop Target: C++20 DSP + ALSA/JACK/PipeWire/WASAPI/CoreAudio|
|  Future Mobile Target:  Shared C++20 DSP + AAudio/Oboe & iOS Core Audio|
+------------------------------------------------------------------------+
```

## 4. Repository & Directory Structure

```text
/
├── docs/
│   ├── ARCHITECTURE.md           # This document
│   ├── TECH_STACK.md             # Technology rationale & native target path
│   ├── PROJECT_FORMAT.md         # Versioned JSON schema & asset packaging
│   └── ROADMAP_AND_TESTING.md    # Phases, status matrix, QA strategy
├── src/
│   ├── engine/                   # UI-independent DAW core
│   │   ├── types.ts              # UniversalProject v1.0.0 types & constants
│   │   ├── musicTheory.ts        # Scales, chords, Bjorklund Euclidean, quantize
│   │   ├── synthEngine.ts        # Polyphonic synth & drum synthesis DSP
│   │   ├── effectsEngine.ts      # Channel & master effects rack builders
│   │   ├── audioEngine.ts        # Scheduler, routing graph, metering, rec
│   │   ├── midiEngine.ts         # Standard MIDI File (.mid) & Web MIDI API
│   │   ├── exportEngine.ts       # Offline WAV bounce & loudness analyzer
│   │   ├── assetStore.ts         # IndexedDB binary asset store & checksums
│   │   ├── projectStore.ts       # Validation, migrations, autosave, history
│   │   └── starterTemplates.ts   # Factory session generators
│   ├── components/
│   │   ├── TransportBar.tsx      # Master transport, tempo, time sig, meters
│   │   ├── ChannelRack.tsx       # Step sequencer, velocity/prob/ratchet, pads
│   │   ├── PianoRoll.tsx         # MIDI editor, keyboard, velocity, theory tools
│   │   ├── Playlist.tsx          # Multitrack arrangement, clips, waveforms
│   │   ├── Mixer.tsx             # Console strips, FX inserts, sends, master
│   │   ├── InstrumentView.tsx    # Deep synth/drum editors, ADSR, FFT/Scope
│   │   ├── BrowserTools.tsx      # Sample browser, tuner, MIDI, docs matrix
│   │   ├── VirtualKeyboard.tsx   # Touch/mouse/QWERTY audition keyboard
│   │   ├── ExportModal.tsx       # Offline WAV renderer & mastering readout
│   │   ├── ProjectModal.tsx      # Save/load, backups, JSON import/export
│   │   └── SettingsModal.tsx     # Audio hardware info, latency, shortcuts
│   ├── App.tsx                   # Studio shell, layout, shortcuts, state wiring
│   ├── index.css                 # Tailwind v4 design tokens & dark/light theme
│   └── main.tsx                  # React entry point
├── index.html
├── metadata.json
├── package.json
└── vite.config.ts
```

## 5. Threading & Timing Model (Web Runtime)

- **Audio Rendering Thread**: Managed by the browser audio subsystem (`AudioContext`), executing native Web Audio DSP nodes (`OscillatorNode`, `BiquadFilterNode`, `DynamicsCompressorNode`, `ConvolverNode`, `WaveShaperNode`, `GainNode`, `StereoPannerNode`, `AnalyserNode`).
- **Scheduling Loop**: Lookahead scheduler running every `25ms` scheduling sample-accurate note/step/automation events `100ms` into the future using `audioContext.currentTime`.
- **UI Render Loop**: Separate `requestAnimationFrame` cycle polling playhead position, peak/RMS levels, FFT spectrum, and oscilloscope time-domain arrays without blocking DSP execution.
- **Persistence Thread**: Asynchronous IndexedDB transactions for binary audio buffers and debounced atomic `localStorage` commits with previous-good backup snapshots.
