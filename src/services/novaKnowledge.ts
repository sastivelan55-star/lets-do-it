// Dated snapshots for common officeholder lookups. Never use a stored name as a live result.
const offices = [
  {
    match: /^(?:(?:prime minister|pm) (?:of )?india|india(?:'s)? (?:pm|prime minister))$/,
    title: 'Prime Minister of India', name: 'Narendra Modi',
    source: 'https://www.pmindia.gov.in/en/',
  },
  {
    match: /^(?:president of (?:the republic of )?india|india(?:'s)? president)$/,
    title: 'President of the Republic of India', name: 'Droupadi Murmu',
    source: 'https://www.presidentofindia.gov.in/',
  },
  {
    match: /^(?:(?:chief minister|cm) (?:of )?(?:tamil nadu|tn)|(?:tamil nadu|tn) (?:cm|chief minister)|cm vijay|vijay cm)$/,
    title: 'Chief Minister of Tamil Nadu', name: 'C. Joseph Vijay',
    source: 'https://www.tn.gov.in/con_cmsc.php?back_type=cd_back&id=28',
  },
];

export function getVerifiedCurrentAffairsResponse(query: string): string | null {
  const role = query.toLowerCase().trim().replace(/[?.!]+$/, '').replace(/\s+/g, ' ')
    .replace(/^(?:who(?: is|'s)|name|tell me|what is) /, '')
    .replace(/^(?:the )?(?:current )?/, '').replace(/ (?:now|today|yaar|yar|yaaru)$/, '');
  const office = offices.find(entry => entry.match.test(role));
  if (!office) return null;
  return '**' + office.name + '** · ' + office.title +
    '\n\n[Official source](' + office.source + ') · Checked 23 Dec 2026';
}

// Triggered only by the explicit Wikipedia button. Never forward thread or workspace data.
export async function lookupPublicTopic(topic: string, signal: AbortSignal): Promise<string> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: topic, gsrlimit: '1',
    prop: 'extracts', exintro: '1', explaintext: '1', exchars: '650',
  });
  const link = '[Open Wikipedia search](https://en.wikipedia.org/wiki/Special:Search?search=' +
    encodeURIComponent(topic).replaceAll(')', '%29') + ')';
  try {
    const response = await fetch('https://en.wikipedia.org/w/api.php?' + params, {
      credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
    });
    if (!response.ok) throw new Error('Search unavailable');
    const page = (await response.json())?.query?.pages?.[0];
    if (typeof page?.extract !== 'string' || !page.extract.trim() || !Number.isInteger(page.pageid)) {
      return 'No article preview found. ' + link;
    }
    const clean = (s: string) => s.replace(/[[\]*`]/g, '');
    return '[' + clean(String(page.title)) + '](https://en.wikipedia.org/?curid=' + page.pageid + ')\n\n' +
      clean(page.extract.trim()) + '\n\nWikipedia contributors · [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/)';
  } catch {
    signal.throwIfAborted();
    return 'Wikipedia preview unavailable. ' + link;
  }
}
