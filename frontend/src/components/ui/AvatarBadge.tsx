import React from 'react';
import { Bolt, Crown, Flame, Orbit, Sparkles, Trophy, Zap } from 'lucide-react';

const ICON_MAP: Record<string, React.FC<{ className?: string }>> = {
  apex: Zap,
  nova: Sparkles,
  sakura: Flame,
  pulse: Bolt,
  bolt: Bolt,
  orbit: Orbit,
  crown: Crown,
  trophy: Trophy,
};

interface AvatarBadgeProps {
  avatar?: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
}

export const AvatarBadge: React.FC<AvatarBadgeProps> = ({
  avatar = 'apex',
  color = '#38bdf8',
  size = 'md',
  online,
}) => {
  const Icon = ICON_MAP[avatar] || Zap;
  const dims =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
        ? 'w-12 h-12 rounded-xl'
        : size === 'xl'
          ? 'w-16 h-16 rounded-2xl'
          : 'w-9 h-9 rounded-xl';
  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : size === 'xl' ? 'w-7 h-7' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${dims} flex items-center justify-center border border-white/20 shadow-lg`}
        style={{
          background: `linear-gradient(135deg, ${color}33 0%, ${color}18 100%)`,
          boxShadow: `0 0 18px ${color}25`,
        }}
      >
        <Icon className={iconSize} />
      </div>
      {online !== undefined && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#090f1a] ${
            online ? 'bg-emerald-400' : 'bg-slate-600'
          }`}
        />
      )}
    </div>
  );
};
