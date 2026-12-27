import type { NavSection } from '../App';

export const SECTION_TITLES: Record<NavSection, string> = {
  home: 'Home',
  tasks: 'Tasks',
  focus: 'Focus Timer',
  pulse: 'News',
  explore: 'News',
  notes: 'Notes',
  knowledge: 'Knowledge',
  vault: 'Vault',
  uploads: 'Vault',
  groceries: 'Grocery List',
  projects: 'Projects',
  events: 'Events',
  roadmap: 'Roadmap',
  settings: 'Settings',
  journey: 'My Journey',
  personal: 'Personal Life',
};

/**
 * Formats browser tab title for the active route/section, appending pending task count on Home/Tasks.
 */
export function getDocumentTitle(
  section: NavSection,
  pendingTasksCount = 0
): string {
  const label = SECTION_TITLES[section] || 'Orbit';
  if ((section === 'home' || section === 'tasks') && pendingTasksCount > 0) {
    return `${label} (${pendingTasksCount}) — Life OS`;
  }
  return `${label} — Life OS`;
}
