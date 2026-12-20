import { useEffect, useState } from 'react';
import { isBlackKey, midiToName } from '../engine/musicTheory';

interface VirtualKeyboardProps {
  baseOctave?: number;
  octaveCount?: number;
  onNotePlay: (midi: number, velocity?: number) => void;
  enableQwerty?: boolean;
}

const QWERTY_OFFSETS: Record<string, number> = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14,
  p: 15,
};

export function VirtualKeyboard({
  baseOctave = 3,
  octaveCount = 2,
  onNotePlay,
  enableQwerty = true,
}: VirtualKeyboardProps) {
  const [activeMidi, setActiveMidi] = useState<number | null>(null);
  const startMidi = (baseOctave + 1) * 12;
  const totalNotes = octaveCount * 12 + 1;
  const allMidis = Array.from({ length: totalNotes }, (_, i) => startMidi + i);
  const whiteKeys = allMidis.filter((m) => !isBlackKey(m));

  useEffect(() => {
    if (!enableQwerty) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const tag = (ev.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = ev.key.toLowerCase();
      if (key in QWERTY_OFFSETS) {
        const midi = startMidi + QWERTY_OFFSETS[key];
        setActiveMidi(midi);
        onNotePlay(midi, 106);
        window.setTimeout(() => setActiveMidi((prev) => (prev === midi ? null : prev)), 160);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableQwerty, startMidi, onNotePlay]);

  const trigger = (midi: number) => {
    setActiveMidi(midi);
    onNotePlay(midi, 108);
    window.setTimeout(() => setActiveMidi((prev) => (prev === midi ? null : prev)), 150);
  };

  return (
    <div className="select-none overflow-x-auto">
      <div className="relative flex h-24 min-w-[420px] rounded-md border border-[var(--daw-border)] bg-[#0b0d11] p-1">
        {whiteKeys.map((midi) => {
          const isPressed = activeMidi === midi;
          const nextMidi = midi + 1;
          const hasBlackAfter = allMidis.includes(nextMidi) && isBlackKey(nextMidi);

          return (
            <div key={midi} className="relative flex-1">
              <button
                type="button"
                onPointerDown={() => trigger(midi)}
                className={`flex h-full w-full items-end justify-center rounded-b-[3px] border border-[#222733] pb-1 font-mono text-[10px] transition-colors ${
                  isPressed
                    ? 'bg-[var(--daw-accent)] text-[#111317] font-semibold'
                    : 'bg-[#e8eaef] text-[#3f4654] hover:bg-white'
                }`}
              >
                {midi % 12 === 0 ? midiToName(midi) : ''}
              </button>
              {hasBlackAfter && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    trigger(nextMidi);
                  }}
                  aria-label={midiToName(nextMidi)}
                  className={`absolute top-0 right-0 z-10 h-[62%] w-[62%] translate-x-1/2 rounded-b-[3px] border border-black transition-colors ${
                    activeMidi === nextMidi
                      ? 'bg-[var(--daw-accent)]'
                      : 'bg-[#191c24] hover:bg-[#2a303e]'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
