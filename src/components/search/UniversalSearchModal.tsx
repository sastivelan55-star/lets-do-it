import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  ListTree,
  FileText,
  FolderOpen,
  Map,
  Clock,
  Compass,
  CornerDownLeft,
  X,
  Layers,
  Sparkles,
  Globe,
  FileBox,
  ShoppingCart,
  Timer,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type { NavSection } from '../../App';
import { matchingSlashHints, parseSlashCommand } from '../../utils/commandPalette';
import { today } from '../../utils/dates';
import { loadGroceryData, saveGroceryData, syncGroceryDataToCloud } from '../../services/groceryService';
import { nanoid } from '../../utils/nanoid';
import { resolveEffectiveNotePrivacy } from '../../utils/noteOrganization';
import { matchesNoteSearch } from '../../utils/notePreview';

export interface SearchResultItem {
  id: string;
  type: 'navigation' | 'task' | 'note' | 'project' | 'roadmap' | 'schedule';
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  color: string;
  destination: NavSection;
  badge: string;
  action: () => void;
}

interface UniversalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
}

export default function UniversalSearchModal({
  isOpen,
  onClose,
  onNavigate,
}: UniversalSearchModalProps) {
  const { tasks, notes, projects, milestones, schedules, settings, updateSettings, addTask, addNote } = useApp();
  const { user } = useAuth();
  const [, setCommandToast] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Close on Escape when open (Ctrl+K / Cmd+K is handled globally in App.tsx)
  useEscapeKey(isOpen, onClose);

  // Focus input when opened
  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    const rafId = requestAnimationFrame(() => inputRef.current?.focus());
    const timerId = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [isOpen]);

  // Top static navigation destinations
  const NAV_DESTINATIONS: SearchResultItem[] = useMemo(() => [
    {
      id: 'nav-home',
      type: 'navigation',
      title: 'Home Dashboard',
      subtitle: 'Today command center, real-time clock, daily priorities & focus',
      icon: <Compass size={15} color="#818cf8" />,
      color: '#818cf8',
      destination: 'home',
      badge: 'Destination',
      action: () => { onNavigate('home'); onClose(); },
    },
    {
      id: 'nav-tasks',
      type: 'navigation',
      title: 'Tasks Hub & Multi-List Board',
      subtitle: 'Task lists, nested subtasks, daily routines, and recycle bin',
      icon: <ListTree size={15} color="#38bdf8" />,
      color: '#38bdf8',
      destination: 'tasks',
      badge: 'Destination',
      action: () => { onNavigate('tasks'); onClose(); },
    },
    {
      id: 'nav-focus',
      type: 'navigation',
      title: 'Focus Timer & Streak Calendar',
      subtitle: 'Deep work Pomodoro countdown, yearly focus heatmap, and daily progress',
      icon: <Timer size={15} color="#22d3ee" />,
      color: '#22d3ee',
      destination: 'focus',
      badge: 'Destination',
      action: () => { onNavigate('focus'); onClose(); },
    },
    {
      id: 'nav-pulse',
      type: 'navigation',
      title: 'News — Live Open Channels',
      subtitle: 'Real-time breaking stories, trending topics, technology, business & sports',
      icon: <Globe size={15} color="#38bdf8" />,
      color: '#38bdf8',
      destination: 'pulse',
      badge: 'Destination',
      action: () => { onNavigate('pulse'); onClose(); },
    },
    {
      id: 'nav-journey',
      type: 'navigation',
      title: 'My Journey',
      subtitle: '8-month learning roadmap, technical drills, projects & career readiness',
      icon: <Map size={15} color="#6366f1" />,
      color: '#6366f1',
      destination: 'journey',
      badge: 'Destination',
      action: () => { onNavigate('journey'); onClose(); },
    },
    {
      id: 'nav-personal',
      type: 'navigation',
      title: 'Personal Life',
      subtitle: 'Communication fluency, attendance, health routines & reflection',
      icon: <Sparkles size={15} color="#10b981" />,
      color: '#10b981',
      destination: 'personal',
      badge: 'Destination',
      action: () => { onNavigate('personal'); onClose(); },
    },
    {
      id: 'nav-knowledge',
      type: 'navigation',
      title: 'Notes & Knowledge',
      subtitle: 'Technical notes, DSA patterns, personal insights, and media vault',
      icon: <FileText size={15} color="#c084fc" />,
      color: '#c084fc',
      destination: 'knowledge',
      badge: 'Destination',
      action: () => { onNavigate('knowledge'); onClose(); },
    },
    {
      id: 'nav-vault',
      type: 'navigation',
      title: 'Digital Vault (Resource Library)',
      subtitle: 'Bookmarks, YouTube videos, files, documents, code snippets & inspirations',
      icon: <FileBox size={15} color="#c084fc" />,
      color: '#c084fc',
      destination: 'vault',
      badge: 'Destination',
      action: () => { onNavigate('vault'); onClose(); },
    },
    {
      id: 'nav-groceries',
      type: 'navigation',
      title: 'Grocery List & Shopping',
      subtitle: 'Shopping checklists, items by category, quantities, units & estimated budget',
      icon: <ShoppingCart size={15} color="#10b981" />,
      color: '#10b981',
      destination: 'groceries',
      badge: 'Destination',
      action: () => { onNavigate('groceries'); onClose(); },
    },
    {
      id: 'nav-explore',
      type: 'navigation',
      title: 'Explore & News',
      subtitle: 'Curated tech and engineering RSS news feeds & external insights',
      icon: <Compass size={15} color="#14b8a6" />,
      color: '#14b8a6',
      destination: 'explore',
      badge: 'Destination',
      action: () => { onNavigate('explore'); onClose(); },
    },
    {
      id: 'nav-settings',
      type: 'navigation',
      title: 'Settings & Preferences',
      subtitle: 'Life areas, appearance themes, AI execution & account data',
      icon: <Layers size={15} color="#94a3b8" />,
      color: '#94a3b8',
      destination: 'settings',
      badge: 'Destination',
      action: () => { onNavigate('settings'); onClose(); },
    },
  ], [onNavigate, onClose]);

  // Search Results across all live entities & slash commands
  const results: SearchResultItem[] = useMemo(() => {
    const rawTrimmed = query.trim();
    if (rawTrimmed.startsWith('/')) {
      const parsed = parseSlashCommand(rawTrimmed);
      const hints = matchingSlashHints(rawTrimmed);
      const cmdItems: SearchResultItem[] = [];

      if (parsed) {
        const executeParsed = async () => {
          if (parsed.type === 'task') {
            await addTask({
              title: parsed.arg,
              lifeArea: 'growth',
              priority: 'medium',
              status: 'not-started',
              dueDate: today(),
            });
            setCommandToast(`Task created: ${parsed.arg}`);
          } else if (parsed.type === 'routine') {
            await addTask({
              title: parsed.arg,
              lifeArea: 'health',
              priority: 'medium',
              status: 'not-started',
              dueDate: today(),
              isRoutine: true,
              recurring: 'daily',
            });
            setCommandToast(`Routine added: ${parsed.arg}`);
          } else if (parsed.type === 'note') {
            await addNote({
              title: parsed.arg,
              content: '',
              category: 'Quick Note',
              isPinned: false,
            });
            setCommandToast(`Note created: ${parsed.arg}`);
          } else if (parsed.type === 'grocery') {
            const state = loadGroceryData(user?.id);
            const activeListId = state.lists[0]?.id || 'default';
            const nowIso = new Date().toISOString();
            const newItem = {
              id: nanoid(),
              listId: activeListId,
              name: parsed.arg,
              quantity: 1,
              unit: 'pcs' as const,
              category: 'other' as const,
              isPurchased: false,
              priority: 'medium' as const,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            const nextState = { ...state, items: [newItem, ...state.items] };
            saveGroceryData(user?.id, nextState);
            if (user?.id) {
              void syncGroceryDataToCloud(user.id, nextState);
            }
            setCommandToast(`Grocery item added: ${parsed.arg}`);
          } else if (parsed.type === 'theme') {
            const isLight = settings.theme === 'light' || settings.appearance?.theme === 'light';
            const nextTheme = isLight ? 'dark' : 'light';
            const currentPreset = settings.appearance?.themePreset;
            const nextDarkPreset = currentPreset && currentPreset !== 'clean-light' ? currentPreset : 'purple-fantasy';
            await updateSettings({
              theme: nextTheme,
              appearance: {
                ...settings.appearance,
                theme: nextTheme,
                themePreset: nextTheme === 'light' ? 'clean-light' : nextDarkPreset,
              },
            });
          } else if (parsed.type === 'ai') {
            window.dispatchEvent(
              new CustomEvent('lifeos:open-ai-prompt', { detail: { prompt: parsed.arg } })
            );
          }
          onClose();
        };

        cmdItems.push({
          id: `cmd-exec-${parsed.type}`,
          type: 'navigation',
          title: `Run /${parsed.type}${parsed.arg ? `: ${parsed.arg}` : ''}`,
          subtitle: 'Press Enter to execute immediately',
          icon: <Sparkles size={15} color="#a855f7" />,
          color: '#a855f7',
          destination: 'home',
          badge: 'Execute',
          action: () => {
            void executeParsed();
          },
        });
      }

      for (const h of hints) {
        cmdItems.push({
          id: `cmd-hint-${h.type}`,
          type: 'navigation',
          title: h.usage,
          subtitle: h.description,
          icon: <Sparkles size={15} color="#38bdf8" />,
          color: '#38bdf8',
          destination: 'home',
          badge: 'Slash Cmd',
          action: () => {
            setQuery(h.requiresArg ? `${h.command} ` : h.command);
            inputRef.current?.focus();
          },
        });
      }
      return cmdItems;
    }

    const q = rawTrimmed.toLowerCase();
    if (!q) {
      return NAV_DESTINATIONS;
    }

    const matchedNav = NAV_DESTINATIONS.filter(
      (n) => n.title.toLowerCase().includes(q) || n.subtitle.toLowerCase().includes(q)
    );

    const matchedTasks: SearchResultItem[] = tasks
      .filter((t) => t.title.toLowerCase().includes(q) || (t.notes && t.notes.toLowerCase().includes(q)))
      .slice(0, 8)
      .map((t) => ({
        id: `task-${t.id}`,
        type: 'task',
        title: t.title,
        subtitle: `${t.priority.toUpperCase()} priority · Area: ${t.lifeArea} · ${t.status}`,
        icon: <ListTree size={15} color="#38bdf8" />,
        color: '#38bdf8',
        destination: 'tasks',
        badge: t.parentId ? 'Subtask' : 'Task',
        action: () => { onNavigate('tasks'); onClose(); },
      }));

    const noteFolders = settings.notesOrganization?.folders || [];
    const matchedNotes: SearchResultItem[] = notes
      .filter((n) => {
        if (n.isDeleted) return false;
        const privacy = resolveEffectiveNotePrivacy(n, noteFolders);
        return matchesNoteSearch(n, q, {
          isProtectedFolder: privacy.inheritedFromPrivateFolder,
          showTitleOnLockedNotes: settings.notesOrganization?.showTitleOnLockedNotes,
        });
      })
      .slice(0, 6)
      .map((n) => {
        const privacy = resolveEffectiveNotePrivacy(n, noteFolders);
        const hideTitle = privacy.isLocked && !settings.notesOrganization?.showTitleOnLockedNotes;
        return {
          id: `note-${n.id}`,
          type: 'note',
          title: hideTitle ? 'Locked note' : (n.title || 'Untitled note'),
          subtitle: privacy.isProtected
            ? `Category: ${n.category || 'General'} · Protected note`
            : privacy.isHiddenPreview
              ? `Category: ${n.category || 'General'} · Preview hidden`
              : `Category: ${n.category || 'General'} · ${n.content.slice(0, 60)}…`,
          icon: <FileText size={15} color="#c084fc" />,
          color: '#c084fc',
          destination: 'knowledge',
          badge: 'Note',
          action: () => { onNavigate('knowledge'); onClose(); },
        };
      });

    const matchedProjects: SearchResultItem[] = projects
      .filter((p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.technologies.some((t) => t.toLowerCase().includes(q)))
      .slice(0, 5)
      .map((p) => ({
        id: `proj-${p.id}`,
        type: 'project',
        title: p.name,
        subtitle: `Status: ${p.status} · Stack: ${p.technologies.join(', ') || 'General'}`,
        icon: <FolderOpen size={15} color="#f97316" />,
        color: '#f97316',
        destination: 'journey',
        badge: 'Project',
        action: () => { onNavigate('journey'); onClose(); },
      }));

    const matchedMilestones: SearchResultItem[] = milestones
      .filter((m) => m.title.toLowerCase().includes(q) || m.description.toLowerCase().includes(q))
      .slice(0, 4)
      .map((m) => ({
        id: `ms-${m.id}`,
        type: 'roadmap',
        title: `Month ${m.month}: ${m.title}`,
        subtitle: `${m.status.toUpperCase()} · ${m.subtasks.length} Subtasks scheduled`,
        icon: <Map size={15} color="#60a5fa" />,
        color: '#60a5fa',
        destination: 'journey',
        badge: 'Roadmap',
        action: () => { onNavigate('journey'); onClose(); },
      }));

    const matchedSchedules: SearchResultItem[] = schedules
      .filter((s) => s.title.toLowerCase().includes(q) || (s.description && s.description.toLowerCase().includes(q)))
      .slice(0, 4)
      .map((s) => ({
        id: `sched-${s.id}`,
        type: 'schedule',
        title: s.title,
        subtitle: `${s.date} · ${s.startTime}–${s.endTime}`,
        icon: <Clock size={15} color="#10b981" />,
        color: '#10b981',
        destination: 'home',
        badge: 'Schedule',
        action: () => { onNavigate('home'); onClose(); },
      }));

    return [
      ...matchedNav,
      ...matchedTasks,
      ...matchedProjects,
      ...matchedNotes,
      ...matchedMilestones,
      ...matchedSchedules,
    ];
  }, [query, NAV_DESTINATIONS, tasks, notes, projects, milestones, schedules, onNavigate, onClose, addTask, addNote, user?.id, settings.appearance, updateSettings]);

  // Reset selected index when query changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((idx) => (idx + 1) % Math.max(1, results.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((idx) => (idx - 1 + results.length) % Math.max(1, results.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selectedIndex]) {
        results[selectedIndex].action();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Universal Search"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 'var(--z-modal)',
        background: 'var(--bg-backdrop)',
        backdropFilter: 'blur(var(--glass-blur-sm))',
        WebkitBackdropFilter: 'blur(var(--glass-blur-sm))',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '10vh 1rem 1rem',
        animation: 'fadeIn var(--duration-fast) ease',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '620px',
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-strong)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '75vh',
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: 'var(--space-3_5) var(--space-4)',
            borderBottom: '1px solid var(--border)',
            gap: 'var(--space-3)',
            background: 'var(--bg-surface)',
          }}
        >
          <Search size={17} color="var(--accent)" style={{ flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            autoFocus
            aria-label="Global search"
            placeholder="Search tasks, notes, projects, roadmap & destinations… (Ctrl+K)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontSize: 'var(--text-md)',
              fontWeight: 500,
              fontFamily: 'var(--font-sans)',
            }}
          />
          {query && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setQuery('')}
              aria-label="Clear search query"
              style={{ width: '28px', height: '28px', minHeight: '28px' }}
            >
              <X size={14} />
            </button>
          )}
          <kbd className="kbd">ESC</kbd>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          role="listbox"
          aria-label="Search results"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 'var(--space-2)',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          {results.length === 0 ? (
            <div style={{ padding: 'var(--space-10) var(--space-4)', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Search size={28} style={{ margin: '0 auto var(--space-2)', opacity: 0.45 }} />
              <p style={{ fontWeight: 600, fontSize: 'var(--text-base)', color: 'var(--text-secondary)', margin: '0 0 4px' }}>
                No matching results found
              </p>
              <p style={{ fontSize: 'var(--text-xs)', margin: 0 }}>
                Try searching for a task name, project tag, technical note, or life area.
              </p>
            </div>
          ) : (
            results.map((item, index) => {
              const isSelected = index === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={item.action}
                  onMouseEnter={() => setSelectedIndex(index)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: 'var(--space-2_5) var(--space-3)',
                    borderRadius: 'var(--radius-md)',
                    background: isSelected ? 'var(--accent-soft)' : 'transparent',
                    border: isSelected ? '1px solid var(--accent-border)' : '1px solid transparent',
                    cursor: 'pointer',
                    transition: 'background-color var(--duration-fast) var(--ease-standard)',
                    gap: 'var(--space-3)',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', minWidth: 0, flex: 1 }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: '30px',
                        height: '30px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-surface-2)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {item.icon}
                    </span>

                    <span style={{ display: 'block', minWidth: 0, flex: 1 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            fontWeight: 600,
                            fontSize: 'var(--text-base)',
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.title}
                        </span>
                        <span
                          className="badge"
                          style={{
                            fontSize: 'var(--text-2xs)',
                            padding: '1px 6px',
                            background: 'var(--bg-surface-2)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-secondary)',
                            flexShrink: 0,
                          }}
                        >
                          {item.badge}
                        </span>
                      </span>
                      <span
                        style={{
                          display: 'block',
                          fontSize: 'var(--text-xs)',
                          color: 'var(--text-muted)',
                          margin: '2px 0 0',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.subtitle}
                      </span>
                    </span>
                  </span>

                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    {isSelected && (
                      <span
                        style={{
                          fontSize: 'var(--text-xs)',
                          color: 'var(--accent)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px',
                          fontWeight: 600,
                        }}
                      >
                        Open <CornerDownLeft size={11} />
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div
          style={{
            padding: 'var(--space-2_5) var(--space-4)',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 'var(--text-xs)',
            color: 'var(--text-muted)',
            flexWrap: 'wrap',
            gap: 'var(--space-2)',
          }}
        >
          <div style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> navigate</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><kbd className="kbd">↵</kbd> select</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><kbd className="kbd">esc</kbd> dismiss</span>
          </div>
          <span>Orbit Search</span>
        </div>
      </div>
    </div>
  );
}
