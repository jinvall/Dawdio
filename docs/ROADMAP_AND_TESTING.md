# Slutty Rabbit Productions — Roadmap, Platform Matrix & Testing Strategy

## 1. Feature Implementation Status Matrix

Status definitions: `Planned` · `In Development` · `Implemented` · `Tested` · `Verified`

| Subsystem | Feature | Status | Notes |
| --- | --- | --- | --- |
| Foundation | Universal Project Schema v1.0.0 | Implemented | Validated JSON, migration hook, backup rotation |
| Foundation | Audio Engine (Web Audio API) | Implemented | Decoupled lookahead scheduler, sample-accurate triggers |
| Foundation | Audio Device Info & Latency Readout | Implemented | Live `sampleRate`, `baseLatency`, `outputLatency` |
| Foundation | Dark / Light Theme System | Implemented | Tailwind v4 `@custom-variant dark` |
| Music Creation | Transport (Play/Stop/Rec/Loop/Metronome/Count-in) | Implemented | Supports Pattern & Song modes |
| Music Creation | Channel Rack & Step Sequencer | Implemented | Variable length (8–64), velocity, probability, ratchet, pitch |
| Music Creation | Euclidean Rhythm Generator | Implemented | Real Bjorklund algorithm per lane |
| Music Creation | Piano Roll & MIDI Editor | Implemented | Draw/move/resize/select, velocity lane, scale highlight, chords |
| Music Creation | Standard MIDI File (`.mid`) Import/Export | Implemented | Pure TS binary SMF Format 0/1 |
| Arrangement | Multitrack Playlist & Timeline | Implemented | Pattern/MIDI/Audio clips, drag/resize/split/duplicate, loop ruler |
| Audio Production | Microphone / Line Audio Recording | Implemented | `MediaRecorder` into IndexedDB + waveform clip on timeline |
| Audio Production | Audio Sample Import & Audition | Implemented | WAV/MP3/OGG/FLAC decode + peak waveform cache |
| Audio Production | Mixer Console (Volume/Pan/Phase/M/S/Sends) | Implemented | Real-time Peak/RMS meters + Send A (Delay) / B (Reverb) |
| Audio Production | Native Audio Effects Rack | Implemented | 3-band EQ, Compressor, Delay, Reverb, Saturation, Chorus, Limiter |
| Instruments | Subtractive Synthesizer | Implemented | 2 osc + sub, resonant filter + env, ADSR, LFO |
| Instruments | FM Synthesizer | Implemented | Carrier + modulator, ratio, mod index, ADSR |
| Instruments | Wavetable / Harmonic Synth | Implemented | `PeriodicWave` additive partials + stereo detune |
| Instruments | Drum Synth & Sampler | Implemented | 6 drum voices + custom sample playback |
| Instruments | Live Oscilloscope & FFT Spectrum | Implemented | Real `AnalyserNode` canvases |
| Tools | Automation Curves | Implemented | Linear/step/bezier automation lanes applied live to mixer/tempo |
| Tools | Web MIDI Hardware Support | Implemented | Device list, live note input, velocity, pitch bend |
| Tools | Virtual Touch/QWERTY Keyboard & Drum Pads | Implemented | Multitouch pads & laptop keyboard mapping |
| Export | Offline PCM WAV Export (16/24-bit) | Implemented | Full mix, loop range, or single track/stem bounce + loudness stats |
| Phase 6 | Native Desktop VST3/CLAP/LV2 Plugin Host | Planned | Requires native C++20 desktop build target |
| Phase 6 | Compressed Export (MP3/FLAC/OGG via WASM) | Planned | Optional codec worker |
| Phase 7 | Native Android / iOS Builds & Cloud Sync | Planned | Shared schema ready; requires backend auth/storage |
| Phase 8 | Multi-User Collaborative Sessions | Planned | Conflict-aware OT/CRDT sync server |

## 2. Platform Compatibility Matrix

| Platform | Playback | Sequencer / Piano Roll | Audio Rec | MIDI Hardware | WAV Export | Offline Storage | Native Plugins |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Desktop Chromium (Win/Mac/Linux) | Full | Full | Full | Full (Web MIDI) | Full | IndexedDB + JSON | Planned (Native) |
| Desktop Firefox | Full | Full | Full | Limited | Full | IndexedDB + JSON | Planned (Native) |
| Desktop Safari | Full | Full | Full | Not native | Full | IndexedDB + JSON | Planned (Native) |
| Android Tablet / Phone (Chrome) | Full | Touch-adapted | Full | USB/BLE MIDI | Full | IndexedDB + JSON | Planned (Native) |
| iPad / iPhone (Safari) | Full | Touch-adapted | Full | Core MIDI bridge needed | Full | IndexedDB + JSON | Planned (Native) |

## 3. Development Phases

- **Phase 1 (Foundation)**: Repo structure, build system, universal project format, decoupled Web Audio engine, device diagnostics, atomic autosave/recovery. *(Complete in this build)*
- **Phase 2 (Music Creation)**: Transport, channel rack, step sequencer with probability/ratchet/Euclidean, piano roll with velocity & scale/chord helpers, SMF `.mid` I/O. *(Complete in this build)*
- **Phase 3 (Arrangement)**: Multitrack playlist, pattern/MIDI/audio clips, drag/resize/split/duplicate, markers, automation lanes. *(Complete in this build)*
- **Phase 4 (Audio Production)**: Mic/line recording, audio sample import, waveform peaks, mixer console, FX rack (EQ, Comp, Delay, Reverb, Saturation, Chorus, Limiter). *(Complete in this build)*
- **Phase 5 (Instruments)**: Subtractive, FM, Harmonic/Wavetable synths, Drum Synth, Sampler, live oscilloscope & spectrum, presets. *(Complete in this build)*
- **Phase 6 (Professional Production)**: Native VST3/CLAP/LV2 host (C++20 target), WASM codec exports, stem batch export, MIDI learn profiles. *(Partial — stem WAV export & Web MIDI implemented)*
- **Phase 7 (Cross-Device Cloud)**: Native mobile shells + authenticated cloud project sync with conflict resolution. *(Schema ready)*
- **Phase 8 (Collaboration)**: Real-time shared sessions, comments, asset deduplication CDN, plugin SDK. *(Planned)*

## 4. Testing Strategy

1. **Automated Schema & Theory Checks**: Validate project schema round-trip, migration safety, invalid file rejection, Euclidean rhythm distributions, and MIDI SMF binary encode/decode symmetry.
2. **Audio Engine Checks**: Verify scheduler drift remains bounded across BPM changes, verify mute/solo isolation, verify offline WAV export buffer length matches exact bar/beat duration plus tail length, and verify zero NaN/Infinity samples in rendered output.
3. **Recovery & Integrity Checks**: Verify corrupted `localStorage` payloads trigger automatic fallback to `cadence_backup_prev` without crashing UI.
4. **Cross-Viewport Verification**: Verify desktop (1440px) full workspace density and mobile (390px) thumb-navigation studio layout without overflow.
