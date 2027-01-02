import { addMonths, differenceInCalendarDays, differenceInCalendarMonths, isSameDay, isValid, parseISO } from 'date-fns';
import type { Task, RepeatSchedule } from '../types';

export type { RepeatSchedule } from '../types';

export function validSchedule(value: unknown): value is RepeatSchedule {
  if (!value || typeof value !== 'object') return false;
  const s = value as RepeatSchedule;
  const validDate = (d: string) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && isValid(parseISO(d));
  const positive = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 9999;
  return validDate(s.start) && positive(s.interval) && ['day','week','month','year','weekday'].includes(s.unit)
    && (s.until === undefined || (validDate(s.until) && s.until >= s.start && s.count === undefined))
    && (s.count === undefined || positive(s.count));
}

// Use local calendar units so a daylight-saving change cannot shift a repeat.
export function repeatsOn(rule: RepeatSchedule, date: string): boolean {
  if (!validSchedule(rule) || date < rule.start || (rule.until && date > rule.until)) return false;
  const start = parseISO(rule.start);
  const target = parseISO(date);
  let elapsed = differenceInCalendarDays(target, start);
  if (rule.unit === 'weekday') {
    if ([0, 6].includes(target.getDay())) return false;
    const weeks = Math.floor(elapsed / 7);
    let weekdays = weeks * 5;
    for (let i = 0; i < elapsed % 7; i++) {
      if (![0, 6].includes((start.getDay() + i) % 7)) weekdays++;
    }
    elapsed = weekdays;
  } else if (rule.unit === 'week') {
    elapsed /= 7;
  } else if (rule.unit === 'month' || rule.unit === 'year') {
    const months = differenceInCalendarMonths(target, start);
    if (!isSameDay(addMonths(start, months), target)) return false;
    elapsed = rule.unit === 'year' ? months / 12 : months;
  }
  const index = elapsed / rule.interval;
  return Number.isInteger(index) && (rule.count === undefined || index < rule.count);
}

export function scheduleFor(task: Task, date: string): RepeatSchedule {
  return task.repeatSchedule ?? {
    start: date, interval: 1,
    unit: task.recurring === 'weekly' ? 'week' : task.recurring === 'weekdays' ? 'weekday' : 'day',
  };
}

export function repeatLabel({ interval, unit }: RepeatSchedule) {
  return interval === 1
    ? { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly', weekday: 'Weekdays' }[unit]
    : `Every ${interval} ${unit}s`;
}
