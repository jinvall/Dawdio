import { useEffect, useRef } from 'react';
import { audioEngine } from '../engine/audioEngine';
import { STUDIO_MEDIA } from '../engine/studioMedia';
import {
  Channel,
  DrumParams,
  DrumVoiceType,
  FMParams,
  SamplerParams,
  SubtractiveParams,
  UniversalProject,
  WaveformType,
  WavetableParams,
} from '../engine/types';
import { StudioBackdropImage } from './StudioBackdropImage';
import { VirtualKeyboard } from './VirtualKeyboard';

interface InstrumentViewProps {
  project: UniversalProject;
  selectedChannelId: string;
  onSelectChannel: (id: string) => void;
  onAudition: (channelId: string, midi: number, velocity?: number) => void;
  onUpdateProject: (fn: (prev: UniversalProject) => UniversalProject) => void;
}

export function InstrumentView({
  project,
  selectedChannelId,
  onSelectChannel,
  onAudition,
  onUpdateProject,
}: InstrumentViewProps) {
  const scopeRef = useRef<HTMLCanvasElement>(null);
  const fftRef = useRef<HTMLCanvasElement>(null);
  const channel = project.channels.find((c) => c.id === selectedChannelId) ?? project.channels[0];

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const scopeCanvas = scopeRef.current;
      if (scopeCanvas) {
        const ctx = scopeCanvas.getContext('2d');
        if (ctx) {
          const w = scopeCanvas.width;
          const h = scopeCanvas.height;
          ctx.clearRect(0, 0, w, h);
          const samples = audioEngine.getWaveformSamples();
          ctx.strokeStyle = '#e59a2a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let i = 0; i < samples.length; i++) {
            const x = (i / (samples.length - 1)) * w;
            const y = h * 0.5 - samples[i] * h * 0.42;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      const fftCanvas = fftRef.current;
      if (fftCanvas) {
        const ctx = fftCanvas.getContext('2d');
        if (ctx) {
          const w = fftCanvas.width;
          const h = fftCanvas.height;
          ctx.clearRect(0, 0, w, h);
          const bins = audioEngine.getSpectrumBins();
          const count = 48;
          const barW = w / count;
          ctx.fillStyle = '#38bdf8';
          for (let i = 0; i < count; i++) {
            const val = bins[i] / 255;
            const bh = Math.max(2, val * h);
            ctx.fillRect(i * barW + 1, h - bh, barW - 2, bh);
          }
        }
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!channel) return null;

  const updateChannel = (patch: Partial<Channel>) => {
    onUpdateProject((prev) => ({
      ...prev,
      channels: prev.channels.map((c) => (c.id === channel.id ? { ...c, ...patch } : c)),
    }));
  };

  const updateParams = (patch: Record<string, unknown>) => {
    updateChannel({
      params: { ...channel.params, ...patch } as Channel['params'],
    });
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-3 lg:p-4">
      {/* Realistic Analog Synth Hardware Header */}
      <div className="relative overflow-hidden rounded-lg border border-[var(--daw-border)]">
        <StudioBackdropImage
          src={STUDIO_MEDIA.analogSynth}
          alt="Macro photograph of dark matte black analog synthesizer knobs and amber LEDs"
          scrimClassName="bg-gradient-to-r from-[#0e1014]/94 via-[#0e1014]/82 to-[#0e1014]/35"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#f3f5f8]">{channel.name}</h2>
            <p className="text-xs text-[#c2c9d6] capitalize">
              {channel.kind} engine · Preset: {channel.presetName} · Play with QWERTY (A–L) or virtual keys below
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select instrument channel"
              value={channel.id}
              onChange={(e) => onSelectChannel(e.target.value)}
              className="h-8 rounded-md border border-white/20 bg-[#15181f]/90 px-2.5 text-xs font-medium text-[#f3f5f8]"
            >
              {project.channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.kind})
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 rounded-md border border-white/20 bg-[#15181f]/90 px-2 py-1 text-xs text-[#f3f5f8]">
              <span>Oct</span>
              <input
                type="number"
                min={-2}
                max={2}
                value={channel.octaveOffset}
                onChange={(e) => updateChannel({ octaveOffset: Math.max(-2, Math.min(2, Number(e.target.value) || 0)) })}
                className="w-10 bg-transparent text-center font-mono text-xs focus:outline-none"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Live Visualizers: Oscilloscope + FFT Spectrum */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-[var(--daw-border)] bg-[#0b0d11] p-2.5">
          <div className="mb-1 flex items-center justify-between text-[11px] text-[#8b94a5]">
            <span>Oscilloscope</span>
            <span className="font-mono">Time Domain</span>
          </div>
          <canvas ref={scopeRef} width={480} height={84} className="h-20 w-full" />
        </div>
        <div className="rounded-lg border border-[var(--daw-border)] bg-[#0b0d11] p-2.5">
          <div className="mb-1 flex items-center justify-between text-[11px] text-[#8b94a5]">
            <span>Spectrum Analyzer</span>
            <span className="font-mono">FFT</span>
          </div>
          <canvas ref={fftRef} width={480} height={84} className="h-20 w-full" />
        </div>
      </div>

      {/* Instrument Parameter Surface */}
      <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-4">
        {channel.kind === 'subtractive' && (() => {
          const p = channel.params as SubtractiveParams;
          return (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs text-[var(--daw-text-muted)]">
              <div className="space-y-2">
                <div className="font-semibold text-[var(--daw-text)]">Oscillators</div>
                <label className="block">
                  <span className="mb-1 block">Osc 1 Wave</span>
                  <select value={p.osc1Wave} onChange={(e) => updateParams({ osc1Wave: e.target.value as WaveformType })} className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]">
                    <option value="sawtooth">Sawtooth</option>
                    <option value="square">Square</option>
                    <option value="triangle">Triangle</option>
                    <option value="sine">Sine</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block">Osc 2 Wave</span>
                  <select value={p.osc2Wave} onChange={(e) => updateParams({ osc2Wave: e.target.value as WaveformType })} className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]">
                    <option value="sawtooth">Sawtooth</option>
                    <option value="square">Square</option>
                    <option value="triangle">Triangle</option>
                    <option value="sine">Sine</option>
                  </select>
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Osc Mix</span><span className="text-[var(--daw-text)]">{Math.round(p.oscMix * 100)}%</span></div>
                  <input type="range" min={0} max={1} step={0.02} value={p.oscMix} onChange={(e) => updateParams({ oscMix: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Sub Level</span><span className="text-[var(--daw-text)]">{Math.round(p.subLevel * 100)}%</span></div>
                  <input type="range" min={0} max={1} step={0.02} value={p.subLevel} onChange={(e) => updateParams({ subLevel: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-[var(--daw-text)]">Filter</div>
                <label className="block">
                  <span className="mb-1 block">Mode</span>
                  <select value={p.filterType} onChange={(e) => updateParams({ filterType: e.target.value as BiquadFilterType })} className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]">
                    <option value="lowpass">Lowpass</option>
                    <option value="bandpass">Bandpass</option>
                    <option value="highpass">Highpass</option>
                  </select>
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Cutoff</span><span className="text-[var(--daw-text)]">{Math.round(p.filterCutoff)} Hz</span></div>
                  <input type="range" min={80} max={14000} step={20} value={p.filterCutoff} onChange={(e) => updateParams({ filterCutoff: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Resonance</span><span className="text-[var(--daw-text)]">{p.filterResonance.toFixed(1)}</span></div>
                  <input type="range" min={0.2} max={14} step={0.1} value={p.filterResonance} onChange={(e) => updateParams({ filterResonance: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Env Amt</span><span className="text-[var(--daw-text)]">{Math.round(p.filterEnvAmount)} Hz</span></div>
                  <input type="range" min={0} max={8000} step={50} value={p.filterEnvAmount} onChange={(e) => updateParams({ filterEnvAmount: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-[var(--daw-text)]">Amp Envelope</div>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Attack</span><span className="text-[var(--daw-text)]">{p.attack.toFixed(3)} s</span></div>
                  <input type="range" min={0.002} max={1.5} step={0.005} value={p.attack} onChange={(e) => updateParams({ attack: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Decay</span><span className="text-[var(--daw-text)]">{p.decay.toFixed(2)} s</span></div>
                  <input type="range" min={0.02} max={2.0} step={0.02} value={p.decay} onChange={(e) => updateParams({ decay: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Sustain</span><span className="text-[var(--daw-text)]">{Math.round(p.sustain * 100)}%</span></div>
                  <input type="range" min={0.02} max={1} step={0.02} value={p.sustain} onChange={(e) => updateParams({ sustain: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Release</span><span className="text-[var(--daw-text)]">{p.release.toFixed(2)} s</span></div>
                  <input type="range" min={0.02} max={3.0} step={0.02} value={p.release} onChange={(e) => updateParams({ release: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-[var(--daw-text)]">Tuning &amp; LFO</div>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Osc2 Semi</span><span className="text-[var(--daw-text)]">{p.osc2Semitones} st</span></div>
                  <input type="range" min={-24} max={24} step={1} value={p.osc2Semitones} onChange={(e) => updateParams({ osc2Semitones: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Detune</span><span className="text-[var(--daw-text)]">{p.osc2DetuneCents} ct</span></div>
                  <input type="range" min={-40} max={40} step={1} value={p.osc2DetuneCents} onChange={(e) => updateParams({ osc2DetuneCents: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>LFO Rate</span><span className="text-[var(--daw-text)]">{p.lfoRate.toFixed(1)} Hz</span></div>
                  <input type="range" min={0.1} max={12} step={0.1} value={p.lfoRate} onChange={(e) => updateParams({ lfoRate: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>LFO Depth</span><span className="text-[var(--daw-text)]">{Math.round(p.lfoDepth)} Hz</span></div>
                  <input type="range" min={0} max={2400} step={20} value={p.lfoDepth} onChange={(e) => updateParams({ lfoDepth: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>
            </div>
          );
        })()}

        {channel.kind === 'fm' && (() => {
          const p = channel.params as FMParams;
          return (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs text-[var(--daw-text-muted)]">
              <div className="space-y-2">
                <div className="font-semibold text-[var(--daw-text)]">Operators</div>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Harmonicity</span><span className="text-[var(--daw-text)]">{p.harmonicity.toFixed(2)}x</span></div>
                  <input type="range" min={0.5} max={8} step={0.25} value={p.harmonicity} onChange={(e) => updateParams({ harmonicity: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Mod Index</span><span className="text-[var(--daw-text)]">{Math.round(p.modIndex)}</span></div>
                  <input type="range" min={0} max={1000} step={10} value={p.modIndex} onChange={(e) => updateParams({ modIndex: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Mod Decay</span><span className="text-[var(--daw-text)]">{p.modDecay.toFixed(2)} s</span></div>
                  <input type="range" min={0.04} max={2} step={0.02} value={p.modDecay} onChange={(e) => updateParams({ modDecay: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>
              <div className="space-y-2">
                <div className="font-semibold text-[var(--daw-text)]">Waveforms &amp; Filter</div>
                <select value={p.carrierWave} onChange={(e) => updateParams({ carrierWave: e.target.value as WaveformType })} className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]">
                  <option value="sine">Carrier: Sine</option>
                  <option value="triangle">Carrier: Triangle</option>
                  <option value="sawtooth">Carrier: Sawtooth</option>
                </select>
                <select value={p.modulatorWave} onChange={(e) => updateParams({ modulatorWave: e.target.value as WaveformType })} className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]">
                  <option value="sine">Mod: Sine</option>
                  <option value="triangle">Mod: Triangle</option>
                  <option value="square">Mod: Square</option>
                </select>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Cutoff</span><span className="text-[var(--daw-text)]">{Math.round(p.filterCutoff)} Hz</span></div>
                  <input type="range" min={400} max={14000} step={50} value={p.filterCutoff} onChange={(e) => updateParams({ filterCutoff: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>
              <div className="space-y-2">
                <div className="font-semibold text-[var(--daw-text)]">Envelope</div>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Attack</span><span className="text-[var(--daw-text)]">{p.attack.toFixed(3)} s</span></div>
                  <input type="range" min={0.002} max={1} step={0.005} value={p.attack} onChange={(e) => updateParams({ attack: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Decay</span><span className="text-[var(--daw-text)]">{p.decay.toFixed(2)} s</span></div>
                  <input type="range" min={0.04} max={2} step={0.02} value={p.decay} onChange={(e) => updateParams({ decay: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-mono"><span>Release</span><span className="text-[var(--daw-text)]">{p.release.toFixed(2)} s</span></div>
                  <input type="range" min={0.04} max={3} step={0.02} value={p.release} onChange={(e) => updateParams({ release: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>
            </div>
          );
        })()}

        {channel.kind === 'wavetable' && (() => {
          const p = channel.params as WavetableParams;
          return (
            <div className="grid gap-4 lg:grid-cols-2 text-xs text-[var(--daw-text-muted)]">
              <div>
                <div className="mb-2 font-semibold text-[var(--daw-text)]">Harmonic Partial Drawbars</div>
                <div className="flex h-28 items-end gap-2 rounded border border-[var(--daw-border-subtle)] bg-[var(--daw-bg)] p-3">
                  {p.harmonics.map((val, idx) => (
                    <div key={idx} className="flex flex-1 flex-col items-center gap-1">
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={val}
                        onChange={(e) => {
                          const next = [...p.harmonics];
                          next[idx] = Number(e.target.value);
                          updateParams({ harmonics: next });
                        }}
                        className="h-20 cursor-pointer accent-amber-500"
                        style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                      />
                      <span className="font-mono text-[10px]">H{idx + 1}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  <div className="flex justify-between font-mono"><span>Detune</span><span className="text-[var(--daw-text)]">{p.detuneCents} ct</span></div>
                  <input type="range" min={0} max={36} step={1} value={p.detuneCents} onChange={(e) => updateParams({ detuneCents: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label>
                  <div className="flex justify-between font-mono"><span>Cutoff</span><span className="text-[var(--daw-text)]">{Math.round(p.filterCutoff)} Hz</span></div>
                  <input type="range" min={200} max={14000} step={50} value={p.filterCutoff} onChange={(e) => updateParams({ filterCutoff: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label>
                  <div className="flex justify-between font-mono"><span>Attack</span><span className="text-[var(--daw-text)]">{p.attack.toFixed(2)} s</span></div>
                  <input type="range" min={0.005} max={2} step={0.01} value={p.attack} onChange={(e) => updateParams({ attack: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
                <label>
                  <div className="flex justify-between font-mono"><span>Release</span><span className="text-[var(--daw-text)]">{p.release.toFixed(2)} s</span></div>
                  <input type="range" min={0.05} max={4} step={0.05} value={p.release} onChange={(e) => updateParams({ release: Number(e.target.value) })} className="daw-slider w-full" />
                </label>
              </div>
            </div>
          );
        })()}

        {channel.kind === 'drum' && (() => {
          const p = channel.params as DrumParams;
          return (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs text-[var(--daw-text-muted)]">
              <label>
                <span className="mb-1 block font-semibold text-[var(--daw-text)]">Drum Voice</span>
                <select value={p.voice} onChange={(e) => updateParams({ voice: e.target.value as DrumVoiceType })} className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]">
                  <option value="kick">Kick</option>
                  <option value="snare">Snare</option>
                  <option value="clap">Clap</option>
                  <option value="hihatClosed">Closed Hi-Hat</option>
                  <option value="hihatOpen">Open Hi-Hat</option>
                  <option value="tom">Tom</option>
                  <option value="rim">Rimshot</option>
                  <option value="perc">Percussion</option>
                </select>
              </label>
              <label>
                <div className="flex justify-between font-mono"><span>Pitch</span><span className="text-[var(--daw-text)]">{Math.round(p.pitchHz)} Hz</span></div>
                <input type="range" min={35} max={900} step={2} value={p.pitchHz} onChange={(e) => updateParams({ pitchHz: Number(e.target.value) })} className="daw-slider w-full" />
              </label>
              <label>
                <div className="flex justify-between font-mono"><span>Decay</span><span className="text-[var(--daw-text)]">{p.decay.toFixed(2)} s</span></div>
                <input type="range" min={0.03} max={1.4} step={0.01} value={p.decay} onChange={(e) => updateParams({ decay: Number(e.target.value) })} className="daw-slider w-full" />
              </label>
              <label>
                <div className="flex justify-between font-mono"><span>Tone</span><span className="text-[var(--daw-text)]">{Math.round(p.tone * 100)}%</span></div>
                <input type="range" min={0} max={1} step={0.02} value={p.tone} onChange={(e) => updateParams({ tone: Number(e.target.value) })} className="daw-slider w-full" />
              </label>
              <label>
                <div className="flex justify-between font-mono"><span>Snap</span><span className="text-[var(--daw-text)]">{Math.round(p.snap * 100)}%</span></div>
                <input type="range" min={0} max={1} step={0.02} value={p.snap} onChange={(e) => updateParams({ snap: Number(e.target.value) })} className="daw-slider w-full" />
              </label>
              <label>
                <div className="flex justify-between font-mono"><span>Drive</span><span className="text-[var(--daw-text)]">{Math.round(p.drive * 100)}%</span></div>
                <input type="range" min={0} max={1} step={0.02} value={p.drive} onChange={(e) => updateParams({ drive: Number(e.target.value) })} className="daw-slider w-full" />
              </label>
            </div>
          );
        })()}

        {channel.kind === 'sampler' && (() => {
          const p = channel.params as SamplerParams;
          return (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs text-[var(--daw-text-muted)]">
              <label className="sm:col-span-2">
                <span className="mb-1 block font-semibold text-[var(--daw-text)]">Assigned Audio Asset</span>
                <select value={p.assetId ?? ''} onChange={(e) => updateParams({ assetId: e.target.value || undefined })} className="h-8 w-full rounded border border-[var(--daw-border)] bg-[var(--daw-surface-alt)] px-2 text-[var(--daw-text)]">
                  <option value="">None (Import audio in Browser)</option>
                  {project.assets.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.durationSec.toFixed(2)}s)</option>
                  ))}
                </select>
              </label>
              <label>
                <div className="flex justify-between font-mono"><span>Trim Start</span><span className="text-[var(--daw-text)]">{Math.round(p.trimStart * 100)}%</span></div>
                <input type="range" min={0} max={0.9} step={0.01} value={p.trimStart} onChange={(e) => updateParams({ trimStart: Number(e.target.value) })} className="daw-slider w-full" />
              </label>
              <label>
                <div className="flex justify-between font-mono"><span>Trim End</span><span className="text-[var(--daw-text)]">{Math.round(p.trimEnd * 100)}%</span></div>
                <input type="range" min={0.1} max={1} step={0.01} value={p.trimEnd} onChange={(e) => updateParams({ trimEnd: Number(e.target.value) })} className="daw-slider w-full" />
              </label>
              <label className="flex items-center gap-2 text-[var(--daw-text)]">
                <input type="checkbox" checked={p.reverse} onChange={(e) => updateParams({ reverse: e.target.checked })} className="accent-amber-500" />
                <span>Reverse</span>
              </label>
              <label className="flex items-center gap-2 text-[var(--daw-text)]">
                <input type="checkbox" checked={p.loop} onChange={(e) => updateParams({ loop: e.target.checked })} className="accent-amber-500" />
                <span>Loop</span>
              </label>
            </div>
          );
        })()}
      </div>

      {/* Playable Virtual Keyboard */}
      <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--daw-text)]">Keyboard Controller — {channel.name}</span>
          <span className="text-[11px] text-[var(--daw-text-muted)]">Keys A–L (white), W/E/T/Y/U/O/P (black)</span>
        </div>
        <VirtualKeyboard
          baseOctave={channel.name.toLowerCase().includes('bass') ? 2 : 3}
          octaveCount={2}
          onNotePlay={(midi, vel) => onAudition(channel.id, midi, vel)}
        />
      </div>
    </div>
  );
}
