import { useState } from 'react';

interface StudioBackdropImageProps {
  src: string;
  alt: string;
  className?: string;
  scrimClassName?: string;
}

export function StudioBackdropImage({
  src,
  alt,
  className = '',
  scrimClassName = 'bg-gradient-to-r from-[#0e1014]/92 via-[#0e1014]/70 to-[#0e1014]/40',
}: StudioBackdropImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-center"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-[#1b1f28] via-[#15181f] to-[#0e1014]" />
      )}
      <div className={`absolute inset-0 ${scrimClassName}`} />
    </div>
  );
}
