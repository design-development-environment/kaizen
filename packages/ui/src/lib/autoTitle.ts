const MAX_TITLE_LENGTH = 60;

/**
 * Generates a concise 2–6 word title from the first user prompt (<= 60 chars).
 */
export function generateAutoTitle(prompt: string): string {
  const cleaned = prompt
    .replace(/\s+/g, ' ')
    .replace(/^[#>*`"'“”‘’\-–—\s]+/, '')
    .trim();

  if (!cleaned) return 'New chat';

  const words = cleaned.split(' ').filter(Boolean).slice(0, 6);
  let title = words.join(' ').replace(/[.,!?;:"'”’]+$/, '');

  if (title.length > MAX_TITLE_LENGTH) {
    const truncated = title.slice(0, MAX_TITLE_LENGTH);
    const lastSpace = truncated.lastIndexOf(' ');
    title = (lastSpace > 12 ? truncated.slice(0, lastSpace) : truncated).trim();
  }

  if (!title) return 'New chat';
  return title.charAt(0).toUpperCase() + title.slice(1);
}
