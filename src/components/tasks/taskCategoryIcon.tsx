import React from 'react';
import {
  Code2,
  Download,
  Wrench,
  Calendar,
  MessageSquare,
  Briefcase,
  Palette,
  Heart,
  Repeat,
  Tag,
} from 'lucide-react';
import type { Task } from '../../types';

/**
 * Maps a task's life area (and light title context) to a compact category icon
 * for the streamlined mobile task card layout.
 */
export function getCompactCategoryIcon(
  lifeArea?: string,
  task?: Pick<Task, 'title' | 'isRoutine' | 'recurring' | 'startTime'>,
  size = 18
): React.ReactNode {
  const area = (lifeArea || '').toLowerCase();
  const titleLower = (task?.title || '').toLowerCase();

  if (titleLower.includes('download') || titleLower.includes('install')) {
    return <Download size={size} strokeWidth={1.9} />;
  }
  if (titleLower.includes('meeting') || titleLower.includes('call') || titleLower.includes('sync')) {
    return <Calendar size={size} strokeWidth={1.9} />;
  }

  switch (area) {
    case 'technical':
      if (
        titleLower.includes('check') ||
        titleLower.includes('fix') ||
        titleLower.includes('setup') ||
        titleLower.includes('repo') ||
        titleLower.includes('config')
      ) {
        return <Wrench size={size} strokeWidth={1.9} />;
      }
      return <Code2 size={size} strokeWidth={1.9} />;
    case 'communication':
      return <MessageSquare size={size} strokeWidth={1.9} />;
    case 'career':
      return <Briefcase size={size} strokeWidth={1.9} />;
    case 'creativity':
      return <Palette size={size} strokeWidth={1.9} />;
    case 'health':
      return <Heart size={size} strokeWidth={1.9} />;
    default:
      if (task?.isRoutine || (task?.recurring && task.recurring !== 'none')) {
        return <Repeat size={size} strokeWidth={1.9} />;
      }
      if (task?.startTime) {
        return <Calendar size={size} strokeWidth={1.9} />;
      }
      return <Tag size={size} strokeWidth={1.9} />;
  }
}
