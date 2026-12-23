import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  detectIntent,
  processNovaMessage,
  getVerifiedCurrentAffairsResponse,
  resetSessionMemory,
  updateSessionMemory,
  getSessionMemory,
} from '../services/novaOrchestrator';
import {
  generateContextualAiResponse,
  sendLiveAiChat,
  type NewsContextItem,
} from '../services/aiService';
import { getOverdueTasks } from '../utils/recurringEngine';
import type { Task } from '../types';

describe('Nova Factual Accuracy, Grounding & Abstention Suite', () => {
  beforeEach(() => {
    resetSessionMemory();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Avoids answering a specific policy question with a cached officeholder name', () => {
    const vijayCheck = getVerifiedCurrentAffairsResponse('Since actor Vijay is CM of Tamil Nadu, what did he pass?');
    expect(vijayCheck).toBeNull();

    const presidentCheck = generateContextualAiResponse('Who is the President of India?', []);
    expect(presidentCheck).toContain('Droupadi Murmu');
  });

  it('2. Abstains honestly when sources are missing or query has insufficient verifiable data', () => {
    const missingSources = generateContextualAiResponse(
      'What did the secret internal Q4 board memo from Acme Corp conclude?',
      []
    );
    expect(missingSources).toContain("I couldn't verify this information from the available sources.");

    const emptyTech = generateContextualAiResponse('Explain the latest technology news', []);
    expect(emptyTech).not.toContain('40%');
    expect(emptyTech).not.toContain('speculative neural decoders');
  });

  it('3. Does not fabricate unsupported numerical claims in technology summaries', () => {
    const sampleNews: NewsContextItem[] = [
      {
        id: 'n1',
        title: 'Open Source Runtime Release',
        category: 'Technology',
        source: 'TechCrunch',
        publishedAt: '2026-12-07',
        description: 'A new runtime release focuses on memory safety.',
      },
    ];
    const reply = generateContextualAiResponse('Explain the latest technology news', sampleNews);
    expect(reply).toContain('Open Source Runtime Release');
    expect(reply).toContain('TechCrunch');
    expect(reply).not.toContain('40%');
  });

  it('4. Prevents "Plan my day" and "Summarize pending tasks" from creating bogus tasks', async () => {
    const mockAddTask = vi.fn();
    expect(detectIntent('Plan my day based on my pending tasks, daily routines, and schedule')).not.toBe('TASK_CREATE');
    expect(detectIntent('Summarize my pending tasks and highlight top 3 priorities')).toBe('TASK_LIST');

    await processNovaMessage({
      messages: [{ role: 'user', content: 'Plan my day based on my pending tasks, daily routines, and schedule' }],
      userQuery: 'Plan my day based on my pending tasks, daily routines, and schedule',
      appOps: {
        addTask: mockAddTask,
        updateTask: vi.fn(),
        completeTask: vi.fn(),
        removeTask: vi.fn(),
      },
    });

    expect(mockAddTask).not.toHaveBeenCalled();
  });

  it('5. Refuses to mutate unrelated tasks when updating a nonexistent task', async () => {
    const mockUpdateTask = vi.fn();
    const existingTasks: Task[] = [
      {
        id: 't-real-1',
        title: 'Finish System Design Notes',
        lifeArea: 'technical',
        dueDate: '2026-12-07',
        priority: 'high',
        status: 'not-started',
        createdAt: '2026-12-07T08:00:00Z',
        updatedAt: '2026-12-07T08:00:00Z',
      },
    ];

    const res = await processNovaMessage({
      messages: [{ role: 'user', content: 'move nonexistent quantum task to 6 PM' }],
      userQuery: 'move nonexistent quantum task to 6 PM',
      tasks: existingTasks,
      appOps: {
        addTask: vi.fn(),
        updateTask: mockUpdateTask,
        completeTask: vi.fn(),
        removeTask: vi.fn(),
      },
    });

    expect(mockUpdateTask).not.toHaveBeenCalled();
    expect(res.reply).toContain("couldn't find a matching pending task");
  });

  it('6. Isolates conversation memory per conversationId so threads never leak lastTask', () => {
    updateSessionMemory({ lastTask: { id: 't1', title: 'Alpha Task', target: 'lifeos' } }, 'conv-A');
    updateSessionMemory({ lastTask: { id: 't2', title: 'Beta Task', target: 'lifeos' } }, 'conv-B');

    expect(getSessionMemory('conv-A').lastTask?.title).toBe('Alpha Task');
    expect(getSessionMemory('conv-B').lastTask?.title).toBe('Beta Task');
    expect(getSessionMemory('conv-C').lastTask).toBeUndefined();
  });

  it('7. Never treats undated tasks (dueDate === "") as overdue', () => {
    const tasks: Task[] = [
      {
        id: 'undated-1',
        title: 'Undated Idea',
        lifeArea: 'technical',
        dueDate: '',
        priority: 'medium',
        status: 'not-started',
        createdAt: '2026-12-07T08:00:00Z',
        updatedAt: '2026-12-07T08:00:00Z',
      },
      {
        id: 'overdue-1',
        title: 'Yesterday Task',
        lifeArea: 'technical',
        dueDate: '2026-12-06',
        priority: 'high',
        status: 'not-started',
        createdAt: '2026-12-06T08:00:00Z',
        updatedAt: '2026-12-06T08:00:00Z',
      },
    ];

    const overdue = getOverdueTasks(tasks, '2026-12-07');
    expect(overdue.map((t) => t.id)).toEqual(['overdue-1']);
  });

  it('8. Sends authoritative todaysTasks and overdueTasks inside sendLiveAiChat workspace context', async () => {
    let capturedBody: any = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = init?.body ? JSON.parse(String(init.body)) : null;
        return new Response(JSON.stringify({ success: true, reply: 'Grounded plan.' }), { status: 200 });
      })
    );

    await sendLiveAiChat(
      [{ role: 'user', content: 'Plan my day' }],
      [],
      {
        today: '2026-12-07',
        todaysTasks: [{ title: 'DSA Practice', priority: 'high', status: 'not-started', plannedStartTime: '09:00' }],
        overdueTasks: [{ title: 'Overdue PR Review', dueDate: '2026-12-06', priority: 'medium' }],
        overdueCount: 1,
      },
      'gemini',
      'gemini-3.5-flash-lite'
    );

    expect(capturedBody.messages).toEqual([{ role: 'user', content: 'Plan my day' }]);
    expect(capturedBody.userContext.today).toBe('2026-12-07');
    expect(capturedBody.userContext.todaysTasks[0].title).toBe('DSA Practice');
    expect(capturedBody.userContext.overdueTasks[0].title).toBe('Overdue PR Review');
  });
});
