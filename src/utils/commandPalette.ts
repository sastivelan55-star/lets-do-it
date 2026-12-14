export type SlashCommandType = 'task' | 'routine' | 'note' | 'grocery' | 'theme' | 'ai';

export interface SlashCommandDef {
  command: `/${SlashCommandType}`;
  type: SlashCommandType;
  usage: string;
  description: string;
  requiresArg: boolean;
}

export const SLASH_COMMANDS: readonly SlashCommandDef[] = [
  { command: '/task', type: 'task', usage: '/task <title>', description: 'Create a Main Task for today', requiresArg: true },
  { command: '/routine', type: 'routine', usage: '/routine <title>', description: 'Add a Daily Routine', requiresArg: true },
  { command: '/note', type: 'note', usage: '/note <title>', description: 'Create a new Note', requiresArg: true },
  { command: '/grocery', type: 'grocery', usage: '/grocery <item>', description: 'Add an item to your active Grocery List', requiresArg: true },
  { command: '/theme', type: 'theme', usage: '/theme', description: 'Toggle Light / Dark mode instantly', requiresArg: false },
  { command: '/ai', type: 'ai', usage: '/ai <prompt>', description: 'Open Nova AI and run a prompt immediately', requiresArg: true },
];

export interface ParsedSlashCommand {
  type: SlashCommandType;
  arg: string;
  raw: string;
}

export function parseSlashCommand(input: string): ParsedSlashCommand | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return null;
  const spaceIdx = trimmed.indexOf(' ');
  const cmdWord = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  const arg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

  const matched = SLASH_COMMANDS.find((c) => c.command === cmdWord);
  if (!matched) return null;
  if (matched.requiresArg && !arg) return null;

  return {
    type: matched.type,
    arg,
    raw: trimmed,
  };
}

export function matchingSlashHints(input: string): SlashCommandDef[] {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed.startsWith('/')) return [];
  const head = trimmed.split(/\s+/)[0];
  return SLASH_COMMANDS.filter((c) => c.command.startsWith(head));
}
