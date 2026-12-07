import React from 'react';
import { Clock } from 'lucide-react';

interface TimetableScheduledBadgeProps {
  time?: string;
  showTime?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const TIMETABLE_SCHEDULED_TOOLTIP = "Scheduled for today's timetable";

export default function TimetableScheduledBadge({
  time,
  showTime = false,
  className = '',
  style = {},
}: TimetableScheduledBadgeProps) {
  return (
    <span
      className={`timetable-scheduled-symbol tabular-nums ${className}`}
      title={TIMETABLE_SCHEDULED_TOOLTIP}
      aria-label={TIMETABLE_SCHEDULED_TOOLTIP}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 7px',
        borderRadius: 'var(--radius-sm)',
        background: 'var(--accent-soft)',
        border: '1px solid var(--accent-border)',
        color: 'var(--accent)',
        fontSize: 'var(--text-2xs)',
        fontWeight: 600,
        verticalAlign: 'middle',
        cursor: 'help',
        userSelect: 'none',
        lineHeight: 1.35,
        ...style,
      }}
    >
      <Clock size={11} />
      {showTime && time && (
        <span
          style={{
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--text-2xs)',
          }}
        >
          {time}
        </span>
      )}
    </span>
  );
}
