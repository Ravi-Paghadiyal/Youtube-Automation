import { HEATMAP_HOURS_IST, WEEKDAY_LABELS } from '@/mock/analytics';
import type { HeatmapCell } from '@/lib/types';
import { cn } from '@/lib/utils';

function getCellColor(score: number): string {
  if (score >= 82) return 'bg-[#FF8A3D]';
  if (score >= 65) return 'bg-[#FFD23F]';
  if (score >= 45) return 'bg-[#7CC4FF]';
  return 'bg-[#FFF6E5]';
}

export function HeatmapGrid({
  cells,
  compact = false,
}: {
  cells: HeatmapCell[];
  compact?: boolean;
}) {
  const cellMap = new Map(
    cells.map((c) => [`${c.weekday}-${c.hourIst}`, c.score])
  );

  return (
    <div className="overflow-x-auto">
      <div className={cn('min-w-[360px]', compact ? 'space-y-1.5' : 'space-y-2')}>
        <div className="grid grid-cols-[44px_repeat(9,minmax(0,1fr))] gap-1.5 text-center font-mono text-[11px] font-bold">
          <div className="text-left">Day</div>
          {HEATMAP_HOURS_IST.map((hour) => (
            <div key={hour}>{hour % 12 === 0 ? 12 : hour % 12} {hour < 12 ? 'AM' : 'PM'}</div>
          ))}
        </div>

        {WEEKDAY_LABELS.map((day, weekday) => (
          <div
            key={day}
            className="grid grid-cols-[44px_repeat(9,minmax(0,1fr))] items-center gap-1.5"
          >
            <div className="font-mono text-xs font-bold">{day}</div>
            {HEATMAP_HOURS_IST.map((hour) => {
              const score = cellMap.get(`${weekday}-${hour}`) ?? 0;
              return (
                <div
                  key={`${weekday}-${hour}`}
                  title={`${day} ${String(hour).padStart(2, '0')}:00 IST — score ${score}/100`}
                  className={cn(
                    'flex items-center justify-center border-[2px] border-[#111111] rounded-[6px] font-mono text-[11px] font-bold',
                    compact ? 'h-7' : 'h-9',
                    getCellColor(score)
                  )}
                >
                  {compact ? '' : score}
                </div>
              );
            })}
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-bold">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-3.5 border-[2px] border-[#111111] bg-[#FFF6E5] rounded-[4px]" />
            Low
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-3.5 border-[2px] border-[#111111] bg-[#7CC4FF] rounded-[4px]" />
            Medium
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-3.5 border-[2px] border-[#111111] bg-[#FFD23F] rounded-[4px]" />
            Strong
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-3.5 border-[2px] border-[#111111] bg-[#FF8A3D] rounded-[4px]" />
            Peak IST
          </span>
        </div>
      </div>
    </div>
  );
}
