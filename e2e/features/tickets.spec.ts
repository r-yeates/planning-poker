import { test, expect, startRoom, addBacklog } from '../support/fixtures';
import type { Page } from '@playwright/test';

/** The current ticket above the cards. Its title is also in the backlog list. */
function ticketPanel(page: Page) {
  return page.locator('.panel').filter({ hasText: 'Current Ticket' });
}

/** Rewrites the current ticket. The first one has to come from the backlog. */
async function editTicket(host: Page, text: string) {
  await host.getByRole('button', { name: 'Edit' }).click();
  await host.getByLabel('Paste a Jira, GitHub or Linear link, or type a title').fill(text);
  await host.getByRole('button', { name: 'Save', exact: true }).click();
}

test.describe('current ticket', () => {
  test('the host sets a ticket and everyone sees it', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    // Nothing to show anyone, the host included, until there is a ticket
    await expect(host.getByText('Current Ticket')).toHaveCount(0);
    await expect(guest.getByText('Current Ticket')).toHaveCount(0);

    await addBacklog(host, ['ABC-123 Add password reset']);
    await expect(host.getByText('Current Ticket')).toBeVisible();
    await expect(ticketPanel(guest).getByText('Add password reset')).toBeVisible();
    await expect(ticketPanel(guest).getByText('ABC-123', { exact: true })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  });

  test('a pasted link is recognised and opens in a new tab', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await addBacklog(host, ['First title']);
    await host.getByRole('button', { name: 'Edit' }).click();
    await host.getByLabel('Paste a Jira, GitHub or Linear link, or type a title').fill('https://acme.atlassian.net/browse/ABC-9 Fix login');
    // Live preview before saving
    await expect(host.getByText('Jira', { exact: true })).toBeVisible();
    await host.getByRole('button', { name: 'Save', exact: true }).click();

    const link = ticketPanel(guest).getByRole('link', { name: 'Open ticket in a new tab' });
    await expect(link).toHaveAttribute('href', 'https://acme.atlassian.net/browse/ABC-9');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    await expect(ticketPanel(guest).getByText('Fix login')).toBeVisible();
  });

  test('the host can edit and clear the ticket', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await addBacklog(host, ['First title']);
    await expect(ticketPanel(guest).getByText('First title')).toBeVisible();

    await editTicket(host, 'Second title');
    await expect(ticketPanel(guest).getByText('Second title')).toBeVisible();

    await host.getByRole('button', { name: 'Edit' }).click();
    await host.getByRole('button', { name: 'Clear' }).click();
    await expect(ticketPanel(guest).getByText('Second title')).toBeHidden();
    await expect(host.getByText('Current Ticket')).toHaveCount(0);
  });

  test('Escape cancels editing', async ({ newPlayer }) => {
    const { host } = await startRoom(newPlayer);
    await addBacklog(host, ['First title']);
    await host.getByRole('button', { name: 'Edit' }).click();
    const input = host.getByLabel('Paste a Jira, GitHub or Linear link, or type a title');
    await input.fill('Never saved');
    await input.press('Escape');
    await expect(input).toBeHidden();
    await expect(host.getByText('Never saved')).toHaveCount(0);
  });
});
