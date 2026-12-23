import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { nextTopOrderIndex, reorderActiveTasks, splitTasksIntoSections } from '../utils/taskSections';

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: 'task', title: 'Mission', lifeArea: 'technical', dueDate: '2026-12-22', priority: 'medium',
  status: 'not-started', createdAt: '2026-12-22T08:00:00.000Z', updatedAt: '2026-12-22T08:00:00.000Z', ...overrides,
});

describe('live core task behavior audit', () => {
  it('places a newly created mission before persisted active positions', () => {
    const existing = makeTask({ id: 'existing', order: 0, orderIndex: 0 });
    const incoming = makeTask({ id: 'new', createdAt: '2026-12-22T10:00:00.000Z' });
    const order = nextTopOrderIndex([existing], incoming);
    expect(order).toBe(-1);
    expect(splitTasksIntoSections([{ ...incoming, order }, existing]).active.map((t) => t.id)).toEqual(['new', 'existing']);
  });

  it('settles completion separately without deleting or corrupting active order', () => {
    const first = makeTask({ id: 'first', order: 0 });
    const second = makeTask({ id: 'second', order: 1 });
    const done = { ...first, status: 'completed' as const, completedAt: '2026-12-22T12:00:00Z' };
    const sections = splitTasksIntoSections([done, second]);
    expect(sections.active.map((t) => t.id)).toEqual(['second']);
    expect(sections.completed.map((t) => t.id)).toEqual(['first']);
    expect(splitTasksIntoSections([{ ...done, status: 'not-started' as const, completedAt: undefined }, second]).active).toHaveLength(2);
  });

  it('persists a deterministic contiguous order suitable for IndexedDB reload', () => {
    const a = makeTask({ id: 'a', order: 0 });
    const b = makeTask({ id: 'b', order: 1 });
    const reordered = reorderActiveTasks([a, b], 'b', 'a');
    expect(reordered.map((t) => [t.id, t.order])).toEqual([['b', 0], ['a', 1]]);
    expect(splitTasksIntoSections(reordered).active.map((t) => t.id)).toEqual(['b', 'a']);
  });
});
