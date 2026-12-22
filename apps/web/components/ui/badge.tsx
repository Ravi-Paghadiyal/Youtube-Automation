import * as React from 'react';
import { Instagram, Youtube } from 'lucide-react';
import { HEALTH_STYLES, STATUS_STYLES } from '@/lib/format';
import type { AccountHealth, Platform, TargetStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

export function Badge({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        'nb-chip inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-bold text-[#111111]',
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: TargetStatus }) {
  const meta = STATUS_STYLES[status];
  return <Badge className={meta.bgClass}>{meta.label}</Badge>;
}

export function HealthBadge({ health }: { health: AccountHealth }) {
  const meta = HEALTH_STYLES[health];
  return <Badge className={meta.bgClass}>{meta.label}</Badge>;
}

export function PlatformBadge({ platform }: { platform: Platform }) {
  if (platform === 'youtube') {
    return (
      <Badge className="bg-[#FF6B6B] text-[#111111]">
        <Youtube className="h-3.5 w-3.5" aria-hidden="true" />
        YouTube
      </Badge>
    );
  }
  return (
    <Badge className="bg-[#FF90E8] text-[#111111]">
      <Instagram className="h-3.5 w-3.5" aria-hidden="true" />
      Instagram
    </Badge>
  );
}
