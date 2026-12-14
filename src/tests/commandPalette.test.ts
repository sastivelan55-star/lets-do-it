import { describe, it, expect } from 'vitest';
import { matchingSlashHints, parseSlashCommand } from '../utils/commandPalette';

describe('Command Palette Slash Parser', () => {
  it('parses /task, /routine, /note, /grocery, /theme, and /ai commands', () => {
    expect(parseSlashCommand('/task Ship build')).toEqual({
      type: 'task',
      arg: 'Ship build',
      raw: '/task Ship build',
    });
    expect(parseSlashCommand('/routine Morning stretch')).toEqual({
      type: 'routine',
      arg: 'Morning stretch',
      raw: '/routine Morning stretch',
    });
    expect(parseSlashCommand('/note Architecture plan')).toEqual({
      type: 'note',
      arg: 'Architecture plan',
      raw: '/note Architecture plan',
    });
    expect(parseSlashCommand('/grocery Oat milk')).toEqual({
      type: 'grocery',
      arg: 'Oat milk',
      raw: '/grocery Oat milk',
    });
    expect(parseSlashCommand('/theme')).toEqual({
      type: 'theme',
      arg: '',
      raw: '/theme',
    });
    expect(parseSlashCommand('/ai Plan my day')).toEqual({
      type: 'ai',
      arg: 'Plan my day',
      raw: '/ai Plan my day',
    });
  });

  it('rejects argument-requiring commands without args and lists matching hints', () => {
    expect(parseSlashCommand('/task')).toBeNull();
    expect(parseSlashCommand('/unknown foo')).toBeNull();
    expect(matchingSlashHints('/').length).toBe(6);
    expect(matchingSlashHints('/ta').map((c) => c.command)).toEqual(['/task']);
  });
});
