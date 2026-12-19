import React from 'react';
import { sizedImage } from '../lib/format';

export const VinylTurntable: React.FC<{
  coverUrl?: string | null;
  isPlaying: boolean;
}> = ({ coverUrl, isPlaying }) => {
  return (
    <div className="relative w-[300px] h-[300px] sm:w-[330px] sm:h-[330px] flex items-center justify-center select-none">
      {/* Tonearm */}
      <div
        className="absolute -top-6 right-8 z-20 origin-[16px_16px] transition-transform duration-500 ease-out pointer-events-none"
        style={{
          transform: isPlaying ? 'rotate(24deg)' : 'rotate(0deg)',
        }}
      >
        <div className="w-8 h-8 rounded-full bg-white/85 shadow-lg border-4 border-neutral-300" />
        <div className="w-1.5 h-32 bg-gradient-to-b from-neutral-200 to-neutral-400 rounded-full mx-auto -mt-2 rotate-[12deg] origin-top shadow-md">
          <div className="absolute -bottom-3 -left-2 w-5 h-7 rounded bg-neutral-700 border border-white/25 shadow-lg" />
        </div>
      </div>

      {/* Outer translucent rim */}
      <div className="w-full h-full rounded-full bg-white/10 backdrop-blur-sm p-3 shadow-[0_24px_60px_rgba(0,0,0,0.45)] flex items-center justify-center">
        {/* Vinyl disc */}
        <div
          className={`w-full h-full rounded-full flex items-center justify-center relative km-vinyl-spin ${
            isPlaying ? '' : 'km-vinyl-paused'
          }`}
          style={{
            background:
              'radial-gradient(circle, #18181b 28%, #0d0d10 38%, #222227 39%, #111114 48%, #1e1e23 49%, #0e0e11 60%, #232329 61%, #101013 72%, #1d1d22 73%, #09090b 100%)',
          }}
        >
          {/* Subtle sheen */}
          <div
            className="absolute inset-0 rounded-full opacity-25 pointer-events-none"
            style={{
              background:
                'conic-gradient(from 40deg, transparent 0deg, rgba(255,255,255,0.45) 35deg, transparent 70deg, transparent 180deg, rgba(255,255,255,0.3) 215deg, transparent 250deg)',
            }}
          />
          {/* Album art center label */}
          <div className="w-[62%] h-[62%] rounded-full overflow-hidden border-[6px] border-[#111] shadow-inner bg-neutral-800 relative z-10">
            {coverUrl ? (
              <img
                src={sizedImage(coverUrl, 600)}
                alt=""
                draggable={false}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-white/40 text-5xl">
                ♪
              </div>
            )}
          </div>
          {/* Spindle dot */}
          <div className="absolute w-3.5 h-3.5 rounded-full bg-black/75 border border-white/25 z-20" />
        </div>
      </div>
    </div>
  );
};
