import { describe, it, expect, vi, beforeEach } from 'vitest';
import handler, { handleRpgPostAction } from '../../api/rpg/progression';

describe('Server RPG Progression API (api/rpg/progression.ts)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = {
      headers: {} as Record<string, string>,
      statusCode: 0,
      jsonBody: null as unknown,
      setHeader(k: string, v: string) {
        this.headers[k] = v;
      },
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: unknown) {
        this.jsonBody = body;
        return this;
      },
    };
    await handler({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(401);
  });

  it('rejects missing taskId or invalid actions with 400', async () => {
    const r1 = await handleRpgPostAction('u1', { action: 'complete_task', taskId: '' });
    expect(r1.status).toBe(400);

    const r2 = await handleRpgPostAction('u1', { action: 'unknown_action' });
    expect(r2.status).toBe(400);
  });

  it('rejects unknown achievement or invalid cosmetic claims', async () => {
    const r1 = await handleRpgPostAction('u1', {
      action: 'claim_achievement',
      sourceKey: 'achievement:non_existent_fake',
    });
    expect(r1.status).toBe(400);

    const r2 = await handleRpgPostAction('u1', {
      action: 'spend_cosmetic',
      cosmeticId: 'fake_cosmetic',
    });
    expect(r2.status).toBe(400);
  });
});
