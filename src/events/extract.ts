import { types, modes, type Participation } from './model';
export const labels: Record<string, string> = {
  name: 'Event name',
  start: 'Event date',
  time: 'Start time',
  end: 'End date',
  deadline: 'Registration deadline',
  venue: 'Location',
  type: 'Event type',
  organizer: 'Organizer',
  college: 'College or institution',
  department: 'Department',
  domain: 'Domain',
  description: 'Description',
  website: 'Website',
  mode: 'Event mode',
  registrationLink: 'Registration link',
  fee: 'Registration fee',
  submissionLink: 'Submission link',
  team: 'Team name',
  min: 'Minimum team size',
  max: 'Maximum team size',
  city: 'City',
  state: 'State',
  country: 'Country',
  address: 'Address',
  contact: 'Contact person',
  phone: 'Phone',
  email: 'Email',
  report: 'Reporting time',
  eligibility: 'Eligibility',
  problem: 'Problem statement',
  requirements: 'Submission requirements',
  ppt: 'Presentation requirements',
  prize: 'Prize details',
  food: 'Food',
  travel: 'Travel',
  accommodation: 'Accommodation',
  notes: 'Instructions',
  qr: 'QR destination',
  formats: 'File formats',
  size: 'File size limit',
  slides: 'Slide limit',
  words: 'Word limit',
  map: 'Map link',
  filesNeeded: 'Required files',
  abstract: 'Abstract deadline',
  pptDue: 'PPT deadline',
  prototype: 'Prototype deadline',
  shortlist: 'Shortlist announcement',
  presentation: 'Final presentation',
};
export const dateKinds: Record<string, string> = {
  deadline: 'Registration',
  abstract: 'Abstract',
  pptDue: 'PPT',
  prototype: 'Prototype',
  shortlist: 'Result announcement',
  presentation: 'Presentation',
};
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const tamil = 'ஜனவரி பிப்ரவரி மார்ச் ஏப்ரல் மே ஜூன் ஜூலை ஆகஸ்ட் செப்டம்பர் அக்டோபர் நவம்பர் டிசம்பர்'.split(' ');
const datePattern =
  /\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\b\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?|\d{1,2}(?:st|th|rd|nd)?\s+(?:[a-z]{3,9}|[\u0b80-\u0bff]+)(?:,?\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|th|rd|nd)?(?:,?\s+\d{4})?/gi;
function dateValue(raw: string) {
  const nums = raw.match(/\d+/g)?.map(Number) || [];
  const word = raw
    .replace(/\d+(?:st|th|rd|nd)?/gi, '')
    .replace(/[,.\s/-]/g, '')
    .toLowerCase();
  let [d, m, y] = nums;
  if (word) {
    m = 1 + Math.max(months.indexOf(word.slice(0, 3)), tamil.indexOf(word));
    y = nums[1];
    if (!m) return;
  } else if (d > 1000) {
    [d, y] = [y, d];
  } else if (d <= 12 && m <= 12 && d !== m) return '';
  if (!y || y < 1000 || y > 9999 || !m || !d) return '';
  const iso = new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  return iso === [y, pad(m), pad(d)].join('-') ? iso : '';
}
const pad = (n: number) => String(n).padStart(2, '0');
export function splitEvents(text: string) {
  const parts = text
    .replace(/\r/g, '')
    .split(
      /\n\s*(?:[-=_*]{3,}\s*\n|(?=[^\p{L}\d\n]*(?:event(?: name| title)?|நிகழ்ச்சி(?: பெயர்)?)\s*[:：]))/iu,
    )
    .filter((v) => v.trim());
  if (parts.length > 1 && parts[0].split('\n').length === 1 && !/[:：]/.test(parts[0]))
    parts.shift();
  return parts;
}
const aliases: Record<string, string> = {
  event: 'name',
  'event title': 'name',
  'organizing institution': 'college',
  'organizing department': 'department',
  'registration fee': 'fee',
  'registration deadline': 'deadline',
  'event start date': 'start',
  'event venue': 'venue',
  'ppt submission deadline': 'pptDue',
  'abstract submission deadline': 'abstract',
  'prototype submission deadline': 'prototype',
  'shortlist announcement date': 'shortlist',
  'final presentation date': 'presentation',
  'team size minimum': 'min',
  'team size maximum': 'max',
  title: 'name',
  நிகழ்ச்சி: 'name',
  'நிகழ்ச்சி பெயர்': 'name',
  date: 'start',
  நாள்: 'start',
  தேதி: 'start',
  இடம்: 'venue',
  venue: 'venue',
  location: 'venue',
  'organized by': 'organizer',
  'organised by': 'organizer',
  institution: 'college',
  college: 'college',
  dept: 'department',
  fee: 'fee',
  கட்டணம்: 'fee',
  prizes: 'prize',
  prize: 'prize',
  'prize pool': 'prize',
  contact: 'contact',
  தொடர்பு: 'contact',
  register: 'registrationLink',
  'register here': 'registrationLink',
  'registration url': 'registrationLink',
  'submission portal': 'submissionLink',
  'register by': 'deadline',
  'last date': 'deadline',
  'பதிவு கடைசி தேதி': 'deadline',
  'event start time': 'time',
  'event end date': 'end',
  'important instructions': 'notes',
  'food availability': 'food',
  'travel details': 'travel',
  'submission instructions': 'requirements',
  'contact name': 'contact',
  'contact email': 'email',
  'contact phone': 'phone',
  'event description': 'description',
  mode: 'mode',
};
for (const [k, v] of Object.entries(labels)) aliases[v.toLowerCase()] = k;
export function extract(text: string, ocr = false) {
  const values: Record<string, string> = {},
    evidence: Record<string, string> = {},
    review: Record<string, string> = {};
  const lines = text
    .split('\n')
    .map((l) =>
      l
        .replace(/[*_]{2,}/g, '')
        .replace(/^[^\p{L}\d]+|[\s*]+$/gu, '')
        .trim(),
    )
    .filter(Boolean);
  function put(k: string, v: string, l: string, uncertain = false) {
    if (!v && !uncertain) return;
    if (evidence[k] && values[k] !== v) {
      review[k] = (evidence[k] + ' / ' + l).slice(0, 450);
      return;
    }
    evidence[k] = l.slice(0, 280);
    if (v) values[k] = v.slice(0, 2000);
    if (uncertain || ocr) review[k] = evidence[k];
  }
  for (const l of lines) {
    const pair = l.match(/^([^:：–-]{1,48})\s*[:：–-]\s*(.+)$/);
    const alias = pair?.[1].trim().replace(/\*/g, '').toLowerCase() || '';
    const k = Object.hasOwn(aliases, alias) ? aliases[alias] : '';
    const v = pair?.[2]?.trim() || '';
    const url = l.match(/https?:\/\/[^\s<>"*]+/i)?.[0].replace(/[.,;)]+$/, '');
    if (url)
      put(
        ['website', 'map', 'qr', 'submissionLink', 'registrationLink'].includes(k)
          ? k
          : /submi/i.test(l)
            ? 'submissionLink'
            : /regist|பதிவு/i.test(l)
              ? 'registrationLink'
              : 'website',
        url,
        l,
        true,
      );
    if (
      k &&
      ![
        'start',
        'end',
        'time',
        'type',
        'mode',
        'registrationLink',
        'submissionLink',
        'website',
        'map',
        'qr',
        ...Object.keys(dateKinds),
      ].includes(k)
    )
      put(k, v, l);
    const mail = l.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
    if (mail) put('email', mail, l);
    const phone = l.match(/(?:\+\d{1,3}[ -]?)?\d{5}[ -]?\d{5}\b/)?.[0];
    if (phone) put('phone', phone, l);
    const fee = l.match(/(?:fee|கட்டணம்)\s*[:-]?\s*((?:₹|rs\.?|inr|\$)?\s*\d+(?:[,.]\d+)*|free)/i);
    if (fee && !values.fee) put('fee', fee[1], l);
    const team = l.match(/team size\s*[:-]?\s*(\d+)\s*(?:to|[-–])\s*(\d+)/i);
    if (team) {
      put('min', team[1], l);
      put('max', team[2], l);
    }
    for (const [key, list] of [
      ['type', types.slice(0, -1)],
      ['mode', modes],
    ] as const)
      for (const x of list)
        if (new RegExp('\\b' + x + '\\b', 'i').test(l.replace(url || '', '')))
          put(key, x, l, k !== key);
    const t = l.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(\d{1,2}):(\d{2})\b/i);
    const hour = t ? Number(t[1] || t[4]) : 0;
    const time =
      t && hour < 24 && Number(t[2] || t[5] || 0) < 60
        ? pad(t[3] ? (hour % 12) + (/pm/i.test(t[3]) ? 12 : 0) : hour) +
          ':' +
          (t[2] || t[5] || '00')
        : '';
    if ((k === 'time' || /^time\s*:/i.test(l)) && time) put('time', time, l);
    if ((url && !k) || k === 'fee' || k === 'prize') continue;
    const target =
      dateKinds[k] || k === 'end'
        ? k
        : /abstract/i.test(l)
          ? 'abstract'
          : /ppt/i.test(l)
            ? 'pptDue'
            : /prototype/i.test(l)
              ? 'prototype'
              : /shortlist/i.test(l)
                ? 'shortlist'
                : /registration|register by|last date|பதிவு/i.test(l)
                  ? 'deadline'
                  : 'start';
    for (const raw of l.replace(url || '', '').match(datePattern) || []) {
      const date = dateValue(raw);
      if (date === undefined) continue;
      const uncertain = !date || !k || Boolean(dateKinds[target] && !time);
      put(target, date && dateKinds[target] ? date + (time ? 'T' + time : '') : date, l, uncertain);
      if (target === 'start' && time) put('time', time, l, uncertain);
    }
  }
  if (!values.name && lines[0] && !/[:：]|https|ignore|instruction|^\d/i.test(lines[0]))
    put('name', lines[0], lines[0], true);
  return { values, evidence, review };
}
export function duplicate(a: Participation, b: Participation) {
  const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{M}\d]/gu, '');
  const same = (x: string, y: string) => !!norm(x) && norm(x) === norm(y);
  const url = (v: string) => v.trim().replace(/\/$/, '');
  return (
    a.id === b.id ||
    (!!a.registrationLink && url(a.registrationLink) === url(b.registrationLink)) ||
    (!!a.sourceFile && a.sourceFile === b.sourceFile) ||
    (same(a.name, b.name) &&
      (!a.start || !b.start || a.start === b.start || same(a.organizer, b.organizer))) ||
    (same(a.registrationId, b.registrationId) && same(a.organizer, b.organizer))
  );
}
