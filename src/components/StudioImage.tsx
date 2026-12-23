import { useState } from 'react';
import { Camera } from 'lucide-react';
import { sanitizeImageUrl } from '../utils/urlSafety';

interface StudioImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function StudioImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: StudioImageProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeImageUrl(src);

  if (failed || !safeSrc) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#ECEEF0] via-[#E5E7EB] to-[#DCE4DF] text-[#4B5563] px-4 text-center ${className}`}
      >
        <Camera className="w-6 h-6 text-[#0F5132]/60 mb-1.5" strokeWidth={1.6} />
        {fallbackTitle ? (
          <span className="text-xs font-medium text-[#374151] line-clamp-1">
            {fallbackTitle}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
