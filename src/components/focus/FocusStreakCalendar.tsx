import { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Flame, Trophy, CheckCircle2, Clock } from 'lucide-react';
import type { FocusStreakSummary, HeatmapCell, YearHeatmapData } from '../../utils/focusTimerUtils';
import { formatFocusTotalDuration } from '../../utils/focusTimerUtils';

export interface FocusStreakCalendarProps {
  heatmap: YearHeatmapData;
  summary: FocusStreakSummary;
  loading?: boolean;
  compact?: boolean;
}

/**
 * GitHub contribution-style current-year Focus activity grid with real completed-session
 * intensity shading, hover/focus day inspection, and accurate streak analytics.
 */
export default function FocusStreakCalendar({
  heatmap,
  summary,
  loading = false,
  compact = true,
}: FocusStreakCalendarProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);

  // Scroll horizontally to show the most recent weeks by default in compact sidebar width
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
  }, [heatmap.weeks.length, compact]);

  const formatCellTooltip = (cell: HeatmapCell): string => {
    const parsed = parseISO(cell.date);
    const labelDate = Number.isNaN(parsed.getTime()) ? cell.date : format(parsed, 'MMM d, yyyy');
    if (cell.count === 0) {
      return `${labelDate}: 0 focus sessions`;
    }
    return `${labelDate}: ${cell.count} focus session${cell.count === 1 ? '' : 's'} (${cell.minutes}m)`;
  };

  return (
    <div className="ft-streak-section" aria-label="Focus Streak Calendar">
      <div className="ft-section-head">
        <div className="ft-section-title-group">
          <span className="ft-section-title">{heatmap.year} Focus Activity</span>
          <span className="ft-section-sub">
            {summary.totalSessions} session{summary.totalSessions === 1 ? '' : 's'} ·{' '}
            {formatFocusTotalDuration(summary.totalFocusSeconds)}
          </span>
        </div>
      </div>

      {/* 4 Key Streak & Volume Metrics */}
      <div className="ft-streak-metrics">
        <div className="ft-metric-pill">
          <span className="ft-metric-label">
            <Flame size={11} color="#22d3ee" /> Current
          </span>
          <span className="ft-metric-value">
            {summary.currentStreak}d
          </span>
        </div>
        <div className="ft-metric-pill">
          <span className="ft-metric-label">
            <Trophy size={11} color="#38bdf8" /> Longest
          </span>
          <span className="ft-metric-value">
            {summary.longestStreak}d
          </span>
        </div>
        <div className="ft-metric-pill">
          <span className="ft-metric-label">
            <CheckCircle2 size={11} color="#60a5fa" /> Sessions
          </span>
          <span className="ft-metric-value">{summary.totalSessions}</span>
        </div>
        <div className="ft-metric-pill">
          <span className="ft-metric-label">
            <Clock size={11} color="#818cf8" /> Focus Time
          </span>
          <span className="ft-metric-value">
            {formatFocusTotalDuration(summary.totalFocusSeconds)}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="ft-heatmap-loading">Loading focus history...</div>
      ) : (
        <div className="ft-heatmap-card">
          <div className="ft-heatmap-scroll" ref={scrollContainerRef}>
            <div className="ft-heatmap-inner">
              {/* Month Labels */}
              <div className="ft-heatmap-months" aria-hidden="true">
                {heatmap.monthLabels.map((m) => (
                  <span
                    key={`${m.label}-${m.weekIndex}`}
                    className="ft-heatmap-month-label"
                    style={{ gridColumnStart: m.weekIndex + 1 }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>

              {/* 53 Weeks x 7 Days Grid */}
              <div className="ft-heatmap-grid" role="grid" aria-label={`${heatmap.year} daily focus heatmap`}>
                {heatmap.weeks.map((week, wIdx) => (
                  <div key={`w-${wIdx}`} className="ft-heatmap-col" role="row">
                    {week.map((cell) => {
                      if (!cell.inYear) {
                        return <div key={cell.date} className="ft-heatmap-cell ft-heatmap-cell--outside" aria-hidden="true" />;
                      }
                      const desc = formatCellTooltip(cell);
                      return (
                        <button
                          key={cell.date}
                          type="button"
                          className={`ft-heatmap-cell ft-heatmap-lvl-${cell.level}${
                            cell.isToday ? ' ft-heatmap-cell--today' : ''
                          }`}
                          title={desc}
                          aria-label={desc}
                          onMouseEnter={() => setHoveredCell(cell)}
                          onMouseLeave={() => setHoveredCell(null)}
                          onFocus={() => setHoveredCell(cell)}
                          onBlur={() => setHoveredCell(null)}
                          onClick={() =>
                            setHoveredCell((prev) => (prev?.date === cell.date ? null : cell))
                          }
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Hover Readout + Intensity Legend */}
          <div className="ft-heatmap-footer">
            <span className="ft-heatmap-hover-readout">
              {hoveredCell
                ? formatCellTooltip(hoveredCell)
                : 'Hover any square to inspect daily sessions'}
            </span>
            <div className="ft-heatmap-legend" aria-hidden="true">
              <span>Less</span>
              <span className="ft-heatmap-cell ft-heatmap-lvl-0" />
              <span className="ft-heatmap-cell ft-heatmap-lvl-1" />
              <span className="ft-heatmap-cell ft-heatmap-lvl-2" />
              <span className="ft-heatmap-cell ft-heatmap-lvl-3" />
              <span className="ft-heatmap-cell ft-heatmap-lvl-4" />
              <span>More</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
