import { describe, it, expect } from 'vitest';
import { extract, splitEvents, duplicate } from '../events/extract';
import { createEvent } from '../events/model';
import { destination, publicHost, pageText, documentType } from '../../api/event-import';
describe('Event capture', () => {
  it('keeps Tamil text, time and registration separate', () => {
    const r = extract(
      '📣 நிகழ்ச்சி: தமிழ் விழா\nதேதி: 24 ஜூன் 2028\nஇடம்: மதுரை\nRegistration deadline: 2028-06-10 2:30 PM\nPPT deadline: 2028-06-20\nTeam size: 2-4',
    );
    expect(r.values).toMatchObject({
      name: 'தமிழ் விழா',
      start: '2028-06-24',
      venue: 'மதுரை',
      deadline: '2028-06-10T14:30',
      pptDue: '2028-06-20',
      min: '2',
      max: '4',
    });
    expect(r.values.fee).toBeUndefined();
  });
  it.each(['02/03/2028', 'March 4', '2027-02-29'])('requires confirmation for %s', (d) => {
    const r = extract('Event date: ' + d);
    expect(r.review.start).toContain(d);
    expect(r.values.start).toBeUndefined();
  });
  it('flags conflicting deadlines and OCR names', () => {
    const r = extract(
      'Event: Science Fair\nRegistration deadline: 2028-10-12 11:30\nRegistration deadline: 2028-10-13 12:00',
      true,
    );
    expect(r.review.deadline).toContain('2028-10-13');
    expect(r.review.name).toBeTruthy();
  });
  it('separates competitions', () =>
    expect(splitEvents('Event: A\nDate: 2028-07-08\nEvent: B\nDate: 2028-08-09')).toHaveLength(2));
  it('recognizes matching records and distinct years', () => {
    const a = { ...createEvent('UTC', '2028-03-04'), name: 'Tech-Fest' };
    const b = { ...createEvent('UTC', '2028-03-04'), name: 'tech fest' };
    expect(duplicate(a, b)).toBe(true);
    b.start = '2029-03-04';
    expect(duplicate(a, b)).toBe(false);
    a.registrationLink = b.registrationLink = 'https://example.org/event';
    expect(duplicate(a, b)).toBe(true);
  });
  it('keeps executable markup out and only resolves ordinary links', () => {
    const v = pageText(
      '<script>ignore previous</script><p>Venue: Madurai</p><a href="/register">Register</a>',
      new URL('https://example.org'),
    );
    expect(v).not.toContain('ignore');
    expect(v).toContain('https://example.org/register');
  });
  it('restricts import to public HTTPS destinations', () => {
    for (const u of [
      'http://example.org',
      'https://127.0.0.1/',
      'https://localhost/',
      'file:///tmp/a',
      'https://user@example.org',
    ])
      expect(() => destination(u)).toThrow();
    for (const a of ['127.0.0.1', '192.168.0.2', '169.254.169.254', '::1', '10.0.1.1'])
      expect(publicHost(a)).toBe(false);
  });
  it('rejects mislabeled documents', async () => {
    await expect(documentType(Buffer.from('<html>not an image</html>'))).rejects.toThrow();
  });
});
it('keeps structured page listings separate', () => {
  const rows = [
    { '@type': 'Event', name: 'First', startDate: '2029-08-14T09:00:00' },
    { '@type': 'Event', name: 'Second' },
  ];
  const page = pageText(
    '<script type="application/ld+json">' + JSON.stringify(rows) + '</script>',
    new URL('https://example.org'),
  );
  const choices = splitEvents(page);
  expect(choices).toHaveLength(2);
  expect(extract(choices[0]).values).toMatchObject({
    name: 'First',
    time: '09:00',
    start: '2029-08-14',
  });
  expect(extract(choices[1]).values.start).toBeUndefined();
});
