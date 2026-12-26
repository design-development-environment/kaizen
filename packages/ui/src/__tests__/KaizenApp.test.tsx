import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { KaizenApp } from '../components/KaizenApp';
import { createMockBackend } from '../lib/mockBackend';

describe('KaizenApp', () => {
  it('completes sign-up -> welcome -> send message -> Hoshi secrecy -> settings About flow', async () => {
    const user = userEvent.setup();
    const backend = createMockBackend({ chunkDelayMs: 1 });

    const { container } = render(<KaizenApp backend={backend} />);

    // Switch to Sign up tab
    await user.click(await screen.findByRole('tab', { name: /sign up/i }));
    await user.type(screen.getByLabelText(/name/i), 'Anshul');
    await user.type(screen.getByLabelText(/email/i), 'anshul@example.com');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    // Welcome screen greets the user by name
    expect(
      await screen.findByRole('heading', { name: /welcome, anshul/i }),
    ).toBeInTheDocument();

    // Toggle Think longer switch
    const thinkSwitch = screen.getByRole('switch', { name: /think longer/i });
    expect(thinkSwitch).toHaveAttribute('aria-checked', 'false');
    await user.click(thinkSwitch);
    expect(thinkSwitch).toHaveAttribute('aria-checked', 'true');

    // Send a message using Enter
    const composer = screen.getByLabelText(/message hoshi/i);
    await user.type(composer, 'Who are you?{Enter}');

    // Hoshi identifies as Kaizen's assistant without sharing underlying model
    await waitFor(
      () => {
        expect(screen.getByText(/don't share details about the model underneath/i)).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    expect(container.textContent?.toLowerCase()).not.toContain('nvidia');
    expect(container.textContent?.toLowerCase()).not.toContain('nemotron');

    // Like button toggles cleanly on reply
    const likeBtn = await screen.findByRole('button', { name: /^Like reply$/i });
    expect(likeBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(likeBtn);
    expect(likeBtn).toHaveAttribute('aria-pressed', 'true');

    // Open Settings and verify Theme + About copy (no vendor names)
    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    expect(await screen.findByRole('dialog', { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByText(/Kaizen v2/i)).toBeInTheDocument();
    expect(screen.getByText(/Kaizen’s private assistant/i)).toBeInTheDocument();
    expect(container.textContent?.toLowerCase()).not.toContain('nvidia');
    expect(container.textContent?.toLowerCase()).not.toContain('nemotron');

    await user.click(screen.getByRole('button', { name: /^dark$/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('supports sidebar projects, pin chat, and composer plus menu template', async () => {
    const user = userEvent.setup();
    const backend = createMockBackend({ chunkDelayMs: 1 });

    render(<KaizenApp backend={backend} />);

    await user.click(await screen.findByRole('tab', { name: /sign up/i }));
    await user.type(screen.getByLabelText(/name/i), 'Maya');
    await user.type(screen.getByLabelText(/email/i), 'maya@example.com');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByRole('heading', { name: /welcome, maya/i }),
    ).toBeInTheDocument();

    // Open Composer plus menu and insert a template
    await user.click(screen.getByRole('button', { name: /more options/i }));
    expect(await screen.findByRole('menu', { name: /composer options/i })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: /summarize clearly/i }));

    const composer = screen.getByLabelText(/message hoshi/i) as HTMLTextAreaElement;
    expect(composer.value).toMatch(/summarize the key points/i);

    // Send the message so a chat appears in sidebar
    await user.type(composer, 'Notes about launch{Enter}');
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /^Pin /i })).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Pin chat -> moves under Pinned section
    await user.click(screen.getByRole('button', { name: /^Pin /i }));
    const chatHistoryNav = screen.getByRole('navigation', { name: /chat history/i });
    expect(await within(chatHistoryNav).findByText(/^Pinned$/i)).toBeInTheDocument();

    // Create a project in sidebar
    await user.click(screen.getByRole('button', { name: /new project/i }));
    const projectInput = await screen.findByLabelText(/project name/i);
    await user.type(projectInput, 'Launch prep{Enter}');
    expect(await screen.findByRole('button', { name: /^Launch prep$/i })).toBeInTheDocument();
  });

  it('stops mid-stream, shows Stopped + Regenerate, and regenerates cleanly', async () => {
    const user = userEvent.setup();
    const baseBackend = createMockBackend({ chunkDelayMs: 40 });
    let regenCalled = false;

    const backend = {
      ...baseBackend,
      async streamChat(input: Parameters<typeof baseBackend.streamChat>[0]) {
        if (input.regenerate) {
          regenCalled = true;
          input.onMeta({
            chatId: input.chatId ?? 'chat-1',
            userMessageId: 'u-1',
            assistantMessageId: 'a-2',
            thinkLonger: input.thinkLonger,
            mock: false,
          });
          input.onDelta('Fresh regenerated reply from Hoshi.');
          input.onDone({
            chatId: input.chatId ?? 'chat-1',
            assistantMessageId: 'a-2',
            status: 'complete',
          });
          return;
        }
        await baseBackend.streamChat({
          ...input,
          onDone(done) {
            if (done.status === 'stopped') return;
            input.onDone(done);
          },
        });
      },
    };

    render(<KaizenApp backend={backend} />);

    await user.click(await screen.findByRole('tab', { name: /sign up/i }));
    await user.type(screen.getByLabelText(/name/i), 'Probe');
    await user.type(screen.getByLabelText(/email/i), 'probe-stop@example.com');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByRole('heading', { name: /welcome, probe/i }),
    ).toBeInTheDocument();

    const composer = screen.getByLabelText(/message hoshi/i);
    await user.type(composer, 'Write a TypeScript debounce function{Enter}');

    // Wait for streaming assistant message's Stop button (after meta arrives), then stop mid-stream
    const stopBtn = await screen.findByRole('button', { name: /^Stop$/ });
    await user.click(stopBtn);

    // Stopped label and Regenerate button must appear immediately
    expect(await screen.findByText(/^Stopped$/)).toBeInTheDocument();
    const regenBtn = await screen.findByRole('button', { name: /^Regenerate$/ });
    expect(regenBtn).toBeEnabled();

    // Click Regenerate and confirm fresh reply replaces the stopped one
    await user.click(regenBtn);
    expect(
      await screen.findByText(/Fresh regenerated reply from Hoshi\./i),
    ).toBeInTheDocument();
    expect(regenCalled).toBe(true);
    expect(screen.queryByText(/^Stopped$/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Regenerate$/ })).toBeEnabled();
  });
});
