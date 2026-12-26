import type { ChatSummary } from '../types';

export type ChatGroupLabel = 'Today' | 'Yesterday' | 'Earlier';

export interface GroupedChats {
  label: ChatGroupLabel;
  items: ChatSummary[];
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Groups chat summaries into Today / Yesterday / Earlier in the user's local timezone.
 * Keeps chats sorted newest-first inside each group.
 */
export function groupChatsByDate(
  chats: ChatSummary[],
  now: Date = new Date(),
): GroupedChats[] {
  const todayStart = startOfLocalDay(now);
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayStart = yesterdayDate.getTime();

  const sorted = [...chats].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
  );

  const today: ChatSummary[] = [];
  const yesterday: ChatSummary[] = [];
  const earlier: ChatSummary[] = [];

  for (const chat of sorted) {
    const ts = new Date(chat.updated_at).getTime();
    if (Number.isNaN(ts)) {
      earlier.push(chat);
    } else if (ts >= todayStart) {
      today.push(chat);
    } else if (ts >= yesterdayStart) {
      yesterday.push(chat);
    } else {
      earlier.push(chat);
    }
  }

  const groups: GroupedChats[] = [];
  if (today.length > 0) groups.push({ label: 'Today', items: today });
  if (yesterday.length > 0) groups.push({ label: 'Yesterday', items: yesterday });
  if (earlier.length > 0) groups.push({ label: 'Earlier', items: earlier });
  return groups;
}

/**
 * Filters chats by title match or optional matched chat IDs returned from message search.
 */
export function filterChats(
  chats: ChatSummary[],
  query: string,
  extraMatchingIds?: ReadonlySet<string>,
): ChatSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return chats;
  return chats.filter(
    (chat) =>
      chat.title.toLowerCase().includes(q) ||
      (extraMatchingIds?.has(chat.id) ?? false),
  );
}
