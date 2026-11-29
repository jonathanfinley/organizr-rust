import { fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

import { unsaved } from '../lib/unsaved.svelte';
import Dialog from './Dialog.svelte';

const BODY = createRawSnippet(() => ({ render: () => '<p>A form with only a Save button</p>' }));

describe('Dialog', () => {
  it('closes with the × in its corner, also when its content has no button to close it', async () => {
    const onclose = vi.fn();
    render(Dialog, { title: 'PHP Mailer Settings', onclose, children: BODY });

    await fireEvent.click(await screen.findByRole('button', { name: 'Close the window' }));

    expect(onclose).toHaveBeenCalledOnce();
  });

  it('stays open once when a form in it has unsaved changes, and closes on the next try', async () => {
    const onclose = vi.fn();
    render(Dialog, { title: 'Netdata', onclose, children: BODY });
    const dialog = screen.getByRole('dialog', { hidden: true });
    const form = Symbol('form');
    unsaved.mark(form, dialog.querySelector('p') ?? undefined, true);
    try {
      const close = await screen.findByRole('button', { name: 'Close the window' });
      await fireEvent.click(close);
      expect(onclose).not.toHaveBeenCalled();

      const escape = new Event('cancel', { cancelable: true });
      dialog.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(false);

      unsaved.mark(form, dialog.querySelector('p') ?? undefined, false);
      unsaved.mark(form, dialog.querySelector('p') ?? undefined, true);
      const held = new Event('cancel', { cancelable: true });
      dialog.dispatchEvent(held);
      expect(held.defaultPrevented).toBe(true);
    } finally {
      unsaved.mark(form, undefined, false);
    }
  });

  it('closes at once when the unsaved changes are in a form outside it', async () => {
    const onclose = vi.fn();
    render(Dialog, { title: 'Confirm', onclose, children: BODY });
    const form = Symbol('form');
    unsaved.mark(form, document.createElement('section'), true);
    try {
      await fireEvent.click(await screen.findByRole('button', { name: 'Close the window' }));
      expect(onclose).toHaveBeenCalledOnce();
    } finally {
      unsaved.mark(form, undefined, false);
    }
  });

  it('is narrow unless asked to be wide, like the settings of a plugin in PHP', () => {
    const { unmount } = render(Dialog, { title: 'A', onclose: vi.fn(), children: BODY });
    const narrow = screen.getByRole('dialog', { hidden: true }).firstElementChild;
    expect(narrow?.classList.contains('max-w-2xl')).toBe(true);
    unmount();

    render(Dialog, { title: 'B', onclose: vi.fn(), children: BODY, wide: true });
    const wide = screen.getByRole('dialog', { hidden: true }).firstElementChild;
    expect(wide?.classList.contains('max-w-2xl')).toBe(false);
    expect(wide?.classList.contains('md:w-10/12')).toBe(true);
  });
});
