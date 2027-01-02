export async function shareText(title: string, text: string, url?: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (navigator.share) {
    try { await navigator.share({ title, text, ...(url ? { url } : {}) }); return 'shared'; }
    catch (error) { if (error instanceof Error && error.name === 'AbortError') return 'cancelled'; }
  }
  await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n'));
  return 'copied';
}
