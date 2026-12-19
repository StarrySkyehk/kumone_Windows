import React from 'react';
import { ChevronRight, Play } from 'lucide-react';
import { formatPlayCount, sizedImage } from '../lib/format';

export const ArtworkImage: React.FC<{
  src?: string | null;
  alt?: string;
  size?: number;
  className?: string;
  rounded?: string;
}> = ({ src, alt = '', size = 360, className = '', rounded = 'rounded-xl' }) => {
  const url = sizedImage(src, size);
  if (!url) {
    return (
      <div
        className={`${rounded} ${className} bg-[var(--km-card-active)] flex items-center justify-center text-[var(--km-text-tertiary)]`}
      >
        <span className="text-lg opacity-50">♪</span>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      draggable={false}
      className={`${rounded} ${className} object-cover bg-[var(--km-card-active)]`}
    />
  );
};

export const SectionHeader: React.FC<{
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, actionLabel, onAction }) => (
  <div className="flex items-center justify-between mb-3.5 mt-7 first:mt-1">
    <button
      onClick={onAction}
      disabled={!onAction}
      className={`group flex items-center gap-1 text-[19px] font-bold tracking-tight text-[var(--km-text)] ${
        onAction ? 'cursor-pointer hover:opacity-80' : 'cursor-default'
      }`}
    >
      <span>{title}</span>
      {onAction && (
        <ChevronRight className="w-4 h-4 text-[var(--km-text-tertiary)] group-hover:translate-x-0.5 transition-transform" />
      )}
    </button>
    {actionLabel && onAction && (
      <button
        onClick={onAction}
        className="text-xs font-medium text-[var(--km-text-secondary)] hover:text-[var(--km-accent)] transition-colors cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const CoverCard: React.FC<{
  title: string;
  subtitle?: string | null;
  coverUrl?: string | null;
  playCount?: number;
  badgeIcon?: React.ReactNode;
  onClick?: () => void;
  onPlay?: (e: React.MouseEvent) => void;
  centerText?: boolean;
}> = ({ title, subtitle, coverUrl, playCount, badgeIcon, onClick, onPlay, centerText }) => (
  <div
    onClick={onClick}
    className="group cursor-pointer flex flex-col w-full min-w-0 select-none"
  >
    <div className="relative aspect-square w-full rounded-xl overflow-hidden shadow-[var(--km-shadow-card)] bg-[var(--km-card-active)] transition-transform duration-200 group-hover:-translate-y-0.5">
      <ArtworkImage src={coverUrl} alt={title} size={420} className="w-full h-full" rounded="rounded-none" />
      {badgeIcon && (
        <div className="absolute top-2 left-2 w-6 h-6 rounded-full bg-black/35 backdrop-blur-md text-white flex items-center justify-center">
          {badgeIcon}
        </div>
      )}
      {typeof playCount === 'number' && playCount > 0 && (
        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-black/40 backdrop-blur-md text-white text-[10px] font-medium flex items-center gap-0.5">
          <Play className="w-2.5 h-2.5 fill-white" />
          <span>{formatPlayCount(playCount)}</span>
        </div>
      )}
      {onPlay && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onPlay(e);
          }}
          className="absolute right-2.5 bottom-2.5 w-9 h-9 rounded-full bg-white/90 text-[#111] shadow-lg flex items-center justify-center opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 hover:scale-105 cursor-pointer"
          aria-label="Play"
        >
          <Play className="w-4 h-4 fill-[#111] ml-0.5" />
        </button>
      )}
    </div>
    <div className={`mt-2 min-w-0 ${centerText ? 'text-center' : ''}`}>
      <div className="text-[13px] font-medium text-[var(--km-text)] leading-snug line-clamp-2">
        {title}
      </div>
      {subtitle && (
        <div className="text-[11.5px] text-[var(--km-text-secondary)] truncate mt-0.5">
          {subtitle}
        </div>
      )}
    </div>
  </div>
);

export const ArtistCard: React.FC<{
  name: string;
  picUrl?: string | null;
  onClick?: () => void;
}> = ({ name, picUrl, onClick }) => (
  <button
    onClick={onClick}
    className="group flex flex-col items-center cursor-pointer w-full min-w-0"
  >
    <div className="aspect-square w-full rounded-full overflow-hidden shadow-[var(--km-shadow-card)] bg-[var(--km-card-active)] transition-transform duration-200 group-hover:-translate-y-0.5">
      <ArtworkImage src={picUrl} alt={name} size={320} className="w-full h-full" rounded="rounded-full" />
    </div>
    <span className="mt-2 text-[13px] font-medium text-[var(--km-text)] truncate w-full text-center">
      {name}
    </span>
  </button>
);

export const FeatureCard: React.FC<{
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  gradient: string;
  coverUrl?: string | null;
  onClick?: () => void;
}> = ({ title, subtitle, icon, gradient, coverUrl, onClick }) => (
  <button
    onClick={onClick}
    className="group relative h-[132px] rounded-2xl overflow-hidden text-left p-4 flex flex-col justify-between shadow-[var(--km-shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--km-shadow-float)] cursor-pointer"
    style={{ background: gradient }}
  >
    {coverUrl && (
      <>
        <img
          src={sizedImage(coverUrl, 600)}
          alt=""
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.68) 100%)',
          }}
        />
      </>
    )}
    <div className="relative z-10 w-8 h-8 rounded-full bg-white/22 backdrop-blur-md text-white flex items-center justify-center">
      {icon}
    </div>
    <div className="relative z-10 text-white">
      <div className="text-[17px] font-bold tracking-tight leading-tight">{title}</div>
      <div className="text-[12px] text-white/85 mt-0.5 truncate">{subtitle}</div>
    </div>
  </button>
);

export const HorizontalShelf: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 -mx-1 px-1">
    {children}
  </div>
);

export const CardSkeletonRow: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="flex flex-col">
        <div className="aspect-square rounded-xl km-shimmer" />
        <div className="h-3.5 w-4/5 rounded km-shimmer mt-2.5" />
        <div className="h-3 w-1/2 rounded km-shimmer mt-1.5" />
      </div>
    ))}
  </div>
);

export const StateMessage: React.FC<{
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ icon, title, subtitle, action }) => (
  <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
    {icon && <div className="text-[var(--km-text-tertiary)] mb-3">{icon}</div>}
    <div className="text-[15px] font-semibold text-[var(--km-text)]">{title}</div>
    {subtitle && (
      <div className="text-[13px] text-[var(--km-text-secondary)] mt-1 max-w-sm">
        {subtitle}
      </div>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
