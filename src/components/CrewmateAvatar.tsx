import { useEffect, useRef } from 'react';
import { drawCrewmate } from '../game/spriteRenderer';
import type { HatId } from '../shared/types';

interface CrewmateAvatarProps {
  colorIndex: number;
  hat?: HatId;
  size?: number;
  isGhost?: boolean;
  facing?: 1 | -1;
  className?: string;
}

export function CrewmateAvatar({
  colorIndex,
  hat = 'none',
  size = 48,
  isGhost = false,
  facing = 1,
  className = '',
}: CrewmateAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const scale = size / 62;
    drawCrewmate(ctx, {
      x: size / 2,
      y: size * 0.62,
      colorIndex,
      hat,
      facing,
      isGhost,
      scale,
    });
  }, [colorIndex, hat, size, isGhost, facing]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={`shrink-0 ${className}`}
    />
  );
}
