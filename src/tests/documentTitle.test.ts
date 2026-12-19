import { describe, it, expect } from 'vitest';
import type { NavSection } from '../App';
import { getDocumentTitle } from '../utils/documentTitle';

describe('Dynamic Document Title', () => {
  it('formats standard section titles consistently', () => {
    const expectations: Array<[NavSection, string]> = [
      ['home', 'Home — Life OS'],
      ['tasks', 'Tasks — Life OS'],
      ['focus', 'Focus Timer — Life OS'],
      ['pulse', 'News — Life OS'],
      ['explore', 'News — Life OS'],
      ['notes', 'Notes — Life OS'],
      ['knowledge', 'Knowledge — Life OS'],
      ['vault', 'Vault — Life OS'],
      ['uploads', 'Vault — Life OS'],
      ['groceries', 'Grocery List — Life OS'],
      ['projects', 'Projects — Life OS'],
      ['roadmap', 'Roadmap — Life OS'],
      ['settings', 'Settings — Life OS'],
      ['journey', 'My Journey — Life OS'],
      ['personal', 'Personal Life — Life OS'],
    ];

    for (const [section, expected] of expectations) {
      expect(getDocumentTitle(section, 0)).toBe(expected);
    }
  });

  it('includes active pending task count on Home and Tasks only when greater than zero', () => {
    expect(getDocumentTitle('home', 0)).toBe('Home — Life OS');
    expect(getDocumentTitle('home', 4)).toBe('Home (4) — Life OS');

    expect(getDocumentTitle('tasks', 0)).toBe('Tasks — Life OS');
    expect(getDocumentTitle('tasks', 7)).toBe('Tasks (7) — Life OS');

    // Non-task tabs do not include pending count
    expect(getDocumentTitle('pulse', 7)).toBe('News — Life OS');
    expect(getDocumentTitle('notes', 4)).toBe('Notes — Life OS');
    expect(getDocumentTitle('settings', 12)).toBe('Settings — Life OS');
  });
});
