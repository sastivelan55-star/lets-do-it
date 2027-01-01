import React from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  Camera,
  Code,
  Compass,
  Cpu,
  Dumbbell,
  Film,
  Flame,
  Folder,
  Globe,
  GraduationCap,
  Heart,
  Home,
  Lightbulb,
  MapPin,
  Music,
  Palette,
  Plane,
  Receipt,
  Rocket,
  ShoppingBag,
  Sparkles,
  Star,
  Target,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';

export interface CustomIconOption {
  id: string;
  label: string;
  category:
    | 'Personal'
    | 'Work'
    | 'Study'
    | 'Family'
    | 'Travel'
    | 'Shopping'
    | 'Creative'
    | 'Technology'
    | 'Health'
    | 'Finance'
    | 'Entertainment';
  component: React.ComponentType<{ size?: number; color?: string; 'aria-hidden'?: boolean }>;
}

export const CUSTOM_OUTLINE_ICONS: readonly CustomIconOption[] = [
  { id: 'home', label: 'Home', category: 'Personal', component: Home },
  { id: 'heart', label: 'Heart', category: 'Personal', component: Heart },
  { id: 'sparkles', label: 'Ideas', category: 'Personal', component: Sparkles },
  { id: 'star', label: 'Highlight', category: 'Personal', component: Star },
  { id: 'briefcase', label: 'Work', category: 'Work', component: Briefcase },
  { id: 'target', label: 'Goals', category: 'Work', component: Target },
  { id: 'calendar', label: 'Schedule', category: 'Work', component: Calendar },
  { id: 'folder', label: 'Project', category: 'Work', component: Folder },
  { id: 'book', label: 'Study', category: 'Study', component: BookOpen },
  { id: 'grad', label: 'College', category: 'Study', component: GraduationCap },
  { id: 'award', label: 'Exam', category: 'Study', component: Award },
  { id: 'users', label: 'Family', category: 'Family', component: Users },
  { id: 'plane', label: 'Travel', category: 'Travel', component: Plane },
  { id: 'map-pin', label: 'Location', category: 'Travel', component: MapPin },
  { id: 'compass', label: 'Trip', category: 'Travel', component: Compass },
  { id: 'shopping', label: 'Shopping', category: 'Shopping', component: ShoppingBag },
  { id: 'utensils', label: 'Cooking', category: 'Shopping', component: Utensils },
  { id: 'palette', label: 'Design', category: 'Creative', component: Palette },
  { id: 'lightbulb', label: 'Concept', category: 'Creative', component: Lightbulb },
  { id: 'camera', label: 'Photos', category: 'Creative', component: Camera },
  { id: 'code', label: 'Code', category: 'Technology', component: Code },
  { id: 'cpu', label: 'Systems', category: 'Technology', component: Cpu },
  { id: 'rocket', label: 'Launch', category: 'Technology', component: Rocket },
  { id: 'globe', label: 'Web', category: 'Technology', component: Globe },
  { id: 'activity', label: 'Health', category: 'Health', component: Activity },
  { id: 'dumbbell', label: 'Fitness', category: 'Health', component: Dumbbell },
  { id: 'flame', label: 'Habits', category: 'Health', component: Flame },
  { id: 'wallet', label: 'Budget', category: 'Finance', component: Wallet },
  { id: 'receipt', label: 'Bills', category: 'Finance', component: Receipt },
  { id: 'music', label: 'Music', category: 'Entertainment', component: Music },
  { id: 'film', label: 'Movies', category: 'Entertainment', component: Film },
];

export const CURATED_NOTE_EMOJIS: readonly { emoji: string; label: string; category: CustomIconOption['category'] }[] = [
  { emoji: '📝', label: 'Note', category: 'Personal' },
  { emoji: '🌟', label: 'Highlight', category: 'Personal' },
  { emoji: '💼', label: 'Work', category: 'Work' },
  { emoji: '📚', label: 'Study', category: 'Study' },
  { emoji: '🎓', label: 'College', category: 'Study' },
  { emoji: '👨‍👩‍👧‍👦', label: 'Family', category: 'Family' },
  { emoji: '✈️', label: 'Travel', category: 'Travel' },
  { emoji: '🛒', label: 'Shopping', category: 'Shopping' },
  { emoji: '🍲', label: 'Recipe', category: 'Shopping' },
  { emoji: '🎨', label: 'Creative', category: 'Creative' },
  { emoji: '💻', label: 'Tech', category: 'Technology' },
  { emoji: '🌿', label: 'Health', category: 'Health' },
  { emoji: '💳', label: 'Finance', category: 'Finance' },
  { emoji: '🎬', label: 'Entertainment', category: 'Entertainment' },
  { emoji: '🎧', label: 'Audio', category: 'Entertainment' },
];

const RECENT_ICONS_KEY = 'lifeos.notes.recent_icons.v1';

export function getRecentCustomIcons(): { type: 'lucide' | 'emoji'; value: string }[] {
  if (typeof window === 'undefined' || !('localStorage' in window)) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_ICONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function recordRecentCustomIcon(type: 'lucide' | 'emoji', value: string): void {
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    const prev = getRecentCustomIcons().filter((x) => !(x.type === type && x.value === value));
    window.localStorage.setItem(RECENT_ICONS_KEY, JSON.stringify([{ type, value }, ...prev].slice(0, 8)));
  } catch {
    // ignore storage errors
  }
}

export function renderCustomNoteIconNode(
  iconName?: string,
  iconType?: 'lucide' | 'emoji',
  color?: string
): React.ReactNode | null {
  if (!iconName) return null;
  if (iconType === 'emoji') {
    return (
      <span style={{ fontSize: '0.92rem', lineHeight: 1 }} aria-hidden="true">
        {iconName}
      </span>
    );
  }
  const found = CUSTOM_OUTLINE_ICONS.find((i) => i.id === iconName);
  if (!found) return null;
  const IconComp = found.component;
  return <IconComp size={14} color={color} aria-hidden={true} />;
}
