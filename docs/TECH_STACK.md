# Slutty Rabbit Productions — Technology Stack & Rationale

## 1. Active Build Stack (Verified Web Runtime)

| Layer | Choice | Rationale |
| --- | --- | --- |
| Language | TypeScript (strict typed schema) | Strong contract enforcement between engine and UI with zero runtime overhead. |
| Build Tooling | Vite 8 + React 19 | Fast local builds, clean ESM bundling, broad browser support. |
| Styling | Tailwind CSS v4 (`@import "tailwindcss";`) | Token-driven dark/light studio surfaces with `@custom-variant dark`. |
| Audio DSP & Scheduling | Native Web Audio API (`AudioContext`, `OfflineAudioContext`, `PeriodicWave`, `ConvolverNode`, `WaveShaperNode`, `DynamicsCompressorNode`) | Zero external audio dependency bloat, deterministic node lifecycle, sample-accurate lookahead scheduling, offline rendering built into browsers. |
| MIDI | Native Web MIDI API + Custom SMF (`.mid`) binary parser/writer | Zero-dependency `.mid` file import/export and real hardware controller input/learn. |
| Audio Recording | `MediaDevices.getUserMedia` + `MediaRecorder` + `decodeAudioData` | Non-destructive capture directly into arrangement audio tracks. |
| Persistence | Versioned JSON (`localStorage` + backup slot) + IndexedDB binary asset store | Reliable offline-first local storage supporting crash recovery and large audio blobs without cloud lock-in. |
| Icons | `lucide-react` | Crisp geometric vector affordances at compact studio sizes. |

## 2. Long-Term Cross-Platform Architecture Target

The live web application defines the canonical project format and subsystem boundaries. When native toolchains are available, the same architecture maps cleanly to:

| Platform | Core DSP Engine | UI Shell | Audio Backend | Plugin Format |
| --- | --- | --- | --- | --- |
| Windows | C++20 / SIMD portable DSP | Qt 6 (or WebView hybrid) | WASAPI / ASIO | VST3, CLAP |
| macOS | C++20 / SIMD portable DSP | Qt 6 / Swift bridge | Core Audio | VST3, AU, CLAP |
| Linux | C++20 / SIMD portable DSP | Qt 6 | PipeWire / JACK / ALSA | VST3, CLAP, LV2 |
| Android | Shared C++20 DSP via NDK | Kotlin / Compose or Flutter | AAudio / Oboe | Internal modules |
| iOS / iPadOS | Shared C++20 DSP | Swift / SwiftUI | Core Audio / AVAudioEngine | AUv3 / Internal modules |
| Web (Active) | Web Audio API + future WASM/AudioWorklet | React 19 + TypeScript | Web Audio API | Internal Web modules |

## 3. Known Architectural Trade-Offs (Honest Constraints)

- **Browser Sandbox**: Desktop native plugins (VST3, CLAP, LV2) and direct ASIO/JACK backends cannot run inside standard browsers.
- **MP3/FLAC/OGG Encoding**: Browser native `OfflineAudioContext` exports uncompressed PCM **WAV (16-bit / 24-bit)** reliably across every Chromium, Firefox, and Safari build without shipping multi-megabyte WASM codecs. Lossy/compressed codecs are planned as optional WASM modules in Phase 6.
- **Multi-User Real-Time Sync**: Browser-local persistence works offline immediately with zero login friction. Cloud sync with conflict resolution requires backend authentication and object storage provisioning (Phase 7).
