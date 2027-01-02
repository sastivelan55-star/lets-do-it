// LifeMap Data Types
// Keep this file pure — no React imports, no side effects.

export type RepeatSchedule = {
  start: string;
  interval: number;
  unit: 'day' | 'week' | 'month' | 'year' | 'weekday';
  until?: string;
  count?: number;
};

export type DefaultLifeArea =
  | 'technical'
  | 'communication'
  | 'career'
  | 'creativity'
  | 'health';

export type LifeArea = DefaultLifeArea | string;

export interface CustomLifeArea {
  id: string; // Stable identifier: 'technical', 'communication', etc., or custom slug
  name: string; // Display name: "Technical Mastery"
  description?: string;
  icon: string; // Icon identifier or emoji
  color: string; // Hex color code
  weight: number; // Planning weight percentage (0-100)
  isEnabled: boolean; // Visible in filters and menus
  orderIndex: number;
  isCustom?: boolean;
}

export type TaskStatus = 'not-started' | 'in-progress' | 'completed' | 'rescheduled';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

export interface Task {
  id: string;
  title: string;
  description?: string;
  lifeArea: LifeArea;
  projectId?: string;
  roadmapMonth?: number;    // 1-8 or any assigned roadmap month
  dueDate: string; // ISO date string YYYY-MM-DD
  targetDate?: string; // Target / assigned date YYYY-MM-DD (linked across Tasks and Home tabs)
  scheduledDate?: string; // Compatible alias for targetDate/dueDate
  plannedStartTime?: string; // HH:mm
  startTime?: string; // HH:mm start time for daily timetable
  endTime?: string; // HH:mm end time for daily timetable
  timetablePosition?: number; // order position in daily timetable
  duration?: number; // minutes
  priority: TaskPriority;
  recurring?: 'daily' | 'weekly' | 'weekdays' | 'none';
  isRoutine?: boolean;
  isRoutineActive?: boolean;
  lastCompletedDate?: string; // Local YYYY-MM-DD of latest completion (resets next day)
  lastResetDate?: string;     // Local YYYY-MM-DD of latest daily rollover reset
  status: TaskStatus;
  estimatedMinutes?: number;
  actualMinutes?: number;
  notes?: string;
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
  completedAt?: string; // ISO datetime
  rescheduledFrom?: string; // original dueDate
  rescheduledTo?: string; // new dueDate
  parentRecurringId?: string;
  userId?: string;
  parentId?: string | null; // ID of parent task or subtask (null/undefined for root task)
  orderIndex?: number;      // Sort order among siblings at the same hierarchy level
  order?: number;           // User-controlled active-list position (ascending)
  isDeleted?: boolean;      // Soft delete flag for Recycle Bin
  deletedAt?: string;       // ISO datetime of deletion
  isStarred?: boolean;      // Starred/favorited task flag
  starred?: boolean;        // Alias synced with isStarred for Multi-List Board
  listId?: string;          // Associated Task List ID (default "My Tasks" / "Daily Routine")
  recurrenceStartDate?: string; // Date when recurrence begins YYYY-MM-DD
  repeatSchedule?: RepeatSchedule;
  reminderDate?: string;    // Reminder date YYYY-MM-DD
  reminderTime?: string;    // Reminder time HH:mm
  reminderEnabled?: boolean; // Whether reminder alert is active
  inlineSubtasks?: { id: string; title: string; completed: boolean }[]; // Legacy inline subtask items
  subtasks?: Subtask[];     // Structured subtasks array (normalized to [] when absent)
  subtasksDate?: string;    // Local YYYY-MM-DD when a routine's subtasks were last tracked
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  createdAt?: string; // ISO datetime
}

export interface TaskList {
  id: string;
  title: string;
  isRoutineList?: boolean;
  visible: boolean;
  order: number;
  createdAt: string;
  color?: string;
  icon?: string;
}

export interface CustomTaskList {
  id: string;
  name: string;
  color: string;
  icon?: string;
  orderIndex?: number;
  userId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface HierarchicalTask extends Task {
  children: HierarchicalTask[];
  depth: number;
  subtaskCount: number;
  completedSubtaskCount: number;
  progressPercent: number;
}

export interface DailyRecord {
  date: string; // YYYY-MM-DD
  tasksCompleted: number;
  tasksTotal: number;
  minutesSpent: number;
  reflectionNote?: string;
  mood?: 1 | 2 | 3 | 4 | 5;
  savedAt: string; // ISO datetime
}

export interface LifeAreaWeights {
  technical: number;
  communication: number;
  career: number;
  creativity: number;
  health: number;
}

export interface RoadmapMilestone {
  id: string;
  month: number;
  title: string;
  description: string;
  status: 'not-started' | 'in-progress' | 'completed';
  subtasks: MilestoneSubtask[];
  notes?: string;
  startDate?: string;
  targetDate?: string;
  completedDate?: string;
  learningSessions: LearningSession[];
}

export interface MilestoneSubtask {
  id: string;
  title: string;
  completed: boolean;
  notes?: string;
}

export interface LearningSession {
  id: string;
  date: string;
  topic: string;
  minutes: number;
  notes?: string;
}

export interface CommunicationEntry {
  id: string;
  date: string;
  topic: string;
  practiceMinutes: number;
  confidenceNote?: string; // subjective description, not a number score
  notes?: string;
  type: 'speaking' | 'listening' | 'vocabulary' | 'writing' | 'presentation' | 'reflection';
}

export interface CareerItem {
  id: string;
  type: 'resume' | 'github' | 'linkedin' | 'dsa' | 'cs-fundamentals' | 'mock-interview' | 'internship' | 'other';
  title: string;
  description?: string;
  status: 'todo' | 'in-progress' | 'done';
  dueDate?: string;
  link?: string;
  notes?: string;
  updatedAt: string;
}

export interface InternshipApplication {
  id: string;
  company: string;
  role: string;
  link?: string;
  appliedDate: string;
  status: 'researching' | 'applied' | 'interviewing' | 'offered' | 'rejected' | 'withdrawn';
  nextFollowUp?: string;
  notes?: string;
  updatedAt: string;
}

export type ProjectStatus = 'idea' | 'planned' | 'in-progress' | 'paused' | 'completed';

export interface Project {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  goals: string[];
  tasks: ProjectTask[];
  milestones: ProjectMilestone[];
  notes?: string;
  technologies: string[];
  repoUrl?: string;
  nextAction?: string;
  startDate?: string;
  targetDate?: string;
  priority?: TaskPriority;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTask {
  id: string;
  title: string;
  status: 'todo' | 'in-progress' | 'done';
  dueDate?: string;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  completed: boolean;
  targetDate?: string;
}

export interface ContentItem {
  id: string;
  type:
    | 'tamil-book'
    | 'youtube'
    | 'video-editing'
    | 'instagram'
    | 'linkedin'
    | 'personal-photos'
    | 'writing'
    | 'media'
    | 'tech-writing'
    | 'design'
    | 'identity'
    | 'other';
  title: string;
  idea?: string;
  draft?: string;
  plannedDate?: string;
  publishedDate?: string;
  status: 'idea' | 'draft' | 'scheduled' | 'published';
  link?: string;
  isPrivate: boolean;
  notes?: string;
  createdAt: string;
}

export interface HealthEntry {
  id: string;
  date: string;
  sleepHours?: number;
  energyNote?: string;
  moodNote?: string;
  movement?: string;
  relationships?: string;
  reflection?: string;
  gratitude?: string;
  isPrivate: boolean;
  createdAt: string;
}

export interface WeeklyReview {
  id: string;
  weekStart: string; // Monday ISO date
  weekEnd: string;
  wins: string[];
  challenges: string[];
  continueItems: string[];
  reduceItems: string[];
  postponeItems: string[];
  nextWeekFocus: string[];
  completionRate: number;
  notes?: string;
  createdAt: string;
}

export interface ScheduleEntry {
  id: string;
  userId?: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  description?: string;
  linkedTaskId?: string;
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export type NoteAttachmentSource = 'local' | 'vault' | 'cloud' | 'external';

export interface NoteAttachmentMeta {
  id?: string;
  name: string;
  type?: string;
  size?: number;
  url?: string;
  thumbnailUrl?: string;
  source?: NoteAttachmentSource;
  vaultId?: string;
  filePath?: string;
  localKey?: string;
  durationSec?: number;
  pageCount?: number;
  slideCount?: number;
  sheetCount?: number;
  width?: number;
  height?: number;
}

export interface Note {
  id: string;
  userId?: string;
  title: string;
  content: string;
  category?: string;
  folderId?: string;
  isPinned?: boolean;
  isFavourite?: boolean;
  manualOrder?: number;
  isArchived?: boolean;
  archivedAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  tags?: string[];
  attachments?: NoteAttachmentMeta[];
  isPrivate?: boolean;
  isHiddenPreview?: boolean;
  isLocked?: boolean;
  appearance?: import('./notesOrganization.js').NoteAppearanceMeta;
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export type UploadCategory = 'image' | 'video' | 'audio' | 'document' | 'other';

export interface UserUpload {
  id: string;
  userId: string;
  fileName: string;
  filePath: string; // Storage path in bucket, e.g. user_id/file_id-name.png
  fileSize: number; // in bytes
  mimeType: string;
  category: UploadCategory;
  description?: string;
  signedUrl?: string; // transient signed preview/download URL
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export type ThemePreset =
  | 'purple-fantasy'
  | 'pink-sakura'
  | 'midnight-blue'
  | 'neon-cyberpunk'
  | 'lavender-dream'
  | 'cyan-galaxy'
  | 'custom'
  | 'navy-purple'
  | 'dark-slate'
  | 'midnight-oled'
  | 'cyberpunk'
  | 'clean-light';

export type ThemeSwitchStyle = 'earth' | 'galaxy' | 'constellation';

export interface AppearanceSettings {
  theme: 'dark' | 'light' | 'system';
  themePreset: ThemePreset;
  themeSwitchStyle?: ThemeSwitchStyle;
  accentColor: string; // e.g. '#818cf8'
  secondaryAccent?: string; // e.g. '#ec4899'
  glowIntensity?: number; // 0 to 100
  glassBlur?: number; // 0 to 30px
  cardTransparency?: number; // 0.1 to 1.0
  backgroundImageUrl?: string;
  backgroundOverlayOpacity: number; // 0.1 to 0.95
  wallpaperId?: string; // 'sakura-night' | ... | 'custom'
  wallpaperBlur?: number; // 0 to 30px
  wallpaperPosition?: 'center' | 'top' | 'bottom';
  wallpaperScaling?: 'cover' | 'contain' | 'auto';
}

export interface DashboardWidgetToggles {
  showMissions: boolean;
  showProgressRing: boolean;
  showStreakLevel: boolean;
  showQuickDate: boolean;
  showMilestone: boolean;
  showCompanionShowcase: boolean;
  showWardrobe: boolean;
  showQuote: boolean;
  showCharacterIllustration: boolean;
  enableAnimations: boolean;
  density: 'comfortable' | 'compact';
}

export interface PersonalizationSettings {
  activeCharacterId: string;
  activeOutfitId: string;
  customCharacterImageUrl?: string;
  favouriteCharacterIds: string[];
  sidebarDecorationEnabled: boolean;
  preferredGreeting?: string;
  dashboardWidgets: DashboardWidgetToggles;
  dailyMissionGoal?: number;
  bestStreak?: number;
}

export const DEFAULT_PERSONALIZATION: PersonalizationSettings = {
  activeCharacterId: 'nami',
  activeOutfitId: 'signature',
  favouriteCharacterIds: ['nami', 'nico-robin', 'rias-gremory', 'yor-forger'],
  sidebarDecorationEnabled: true,
  preferredGreeting: "Good Morning! ♡ Let's make today productive together!",
  dailyMissionGoal: 3,
  bestStreak: 0,
  dashboardWidgets: {
    showMissions: true,
    showProgressRing: true,
    showStreakLevel: true,
    showQuickDate: true,
    showMilestone: true,
    showCompanionShowcase: true,
    showWardrobe: true,
    showQuote: true,
    showCharacterIllustration: true,
    enableAnimations: true,
    density: 'comfortable',
  },
};

export type AiProvider = 'openai' | 'gemini';

export interface AiSettings {
  provider: AiProvider;
  model: string;
  isConfigured?: boolean;
}

export interface CommunicationSession {
  id: string;
  userId?: string;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  durationMinutes: number;
  activityType: 'speaking' | 'presentation' | 'discussion' | 'interview' | 'vocabulary' | 'listening' | 'writing' | 'other';
  topic: string;
  description?: string;
  notes?: string;
  attendanceStatus: 'present' | 'attended' | 'missed' | 'excused';
  completionStatus: 'completed' | 'partial' | 'in-progress';
  createdAt: string;
  updatedAt: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  category: 'tech' | 'career' | 'ai' | 'general';
  summary?: string;
  author?: string;
  score?: number;
}

export const DEFAULT_LIFE_AREAS: CustomLifeArea[] = [
  {
    id: 'technical',
    name: 'Technical Mastery',
    description: 'Core coding, DSA, system projects & architecture',
    icon: 'Code2',
    color: '#6366f1',
    weight: 50,
    isEnabled: true,
    orderIndex: 0,
  },
  {
    id: 'communication',
    name: 'Communication',
    description: 'English fluency, speaking, articulate thoughts & discussions',
    icon: 'MessageSquare',
    color: '#06b6d4',
    weight: 15,
    isEnabled: true,
    orderIndex: 1,
  },
  {
    id: 'career',
    name: 'Career Readiness',
    description: 'Resume, GitHub, internships, interview prep & LinkedIn',
    icon: 'Briefcase',
    color: '#f59e0b',
    weight: 15,
    isEnabled: true,
    orderIndex: 2,
  },
  {
    id: 'creativity',
    name: 'Creativity & Identity',
    description: 'Creative projects, ideas, writing, content & identity',
    icon: 'Palette',
    color: '#ec4899',
    weight: 10,
    isEnabled: true,
    orderIndex: 3,
  },
  {
    id: 'health',
    name: 'Health & Reflection',
    description: 'Sleep, exercise, connections, habits & calm mindset',
    icon: 'Heart',
    color: '#10b981',
    weight: 10,
    isEnabled: true,
    orderIndex: 4,
  },
];

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme: 'dark',
  themePreset: 'navy-purple',
  themeSwitchStyle: 'earth',
  accentColor: '#6366f1',
  secondaryAccent: '#f472b6',
  wallpaperId: 'sakura-night',
  backgroundImageUrl: '/wallpapers/sakura-night.svg',
  backgroundOverlayOpacity: 0.28,
  glassBlur: 16,
  cardTransparency: 0.32,
};

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'gemini',
  model: 'gemini-2.0-flash',
  isConfigured: false,
};

export type FocusMode = 'focus' | 'short-break' | 'long-break';

export interface FocusTimerSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  dailyTarget: number;
  soundEnabled: boolean;
}

export interface FocusSessionRecord {
  id: string;
  userId?: string;
  sessionKey: string;
  mode: FocusMode;
  durationMinutes?: number;
  plannedMinutes: number;
  durationSeconds: number;
  startedAt: string;   // ISO datetime
  completedAt: string; // ISO datetime
  localDate: string;   // YYYY-MM-DD in local timezone
  taskId?: string;
  taskTitle?: string;
}

export interface PersistedFocusTimerState {
  instanceId: string;
  mode: FocusMode;
  status: 'idle' | 'running' | 'paused';
  durationSeconds: number;
  remainingSeconds: number;
  startedAtMs: number | null;
  endAtMs: number | null;
  pausedAtMs: number | null;
  taskId?: string;
  taskTitle?: string;
  updatedAtMs: number;
}

export interface AppSettings {
  theme: 'dark' | 'light' | 'system';
  displayName: string;
  avatarUrl?: string;
  profileAvatar?: string;
  lifeAreaWeights: LifeAreaWeights;
  lifeAreas: CustomLifeArea[];
  appearance: AppearanceSettings;
  personalization?: PersonalizationSettings;
  aiSettings: AiSettings;
  workingHoursStart: string;
  workingHoursEnd: string;
  timezone: string;
  dataVersion: number;
  taskLists?: TaskList[];
  focusSettings?: FocusTimerSettings;
  notesOrganization?: import('./notesOrganization.js').NotesAccountPreferences;
}

export interface AppData {
  exportedAt?: string;
  version?: number;
  schemaVersion?: string;
  settings: AppSettings;
  tasks: Task[];
  taskLists?: TaskList[];
  focusSessions?: FocusSessionRecord[];
  routines?: Task[];
  schedules?: ScheduleEntry[];
  notes?: Note[];
  uploads?: UserUpload[];
  dailyRecords: DailyRecord[];
  roadmapMilestones: RoadmapMilestone[];
  communicationEntries: CommunicationEntry[];
  communicationSessions?: CommunicationSession[];
  careerItems: CareerItem[];
  internshipApplications: InternshipApplication[];
  projects: Project[];
  contentItems: ContentItem[];
  healthEntries: HealthEntry[];
  weeklyReviews: WeeklyReview[];
  groceries?: {
    lists: GroceryList[];
    items: GroceryItem[];
    activeListId?: string;
  };
}

export * from './notesOrganization.js';
import type { GroceryList, GroceryItem } from './grocery.js';



// ── Daily Completion Engine ───────────────────────────────────────────────

export interface DailyTaskCompletion {
  id: string;
  taskId: string;
  userId: string;
  occurrenceDate: string; // YYYY-MM-DD
  isCompleted: boolean;
  completedAt?: string; // ISO datetime
  createdAt: string;
  updatedAt: string;
}

export interface DailyTaskOccurrence {
  taskId: string;
  title: string;
  lifeArea: LifeArea;
  priority: TaskPriority;
  recurring?: Task['recurring'];
  startTime?: string;
  endTime?: string;
  estimatedMinutes?: number;
  notes?: string;
  projectId?: string;
  occurrenceDate: string; // YYYY-MM-DD
  isCompleted: boolean;
  completedAt?: string;
  completionId?: string; // ID of the daily_task_completions record
  // Original task fields preserved for editing
  originalTask: Task;
}

export interface DailyExecutionSummary {
  date: string; // YYYY-MM-DD
  total: number;
  completed: number;
  pending: number;
  percentage: number;
}
