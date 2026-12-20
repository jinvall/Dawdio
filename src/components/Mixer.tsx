import { useState } from 'react';
import { STUDIO_MEDIA } from '../engine/studioMedia';
import {
  MeterSnapshot,
  MixerChannel,
  UniversalProject,
  formatDb,
} from '../engine/types';
import { StudioBackdropImage } from './StudioBackdropImage';

interface MixerProps {
  project: UniversalProject;
  meters: MeterSnapshot;
  onUpdateProject: (fn: (prev: UniversalProject) => UniversalProject) => void;
}

export function Mixer({ project, meters, onUpdateProject }: MixerProps) {
  const [selectedMxId, setSelectedMxId] = useState<string>(project.mixer.channels[0]?.id ?? '');
  const selectedMx = project.mixer.channels.find((c) => c.id === selectedMxId) ?? project.mixer.channels[0];

  const updateChannel = (id: string, patch: Partial<MixerChannel>) => {
    onUpdateProject((prev) => ({
      ...prev,
      mixer: {
        ...prev.mixer,
        channels: prev.mixer.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      },
    }));
  };

  const updateEffect = (
    mxId: string,
    fxId: string,
    patch: { enabled?: boolean; params?: Record<string, number> },
  ) => {
    onUpdateProject((prev) => ({
      ...prev,
      mixer: {
        ...prev.mixer,
        channels: prev.mixer.channels.map((c) => {
          if (c.id !== mxId) return c;
          return {
            ...c,
            effects: c.effects.map((fx) =>
              fx.id !== fxId
                ? fx
                : {
                    ...fx,
                    enabled: patch.enabled ?? fx.enabled,
                    params: patch.params ? { ...fx.params, ...patch.params } : fx.params,
                  },
            ),
          };
        }),
      },
    }));
  };

  const updateMaster = (patch: Partial<UniversalProject['mixer']['master']>) => {
    onUpdateProject((prev) => ({
      ...prev,
      mixer: {
        ...prev.mixer,
        master: { ...prev.mixer.master, ...patch },
      },
    }));
  };

  const master = project.mixer.master;

  return (
    <div className="flex h-full flex-col gap-3 overflow-auto p-3 lg:p-4">
      {/* Realistic Console Surface Banner */}
      <div className="relative overflow-hidden rounded-lg border border-[var(--daw-border)]">
        <StudioBackdropImage
          src={STUDIO_MEDIA.consoleSurface}
          alt="Brushed dark aluminum audio mixing console surface"
          scrimClassName="bg-gradient-to-r from-[#0e1014]/92 via-[#0e1014]/78 to-[#0e1014]/45"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-[#f3f5f8]">Mixing Console &amp; Effects Rack</h2>
            <p className="text-xs text-[#b7bfcc]">
              {project.mixer.channels.length} stereo channels · Insert EQ, Compressor, Saturation, Chorus · Send Delay &amp; Reverb
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#e6e9ef]">
            Master Peak {formatDb(Math.max(meters.masterPeakL, meters.masterPeakR))} dBFS
          </span>
        </div>
      </div>

      {/* Console Strip Grid */}
      <div className="flex gap-3 overflow-x-auto pb-1">
        {project.mixer.channels.map((mx) => {
          const peak = meters.channelPeaks[mx.id] ?? 0;
          const peakPct = Math.min(100, Math.round(peak * 90));
          const isSelected = selectedMx?.id === mx.id;
          return (
            <div
              key={mx.id}
              onClick={() => setSelectedMxId(mx.id)}
              className={`flex w-32 shrink-0 flex-col gap-2 rounded-lg border p-2.5 transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[var(--daw-accent)] bg-[var(--daw-surface-alt)]'
                  : 'border-[var(--daw-border)] bg-[var(--daw-surface)] hover:bg-[var(--daw-surface-alt)]'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: mx.color }} />
                <span className="truncate text-xs font-semibold text-[var(--daw-text)]">{mx.name}</span>
              </div>

              {/* Pan */}
              <label className="space-y-0.5 text-[10px] text-[var(--daw-text-muted)]">
                <div className="flex justify-between font-mono tabular-nums">
                  <span>Pan</span>
                  <span>{mx.pan === 0 ? 'C' : mx.pan < 0 ? `L${Math.round(Math.abs(mx.pan) * 100)}` : `R${Math.round(mx.pan * 100)}`}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={mx.pan}
                  onChange={(e) => updateChannel(mx.id, { pan: Number(e.target.value) })}
                  className="daw-slider w-full"
                />
              </label>

              {/* Sends */}
              <div className="space-y-1 text-[10px] text-[var(--daw-text-muted)]">
                <label className="flex items-center justify-between gap-1">
                  <span>Dly</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={mx.sendDelay}
                    onChange={(e) => updateChannel(mx.id, { sendDelay: Number(e.target.value) })}
                    className="daw-slider w-16"
                  />
                </label>
                <label className="flex items-center justify-between gap-1">
                  <span>Rev</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={mx.sendReverb}
                    onChange={(e) => updateChannel(mx.id, { sendReverb: Number(e.target.value) })}
                    className="daw-slider w-16"
                  />
                </label>
              </div>

              {/* Fader + Live Peak Meter */}
              <div className="flex items-center justify-center gap-3 py-1">
                <input
                  type="range"
                  min={0}
                  max={1.4}
                  step={0.01}
                  value={mx.volume}
                  aria-label={`${mx.name} volume`}
                  onChange={(e) => updateChannel(mx.id, { volume: Number(e.target.value) })}
                  className="daw-fader"
                />
                <div className="relative h-[132px] w-3 overflow-hidden rounded-[2px] border border-[var(--daw-border)] bg-[#0b0d11]">
                  <div
                    className={`absolute bottom-0 left-0 right-0 transition-[height] duration-75 ${
                      peak > 0.96 ? 'bg-red-500' : peak > 0.72 ? 'bg-amber-400' : 'bg-emerald-500'
                    }`}
                    style={{ height: `${peakPct}%` }}
                  />
                </div>
              </div>

              <div className="text-center font-mono text-[11px] tabular-nums text-[var(--daw-text)]">
                {formatDb(mx.volume)} dB
              </div>

              {/* M / S / Phase */}
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(mx.id, { mute: !mx.mute });
                  }}
                  className={`flex-1 rounded py-1 text-[10px] font-semibold ${
                    mx.mute ? 'bg-red-600/25 text-red-400' : 'bg-[var(--daw-surface-raised)] text-[var(--daw-text-muted)]'
                  }`}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(mx.id, { solo: !mx.solo });
                  }}
                  className={`flex-1 rounded py-1 text-[10px] font-semibold ${
                    mx.solo ? 'bg-amber-500/25 text-amber-400' : 'bg-[var(--daw-surface-raised)] text-[var(--daw-text-muted)]'
                  }`}
                >
                  S
                </button>
                <button
                  type="button"
                  title="Invert phase (polarity)"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateChannel(mx.id, { phaseInvert: !mx.phaseInvert });
                  }}
                  className={`flex-1 rounded py-1 font-mono text-[10px] ${
                    mx.phaseInvert ? 'bg-sky-500/25 text-sky-400' : 'bg-[var(--daw-surface-raised)] text-[var(--daw-text-muted)]'
                  }`}
                >
                  Ø
                </button>
              </div>
            </div>
          );
        })}

        {/* Master Channel Strip with realistic VU rack backdrop */}
        <div className="relative flex w-40 shrink-0 flex-col gap-2 overflow-hidden rounded-lg border border-[var(--daw-accent)]/60 bg-[var(--daw-surface)] p-2.5">
          <div className="relative -mx-2.5 -mt-2.5 mb-1 h-12 overflow-hidden border-b border-[var(--daw-border)]">
            <StudioBackdropImage
              src={STUDIO_MEDIA.masteringRack}
              alt="Analog mastering rack with warm amber VU meters"
              scrimClassName="bg-gradient-to-t from-[#0e1014]/90 to-[#0e1014]/25"
            />
            <span className="relative flex h-full items-end px-2.5 pb-1 text-xs font-semibold text-[#f3f5f8]">
              Master Bus
            </span>
          </div>

          <div className="flex items-center justify-center gap-3 py-1">
            <input
              type="range"
              min={0}
              max={1.4}
              step={0.01}
              value={master.volume}
              aria-label="Master volume"
              onChange={(e) => updateMaster({ volume: Number(e.target.value) })}
              className="daw-fader"
            />
            <div className="flex gap-1">
              <div className="relative h-[132px] w-2.5 overflow-hidden rounded-[2px] border border-[var(--daw-border)] bg-[#0b0d11]">
                <div
                  className={`absolute bottom-0 left-0 right-0 transition-[height] duration-75 ${
                    meters.masterPeakL > 0.96 ? 'bg-red-500' : meters.masterPeakL > 0.72 ? 'bg-amber-400' : 'bg-emerald-500'
                  }`}
                  style={{ height: `${Math.min(100, Math.round(meters.masterPeakL * 92))}%` }}
                />
              </div>
              <div className="relative h-[132px] w-2.5 overflow-hidden rounded-[2px] border border-[var(--daw-border)] bg-[#0b0d11]">
                <div
                  className={`absolute bottom-0 left-0 right-0 transition-[height] duration-75 ${
                    meters.masterPeakR > 0.96 ? 'bg-red-500' : meters.masterPeakR > 0.72 ? 'bg-amber-400' : 'bg-emerald-500'
                  }`}
                  style={{ height: `${Math.min(100, Math.round(meters.masterPeakR * 92))}%` }}
                />
              </div>
            </div>
          </div>

          <div className="text-center font-mono text-xs font-semibold tabular-nums text-[var(--daw-text)]">
            {formatDb(master.volume)} dB
          </div>

          <button
            type="button"
            onClick={() => updateMaster({ limiterEnabled: !master.limiterEnabled })}
            className={`rounded py-1 text-[11px] font-semibold ${
              master.limiterEnabled ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]' : 'bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)]'
            }`}
          >
            Limiter {master.limiterEnabled ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => updateMaster({ mute: !master.mute })}
            className={`rounded py-1 text-[11px] font-semibold ${
              master.mute ? 'bg-red-600/25 text-red-400' : 'bg-[var(--daw-surface-alt)] text-[var(--daw-text-muted)]'
            }`}
          >
            Mute Master
          </button>
        </div>
      </div>

      {/* Bottom Split: Selected Channel Insert Effects + Master Send Buses */}
      <div className="grid gap-3 lg:grid-cols-2">
        {selectedMx && (
          <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-3">
            <h3 className="mb-2.5 text-xs font-semibold text-[var(--daw-text)]">
              Insert FX Chain — {selectedMx.name}
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {selectedMx.effects.map((fx) => (
                <div
                  key={fx.id}
                  className="rounded-md border border-[var(--daw-border-subtle)] bg-[var(--daw-surface-alt)] p-2.5"
                >
                  <label className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--daw-text)]">
                    <span className="capitalize">{fx.kind === 'eq3' ? '3-Band EQ' : fx.kind}</span>
                    <input
                      type="checkbox"
                      checked={fx.enabled}
                      onChange={(e) => updateEffect(selectedMx.id, fx.id, { enabled: e.target.checked })}
                      className="accent-amber-500"
                    />
                  </label>
                  <div className="space-y-1.5 text-[11px] text-[var(--daw-text-muted)]">
                    {Object.entries(fx.params).map(([key, val]) => {
                      const range =
                        key.endsWith('Db')
                          ? { min: -18, max: 18, step: 0.5 }
                          : key === 'ratio'
                            ? { min: 1, max: 16, step: 0.5 }
                            : key === 'midFreq'
                              ? { min: 250, max: 5000, step: 50 }
                              : key === 'rate'
                                ? { min: 0.2, max: 6, step: 0.1 }
                                : key === 'depth'
                                  ? { min: 0.0005, max: 0.01, step: 0.0005 }
                                  : key === 'attack' || key === 'release'
                                    ? { min: 0.002, max: 0.6, step: 0.005 }
                                    : { min: 0, max: 1, step: 0.02 };
                      return (
                        <label key={key} className="block">
                          <div className="flex justify-between font-mono tabular-nums">
                            <span>{key}</span>
                            <span className="text-[var(--daw-text)]">{Number(val.toFixed(2))}</span>
                          </div>
                          <input
                            type="range"
                            min={range.min}
                            max={range.max}
                            step={range.step}
                            value={val}
                            onChange={(e) =>
                              updateEffect(selectedMx.id, fx.id, {
                                params: { [key]: Number(e.target.value) },
                              })
                            }
                            className="daw-slider w-full"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Master Processing & Global Send Returns */}
        <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-3">
          <h3 className="mb-2.5 text-xs font-semibold text-[var(--daw-text)]">
            Master EQ, Limiter &amp; Send Returns
          </h3>
          <div className="grid grid-cols-2 gap-3 text-[11px] text-[var(--daw-text-muted)] sm:grid-cols-3">
            <label>
              <div className="flex justify-between font-mono"><span>Low EQ</span><span className="text-[var(--daw-text)]">{master.eqLowDb.toFixed(1)} dB</span></div>
              <input type="range" min={-12} max={12} step={0.5} value={master.eqLowDb} onChange={(e) => updateMaster({ eqLowDb: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>Mid EQ</span><span className="text-[var(--daw-text)]">{master.eqMidDb.toFixed(1)} dB</span></div>
              <input type="range" min={-12} max={12} step={0.5} value={master.eqMidDb} onChange={(e) => updateMaster({ eqMidDb: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>High EQ</span><span className="text-[var(--daw-text)]">{master.eqHighDb.toFixed(1)} dB</span></div>
              <input type="range" min={-12} max={12} step={0.5} value={master.eqHighDb} onChange={(e) => updateMaster({ eqHighDb: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>Delay Time</span><span className="text-[var(--daw-text)]">{master.delayTimeSec.toFixed(2)} s</span></div>
              <input type="range" min={0.08} max={1.0} step={0.01} value={master.delayTimeSec} onChange={(e) => updateMaster({ delayTimeSec: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>Delay Fdbk</span><span className="text-[var(--daw-text)]">{Math.round(master.delayFeedback * 100)}%</span></div>
              <input type="range" min={0} max={0.82} step={0.02} value={master.delayFeedback} onChange={(e) => updateMaster({ delayFeedback: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>Delay Return</span><span className="text-[var(--daw-text)]">{Math.round(master.delayMix * 100)}%</span></div>
              <input type="range" min={0} max={1} step={0.02} value={master.delayMix} onChange={(e) => updateMaster({ delayMix: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>Reverb Decay</span><span className="text-[var(--daw-text)]">{master.reverbDecaySec.toFixed(1)} s</span></div>
              <input type="range" min={0.4} max={4.5} step={0.1} value={master.reverbDecaySec} onChange={(e) => updateMaster({ reverbDecaySec: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>Reverb Return</span><span className="text-[var(--daw-text)]">{Math.round(master.reverbMix * 100)}%</span></div>
              <input type="range" min={0} max={1} step={0.02} value={master.reverbMix} onChange={(e) => updateMaster({ reverbMix: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
            <label>
              <div className="flex justify-between font-mono"><span>Ceiling</span><span className="text-[var(--daw-text)]">{master.limiterCeilingDb.toFixed(1)} dB</span></div>
              <input type="range" min={-6} max={0} step={0.1} value={master.limiterCeilingDb} onChange={(e) => updateMaster({ limiterCeilingDb: Number(e.target.value) })} className="daw-slider w-full" />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
