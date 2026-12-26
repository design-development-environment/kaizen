import type { ChatSummary } from '../types';

export type ChatGroupLabel = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Earlier';

export interface GroupedChats {
  label: ChatGroupLabel;
  items: ChatSummary[];
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Groups chat summaries into Today / Yesterday / [Previous 7 days] / Earlier
 * in the user's local timezone. Keeps chats sorted newest-first inside each group.
 */
export function groupChatsByDate(
  chats: ChatSummary[],
  now: Date = new Date(),
  options?: { includeLastWeek?: boolean },
): GroupedChats[] {
  const includeLastWeek = options?.includeLastWeek ?? false;
  const todayStart = startOfLocalDay(now);
  const yesterdayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1,
  ).getTime();
  const weekStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 7,
  ).getTime();

  const sorted = [...chats].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
  );

  const today: ChatSummary[] = [];
  const yesterday: ChatSummary[] = [];
  const lastWeek: ChatSummary[] = [];
  const earlier: ChatSummary[] = [];

  for (const chat of sorted) {
    const ts = new Date(chat.updated_at).getTime();
    if (Number.isNaN(ts)) {
      earlier.push(chat);
    } else if (ts >= todayStart) {
      today.push(chat);
    } else if (ts >= yesterdayStart) {
      yesterday.push(chat);
    } else if (includeLastWeek && ts >= weekStart) {
      lastWeek.push(chat);
    } else {
      earlier.push(chat);
    }
  }

  const groups: GroupedChats[] = [];
  if (today.length > 0) groups.push({ label: 'Today', items: today });
  if (yesterday.length > 0) groups.push({ label: 'Yesterday', items: yesterday });
  if (includeLastWeek && lastWeek.length > 0) {
    groups.push({ label: 'Previous 7 days', items: lastWeek });
  }
  if (earlier.length > 0) groups.push({ label: 'Earlier', items: earlier });
  return groups;
}

/**
 * Filters chats by title match, optional tags map, or matched chat IDs returned from message search.
 */
export function filterChats(
  chats: ChatSummary[],
  query: string,
  extraMatchingIds?: ReadonlySet<string>,
  chatTagsMap?: Record<string, string[]>,
): ChatSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return chats;
  return chats.filter((chat) => {
    if (chat.title.toLowerCase().includes(q)) return true;
    if (extraMatchingIds?.has(chat.id)) return true;
    const tags = chatTagsMap?.[chat.id];
    if (tags && tags.some((tag) => tag.toLowerCase().includes(q))) return true;
    return false;
  });
}
