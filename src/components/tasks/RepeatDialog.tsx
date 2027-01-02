import { useEffect, useRef, useState } from 'react';
import type { Task } from '../../types';
import { scheduleFor, type RepeatSchedule } from '../../utils/repeatSchedule';
import './RepeatDialog.css';

interface Props {
  task: Task;
  date: string;
  onClose: () => void;
  onSave: (schedule: RepeatSchedule, time: string) => void;
}

export default function RepeatDialog({ task, date, onClose, onSave }: Props) {
  const initial = scheduleFor(task, date);
  const dialog = useRef<HTMLDialogElement>(null);
  const [interval, setIntervalValue] = useState(String(initial.interval));
  const [unit, setUnit] = useState(initial.unit);
  const [time, setTime] = useState((task.startTime || task.plannedStartTime || '').slice(0, 5));
  const [end, setEnd] = useState(initial.until ? 'On' : initial.count ? 'After' : 'Never');
  const [until, setUntil] = useState(initial.until || date);
  const [count, setCount] = useState(String(initial.count ?? 30));
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog className="repeat-dialog" ref={dialog} aria-labelledby="repeat-heading" onCancel={onClose}>
      <form onSubmit={event => {
        event.preventDefault();
        // Changing the cadence starts a new series at the displayed occurrence.
        const start = unit === initial.unit && Number(interval) === initial.interval ? initial.start : date;
        onSave({ start, unit, interval: Number(interval),
          until: end === 'On' ? until : undefined,
          count: end === 'After' ? Number(count) : undefined,
        }, time);
      }}>
        <h3 id="repeat-heading">Repeats every</h3>
        <div className="repeat-fields">
          <input aria-label="Repeat interval" type="number" min="1" max="9999" required
            value={interval} onChange={event => setIntervalValue(event.target.value)} />
          <select aria-label="Repeat unit" value={unit} onChange={event => setUnit(event.target.value as RepeatSchedule['unit'])}>
            {(['day','week','month','year','weekday'] as const).map(value =>
              <option key={value} value={value}>{value}{Number(interval) > 1 ? 's' : ''}</option>)}
          </select>
        </div>
        <input type="time" aria-label="Repeat time" value={time} onChange={event => setTime(event.target.value)} />
        <fieldset>
          <legend>Ends</legend>
          {['Never', 'On', 'After'].map(choice => (
            <div className="repeat-fields" key={choice}>
              <label><input type="radio" name="ends" checked={choice === end} onChange={() => setEnd(choice)} />{choice}</label>
              {choice === 'On' && <input aria-label="End date" type="date" min={date} required disabled={end !== choice}
                value={until} onChange={event => setUntil(event.target.value)} />}
              {choice === 'After' && <label className="repeat-count">
                <input aria-label="Occurrences" type="number" min="1" max="9999" disabled={end !== choice}
                  required value={count} onChange={event => setCount(event.target.value)} /> occurrences
              </label>}
            </div>
          ))}
        </fieldset>
        <footer>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Done</button>
        </footer>
      </form>
    </dialog>
  );
}
