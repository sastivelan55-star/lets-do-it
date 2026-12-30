import { describe, it, expect } from 'vitest';
import { createEvent, schedule } from '../events/model';
import {
  item,
  round,
  workspace,
  readiness,
  snapshot,
  suggestion,
  issues,
  validUrl,
  type Version,
} from '../events/work';
const version = (name: string): Version => ({
  id: name,
  name,
  hash: name,
  ext: 'pptx',
  by: 'guest',
  at: '2028-01-01',
  vault: '',
  size: 2048,
  note: '',
  slides: 7,
});
function setup() {
  const e = createEvent('UTC'),
    w = workspace(e),
    r = round(),
    i = item('Pitch deck');
  w.rounds.push(r);
  r.items.push(i);
  e.work = w;
  return { e, w, r, i };
}
describe('Event workspaces', () => {
  it('requires evidence before claiming readiness', () => {
    const { w, r, i } = setup();
    i.status = 'Ready';
    expect(readiness(w, r)[0]).toMatch(/Missing/);
    i.required = false;
    expect(readiness(w, r)).toEqual([]);
    r.needsDate = true;
    r.needsInstructions = true;
    expect(readiness(w, r)).toHaveLength(2);
  });
  it('checks format, byte size, slide count and unverified counts', () => {
    const { w, r, i } = setup();
    w.files[i.id] = { name: 'deck', versions: [version('a')], current: 'a' };
    Object.assign(i, { format: 'pdf', mb: '0.001', slides: '6', pages: '4' });
    expect(issues(w, r, i)).toHaveLength(4);
  });
  it('tracks text, URLs and duplicate files', () => {
    const { w, r, i } = setup();
    const b = item('Abstract');
    b.words = '2';
    b.text = 'one two three';
    r.items.push(b);
    expect(issues(w, r, b)[0]).toContain('3 words');
    expect(validUrl('javascript:alert(0)')).toBe('');
    for (const id of [i.id, b.id])
      w.files[id] = { name: 'deck', versions: [version('a')], current: 'a' };
    expect(issues(w, r, i)).toContain('Duplicate attachment.');
  });
  it('preserves submitted file references independently of subsequent changes', () => {
    const { w, r, i, e } = setup();
    w.files[i.id] = { name: 'deck', versions: [version('a'), version('b')], current: 'a' };
    r.proof.id = 'confirmation';
    e.project = 'shared';
    const saved = snapshot(e, w, r);
    w.files[i.id].current = 'b';
    r.proof.id = 'new';
    i.name = 'changed';
    delete w.files[i.id];
    expect(saved.versions[i.id].id).toBe('a');
    expect(saved.items[0].name).toBe('Pitch deck');
    expect(saved.proof.id).toBe('confirmation');
  });
  it('shows and resolves teammate work on the dashboard', () => {
    const { e, w, i } = setup();
    w.people.push({ id: 'member', name: 'Reviewer' });
    i.member = 'member';
    expect(schedule(e, 0).some((entry) => entry.waiting?.person === 'Reviewer')).toBe(true);
    i.received = true;
    expect(schedule(e, 0).some((entry) => entry.waiting)).toBe(false);
  });
  it('suggests extracted requirements and leaves the actual round untouched', () => {
    const { e, w } = setup();
    e.extra = { requirements: 'PPT with demo video', slides: '6 slides' };
    expect(suggestion(e).items.map((x) => x.kind)).toEqual(['Pitch deck', 'Demo video']);
    expect(w.rounds).toHaveLength(1);
  });
});
