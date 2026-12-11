import React, { useEffect, useRef, useState } from 'react';
import {
  drawFallbackStudioCanvas,
  extractDriveFileId,
  toDirectImageUrl,
} from '../utils/mediaStudio';

interface StudioCanvasImageProps {
  src: string;
  alt: string;
  assetKey?: string;
  badgeText?: string;
  accentColor?: string;
  className?: string;
}

export const StudioCanvasImage: React.FC<StudioCanvasImageProps> = ({
  src,
  alt,
  assetKey = 'MEDIA_CARD',
  badgeText = 'ח. סבן',
  accentColor = '#008069',
  className = 'w-full h-36 object-cover',
}) => {
  const driveId = extractDriveFileId(src);
  const candidates = driveId
    ? [
        toDirectImageUrl(src, 'lh3'),
        toDirectImageUrl(src, 'uc'),
        toDirectImageUrl(src, 'thumbnail'),
      ]
    : src
    ? [src]
    : [];

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [useCanvasFallback, setUseCanvasFallback] = useState(candidates.length === 0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setCandidateIdx(0);
    setUseCanvasFallback(candidates.length === 0);
  }, [src, candidates.length]);

  useEffect(() => {
    if (useCanvasFallback && canvasRef.current) {
      drawFallbackStudioCanvas(canvasRef.current, {
        key: assetKey,
        label: alt,
        badgeText,
        accentColor,
      });
    }
  }, [useCanvasFallback, assetKey, alt, badgeText, accentColor]);

  if (useCanvasFallback || !candidates[candidateIdx]) {
    return (
      <canvas
        ref={canvasRef}
        width={480}
        height={270}
        className={`${className} bg-slate-50 border border-slate-200`}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={candidates[candidateIdx]}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (candidateIdx + 1 < candidates.length) {
          setCandidateIdx((i) => i + 1);
        } else {
          setUseCanvasFallback(true);
        }
      }}
    />
  );
};
