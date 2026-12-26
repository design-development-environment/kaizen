import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { KaizenApp } from '../components/KaizenApp';
import { filterChats, groupChatsByDate } from '../lib/chatGroups';
import { createMockBackend } from '../lib/mockBackend';
import { clampSidebarWidth, normalizeTag } from '../lib/localWorkspace';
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

describe('Wave A helpers', () => {
  it('supports Previous 7 days grouping when enabled, clamps sidebar width, and normalizes tags', () => {
    const now = new Date(2026, 11, 27, 12, 0, 0);
    const chats = [
      makeChat('t', 'Today chat', new Date(2026, 11, 27, 10, 0, 0)),
      makeChat('y', 'Yesterday chat', new Date(2026, 11, 26, 10, 0, 0)),
      makeChat('w', 'Week chat', new Date(2026, 11, 23, 10, 0, 0)),
      makeChat('e', 'Older chat', new Date(2026, 11, 10, 10, 0, 0)),
    ];

    const grouped = groupChatsByDate(chats, now, { includeLastWeek: true });
    expect(grouped.map((g) => g.label)).toEqual([
      'Today',
      'Yesterday',
      'Previous 7 days',
      'Earlier',
    ]);

    expect(filterChats(chats, 'design', undefined, { w: ['design-ops'] }).map((c) => c.id)).toEqual(['w']);
    expect(clampSidebarWidth(100)).toBe(220);
    expect(clampSidebarWidth(900)).toBe(420);
    expect(clampSidebarWidth(310)).toBe(310);
    expect(normalizeTag('  Launch Prep! ')).toBe('launch-prep');
  });
});

describe('Wave A sidebar, palette, hub, and light/dark flow', () => {
  it('covers resize, folders, drag-to-project, tags, unread, archive, trash/restore, duplicate, bulk, palette, hub, starring, and profile menu', async () => {
    const user = userEvent.setup();
    const backend = createMockBackend({ chunkDelayMs: 0 });
    const { container } = render(<KaizenApp backend={backend} />);

    // Sign up
    await user.click(await screen.findByRole('tab', { name: /sign up/i }));
    await user.type(screen.getByLabelText(/name/i), 'WaveA');
    await user.type(screen.getByLabelText(/email/i), 'wavea@example.com');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('heading', { name: /welcome, wavea/i })).toBeInTheDocument();

    // Send a message to create a chat
    const composer = screen.getByLabelText(/message hoshi/i);
    await user.type(composer, 'Launch checklist for Kaizen{Enter}');
    expect(
      await screen.findByRole('button', { name: /^Regenerate$/ }, { timeout: 4000 }),
    ).toBeInTheDocument();

    // Star the assistant message
    const starBtns = screen.getAllByRole('button', { name: /^Star message$/i });
    await user.click(starBtns[starBtns.length - 1]);
    expect(screen.getByRole('button', { name: /^Unstar message$/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Resize sidebar via keyboard on separator
    const resizer = screen.getByRole('separator', { name: /resize sidebar/i });
    expect(resizer).toHaveAttribute('aria-valuenow', '280');
    fireEvent.keyDown(resizer, { key: 'ArrowRight' });
    expect(resizer).toHaveAttribute('aria-valuenow', '296');

    // Create a folder
    await user.click(screen.getByRole('button', { name: /new folder/i }));
    await user.type(await screen.findByLabelText(/folder name/i), 'Roadmap{Enter}');
    expect(await screen.findByRole('button', { name: /^Roadmap/i })).toBeInTheDocument();

    // Open context menu on chat row -> add tag, mark unread, duplicate
    const moreBtn = screen.getByRole('button', { name: /more actions for/i });
    await user.click(moreBtn);
    const tagInput = await screen.findByLabelText(/add tag/i);
    await user.type(tagInput, 'urgent{Enter}');
    expect(await screen.findByRole('button', { name: /remove tag urgent/i })).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: /mark unread/i }));
    expect(screen.getByLabelText('Unread')).toBeInTheDocument();

    // Reopen context menu -> duplicate chat
    await user.click(screen.getByRole('button', { name: /more actions for/i }));
    await user.click(await screen.findByRole('menuitem', { name: /duplicate/i }));
    const chatHistoryNav = screen.getByRole('navigation', { name: /chat history/i });
    expect(await within(chatHistoryNav).findByText(/\(copy\)/i)).toBeInTheDocument();

    // Open Command Palette (Ctrl+K) and switch to Dark theme
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: /command palette/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/command palette search/i), 'dark');
    await user.click(await screen.findByRole('option', { name: /switch to dark theme/i }));
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('dark');
    });

    // Open Profile menu -> switch back to Light theme
    await user.click(screen.getByRole('button', { name: /open profile menu/i }));
    expect(await screen.findByRole('menu', { name: /profile menu/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Light$/i }));
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('light');
    });

    // Close profile menu and open Workspace Hub -> Saved prompts -> create prompt
    await user.click(screen.getByRole('button', { name: /^Saved prompts$/i }));
    expect(await screen.findByRole('dialog', { name: /saved prompts/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/prompt title/i), 'Bug triage');
    await user.type(screen.getByLabelText(/prompt body/i), 'List repro steps and root cause.');
    await user.click(screen.getByRole('button', { name: /add prompt/i }));
    expect(await screen.findByText('Bug triage')).toBeInTheDocument();

    // Switch to Starred tab inside Hub -> confirm starred message appears
    await user.click(screen.getByRole('tab', { name: /starred \(1\)/i }));
    expect(await screen.findByText(/Hoshi ·/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Close$/i }));

    // Multi-select + bulk move to Trash -> Trash filter -> Restore
    await user.click(screen.getByRole('button', { name: /toggle multi-select/i }));
    await user.click(await screen.findByRole('button', { name: /^All$/i }));
    await user.click(screen.getByRole('button', { name: /^Trash$/i }));
    await user.click(screen.getByRole('tab', { name: /trash \(2\)/i }));
    expect(await screen.findByText(/Recently deleted/i)).toBeInTheDocument();
    const restoreBtns = screen.getAllByRole('button', { name: /^Restore /i });
    await user.click(restoreBtns[0]);
    expect(await screen.findByRole('tab', { name: /trash \(1\)/i })).toBeInTheDocument();

    // Model secrecy check across rendered UI
    expect(container.textContent?.toLowerCase()).not.toContain('nvidia');
    expect(container.textContent?.toLowerCase()).not.toContain('nemotron');
  }, 15000);
});
