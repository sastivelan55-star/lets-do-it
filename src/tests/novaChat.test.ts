import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleAiRequest } from '../../api/ai';
import { sendLiveAiChat } from '../services/aiService';
import { beginChatTurn, type Conversation } from '../services/conversationService';
import { processNovaMessage, detectIntent } from '../services/novaOrchestrator';
import type { Task } from '../types';

const task: Task = {
  id: 'a', title: 'Study', status: 'not-started', priority: 'high', lifeArea: 'technical',
  dueDate: '2026-12-23', createdAt: '2026-12-22', updatedAt: '2026-12-22',
};
const query = (content: string) => [{ role: 'user' as const, content }];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Nova chat', () => {
  it('runs every shortcut and arithmetic locally when providers are exhausted', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const run = (userQuery: string) => processNovaMessage({
      messages: [], userQuery, tasks: [task, { ...task, id: 'b', title: 'Old', isDeleted: true },
        { ...task, id: 'c', title: 'Finished', status: 'completed' }],
      lifeOsContext: { today: task.dueDate, schedules: [{ title: 'Review', startTime: '10:00', endTime: '11:00' }] },
      newsContext: [{ id: 'n', title: 'Research update', description: 'From the cache', source: 'Daily' }],
    });
    const plan = await run('Plan my day');
    expect(plan.reply).toContain('Review');
    expect(plan.reply).toContain('Study');
    expect(plan.reply).not.toMatch(/Old|Finished/);
    expect((await run('Pending tasks')).reply).toContain('1 pending');
    expect((await run('Saved headlines')).reply).toContain('Research update');
    expect((await run('7/510')).reply).toContain('0.01372');
    expect((await run('Summarize this news article — Research update')).reply).toContain('From the cache');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('requires an explicit, unique task match for writes and never reuses unrelated memory', async () => {
    const appOps = { completeTask: vi.fn(), updateTask: vi.fn(), removeTask: vi.fn(), addTask: vi.fn() };
    const run = (userQuery: string, tasks = [task]) => processNovaMessage({
      messages: [], userQuery, tasks, appOps, memory: { lastTask: { ...task, target: 'lifeos' } },
    });
    expect(detectIntent('How do I add an item?')).toBe('GENERAL_QUESTION');
    await run('complete Study', [task, { ...task, id: 'b' }]);
    await run('move something else to 4 PM');
    await run('delete task Study');
    expect(appOps.completeTask).not.toHaveBeenCalled();
    expect(appOps.updateTask).not.toHaveBeenCalled();
    expect(appOps.removeTask).not.toHaveBeenCalled();
    await run('complete Study');
    expect(appOps.completeTask).toHaveBeenCalledWith('a');
    await run('move Study to tomorrow at 5 PM');
    expect(appOps.updateTask).toHaveBeenCalledWith(expect.objectContaining({
      startTime: '17:00', plannedStartTime: '17:00', scheduledDate: expect.stringMatching(/^\d{4}-/),
    }));
  });

  it('keeps the title and prompt together and refuses to regenerate a local write', () => {
    const initial: Conversation = { id: 'a', title: 'New Chat', createdAt: 0, updatedAt: 0, messages: [] };
    const prompt = 'Explain recursion';
    const turn = beginChatTurn(initial, prompt);
    expect(turn.title).not.toBe(initial.title);
    const answer = { role: 'assistant' as const, timestamp: 1, id: 'r', content: 'Answer', cloudReply: true };
    const retry = beginChatTurn({ ...turn, messages: [...turn.messages, answer] }, prompt, true);
    expect(retry.messages).toEqual(turn.messages);
    expect(retry.messages).toHaveLength(1);
    expect(retry.title).toBe(turn.title);
    expect(() => beginChatTurn({ ...turn, messages: [...turn.messages, { ...answer, cloudReply: false }] }, prompt, true)).toThrow();
  });

  it('keeps the OpenAI quota diagnosis when Gemini also returns 429', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'openai-test-key');
    vi.stubEnv('GEMINI_API_KEY', 'gemini-test-key');
    const fetch = vi.fn(async (url: string) => Response.json({
      error: { code: url.includes('openai.com') ? 'insufficient_quota' : 'RESOURCE_EXHAUSTED', message: 'private' },
    }, { status: 429 }));
    vi.stubGlobal('fetch', fetch);
    const result = await handleAiRequest({ action: 'chat', provider: 'openai', messages: query('Explain recursion') });
    expect(result.errorCode).toBe('insufficient_quota');
    expect(result.error).toContain('Gemini rate limit');
    expect(result.error).not.toMatch(/switch to|private/);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('uses the configured backup for chat when the selected key is absent', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('GEMINI_API_KEY', 'gemini-test-key');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      candidates: [{ content: { parts: [{ text: 'Backup answer' }] } }],
    })));
    const result = await handleAiRequest({ action: 'chat', provider: 'openai', messages: query('Explain recursion') });
    expect(result).toMatchObject({ success: true, fallbackUsed: true, provider: 'gemini', requestedProvider: 'openai' });
  });

  it('bounds long conversations and omits private workspace context for general questions', async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const payload = JSON.parse(String(init.body));
      expect(payload.messages.length).toBeLessThanOrEqual(16);
      expect(payload.messages.at(-1).content).toBe('Explain recursion');
      expect(payload.userContext.pendingTasks).toBeUndefined();
      expect(payload.newsContext).toEqual([]);
      return Response.json({ success: true, reply: 'Cloud response', provider: 'openai' });
    });
    vi.stubGlobal('fetch', fetch);
    const response = await processNovaMessage({
      userQuery: 'Explain recursion', messages: Array(60).fill(query('x'.repeat(5000))[0]),
      lifeOsContext: { pendingTasks: [task] }, newsContext: [{ id: 'n', title: 'News', description: '' }],
    });
    expect(response.reply).toBe('Cloud response');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('distinguishes a cloud timeout from pressing Stop', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    })));
    const request = sendLiveAiChat(query('Explain recursion'));
    await vi.advanceTimersByTimeAsync(22001);
    expect((await request).errorCode).toBe('timeout');
    const controller = new AbortController();
    controller.abort();
    await expect(sendLiveAiChat(query('Hello'), [], undefined, 'gemini', undefined, controller.signal))
      .rejects.toMatchObject({ name: 'AbortError' });
  });

  it('answers a guest officeholder question from a dated official reference without using paid APIs', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const ask = (userQuery: string) => processNovaMessage({ messages: [], userQuery, guest: true });
    const result = await ask('WHO IS THE PRIME MINISTER OF INDIA');
    expect(result.reply).toContain('Narendra Modi');
    expect(result.reply).toContain('pmindia.gov.in');
    expect(result.reply).toContain('Checked 23 Dec 2026');
    expect((await ask('India PM yaaru?')).reply).toBe(result.reply);
    expect((await ask('What is recursion?')).publicTopic).toBe('recursion');
    expect((await ask('What is my password?')).publicTopic).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
