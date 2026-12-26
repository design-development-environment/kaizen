import { describe, expect, it } from 'vitest';
import { filterChats, groupChatsByDate } from '../lib/chatGroups';
import type { ChatSummary } from '../types';

function makeChat(id: string, title: string, updatedAt: Date): ChatSummary {
  return {
    id,
    title,
    title_is_auto: true,
    created_at: updatedAt.toISOString(),
    updated_at: updatedAt.toISOString(),
  };
}

describe('chatGroups', () => {
  it('groups chats into Today, Yesterday, and Earlier in local timezone', () => {
    const now = new Date(2026, 11, 26, 15, 0, 0);
    const chats = [
      makeChat('1', 'Earlier chat', new Date(2026, 11, 20, 12, 0, 0)),
      makeChat('2', 'Today newer', new Date(2026, 11, 26, 14, 0, 0)),
      makeChat('3', 'Yesterday chat', new Date(2026, 11, 25, 22, 0, 0)),
      makeChat('4', 'Today older', new Date(2026, 11, 26, 8, 0, 0)),
    ];

    const grouped = groupChatsByDate(chats, now);
    expect(grouped.map((g) => g.label)).toEqual(['Today', 'Yesterday', 'Earlier']);
    expect(grouped[0].items.map((c) => c.id)).toEqual(['2', '4']);
    expect(grouped[1].items.map((c) => c.id)).toEqual(['3']);
    expect(grouped[2].items.map((c) => c.id)).toEqual(['1']);
  });

  it('filters by title and extra matched message ids', () => {
    const chats = [
      makeChat('a', 'TypeScript tips', new Date()),
      makeChat('b', 'Weekend plan', new Date()),
    ];
    expect(filterChats(chats, 'type').map((c) => c.id)).toEqual(['a']);
    expect(
      filterChats(chats, 'hiking', new Set(['b'])).map((c) => c.id),
    ).toEqual(['b']);
    expect(filterChats(chats, '').length).toBe(2);
  });
});
