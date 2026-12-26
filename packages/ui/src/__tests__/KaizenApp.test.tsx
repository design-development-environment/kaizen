import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { KaizenApp } from '../components/KaizenApp';
import { createMockBackend } from '../lib/mockBackend';

describe('KaizenApp', () => {
  it('completes sign-up -> welcome -> send message -> settings About flow', async () => {
    const user = userEvent.setup();
    const backend = createMockBackend({ chunkDelayMs: 1 });

    render(<KaizenApp backend={backend} />);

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

    // Assistant reply streams and displays Hoshi
    await waitFor(
      () => {
        expect(screen.getByText(/built on NVIDIA Nemotron/i)).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Open Settings and verify Theme + About copy
    await user.click(screen.getByRole('button', { name: /^settings$/i }));
    expect(await screen.findByRole('dialog', { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByText(/Built with NVIDIA Nemotron/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^dark$/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
