import { test, expect, startRoom, createRoom, vote, reveal, card, participant, me, openTab } from './support/fixtures';

test.describe('chat', () => {
  test('messages reach the other participants', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await openTab(host, 'Chat');
    await openTab(guest, 'Chat');
    const hostInput = host.getByPlaceholder('Type a message...').filter({ visible: true });
    await expect(guest.getByText('No messages yet. Start the conversation!').filter({ visible: true })).toBeVisible();

    await hostInput.fill('Is this a 5 or an 8?');
    await hostInput.press('Enter');
    await expect(hostInput).toHaveValue('');

    await expect(guest.getByText('Is this a 5 or an 8?').filter({ visible: true })).toBeVisible();
    await expect(guest.getByText(/^Hosty · /).filter({ visible: true })).toBeVisible();
    await expect(host.getByText(/^You · /).filter({ visible: true })).toBeVisible();

    const guestInput = guest.getByPlaceholder('Type a message...').filter({ visible: true });
    await guestInput.fill('Definitely an 8');
    await guest.getByRole('button', { name: 'Send message' }).filter({ visible: true }).click();
    await expect(host.getByText('Definitely an 8').filter({ visible: true })).toBeVisible();
  });

  test('typing in chat does not trigger keyboard shortcuts', async ({ newPlayer }) => {
    const { host } = await startRoom(newPlayer);
    await openTab(host, 'Chat');
    const input = host.getByPlaceholder('Type a message...').filter({ visible: true });
    await input.fill('');
    await input.pressSequentially('5 hrs');
    await expect(me(host)).toContainText('Waiting...');
    await expect(host.getByRole('heading', { name: 'Keyboard Shortcuts' })).toHaveCount(0);
  });

  test('new messages still arrive, and count as unread, once the room has more than 100', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const documents = 'projects/demo-sprintro/databases/(default)/documents';
    const start = Date.now() - 200_000;
    // "owner" is the emulator's admin token, which skips the security rules
    const seeded = await request.post(`http://127.0.0.1:8080/v1/${documents}:commit`, {
      headers: { Authorization: 'Bearer owner' },
      data: {
        writes: Array.from({ length: 105 }, (_, i) => ({
          update: {
            name: `${documents}/rooms/${code}/messages/seed-${i}`,
            fields: {
              userId: { stringValue: 'seed' },
              name: { stringValue: 'Seed' },
              text: { stringValue: `seed message ${i}` },
              timestamp: { integerValue: String(start + i * 1000) },
            },
          },
        })),
      },
    });
    expect(seeded.ok()).toBe(true);

    // Read everything, then go back to People so the next message is unread
    await openTab(host, 'Chat');
    await expect(host.getByText('seed message 104', { exact: true })).toBeVisible();
    await openTab(host, 'People');

    await openTab(guest, 'Chat');
    const input = guest.getByPlaceholder('Type a message...');
    await input.fill('number 106');
    await input.press('Enter');

    await expect(host.getByRole('tab', { name: /^Chat/ })).toHaveText('Chat(1)');
    await openTab(host, 'Chat');
    await expect(host.getByText('number 106')).toBeVisible();
  });
});

test.describe('sharing', () => {
  test('the invite modal shows the code, link and QR code and copies the link', async ({ newPlayer }) => {
    const host = await newPlayer({ permissions: ['clipboard-read', 'clipboard-write'] });
    const code = await createRoom(host);

    await host.getByTitle('Invite — show QR code and link').click();
    await expect(host.getByRole('heading', { name: 'Invite to Room' })).toBeVisible();
    const link = `${new URL(host.url()).origin}/room/${code}`;
    await expect(host.getByText(link)).toBeVisible();
    await expect(host.locator('svg[height="180"]')).toBeVisible(); // the QR code

    await host.getByRole('button', { name: 'Copy Link' }).click();
    await expect(host.getByRole('button', { name: 'Copied!' })).toBeVisible();
    expect(await host.evaluate(() => navigator.clipboard.readText())).toBe(link);

    await host.getByRole('button', { name: 'Close' }).click();
    await expect(host.getByRole('heading', { name: 'Invite to Room' })).toBeHidden();
  });
});

test.describe('timer', () => {
  test('the host starts, extends and stops a timer everyone can see', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await expect(guest.getByRole('button', { name: 'Timer', exact: true })).toHaveCount(0);

    await host.getByRole('button', { name: 'Timer', exact: true }).click();
    await host.getByRole('button', { name: '2m', exact: true }).click();
    await host.getByRole('button', { name: 'Start', exact: true }).click();

    const guestTimer = guest.getByTitle(/^Timer: \d+:\d\d remaining$/);
    await expect(guestTimer).toHaveText(/^[12]:\d\d$/);

    await host.getByTitle('Timer running - click for options').click();
    await host.getByRole('button', { name: '+1 min' }).click();
    await expect(guestTimer).toHaveText(/^(2:[1-5]\d|3:00)$/);

    await host.getByTitle('Timer running - click for options').click();
    await host.getByRole('button', { name: 'Stop Timer' }).click();
    await expect(guestTimer).toHaveCount(0);
    await expect(host.getByRole('button', { name: 'Timer', exact: true })).toBeVisible();
  });
});

test.describe('keyboard shortcuts', () => {
  test('number keys vote, R reveals and H shows help', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);

    await guest.keyboard.press('6'); // sixth Fibonacci card: 8
    await expect(me(guest)).toContainText('✓ Voted');
    await host.keyboard.press('4'); // 3
    await expect(host.getByText('Everyone has voted! Click to reveal.')).toBeVisible();

    await guest.keyboard.press('r'); // host-only, ignored for guests
    await expect(guest.getByRole('heading', { name: 'Vote Distribution' })).toBeHidden();

    await host.keyboard.press('r');
    await expect(participant(host, 'Guesty')).toContainText('8');
    await expect(participant(guest, 'Hosty')).toContainText('3');

    await guest.keyboard.press('h');
    await expect(guest.getByRole('heading', { name: 'Keyboard Shortcuts' })).toBeVisible();
    await expect(guest.getByText('Admin Only')).toHaveCount(0);
    await guest.keyboard.press('Escape');
    await expect(guest.getByRole('heading', { name: 'Keyboard Shortcuts' })).toBeHidden();

    await host.keyboard.press('h');
    await expect(host.getByText('Admin Only')).toBeVisible();
  });

  test('browser shortcuts and open dialogs do not trigger room shortcuts', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await vote(host, 3);
    const results = host.getByRole('heading', { name: 'Vote Distribution' });
    const press = (key: string, modifier: 'metaKey' | 'ctrlKey') =>
      host.evaluate(([k, m]) => {
        const event = new KeyboardEvent('keydown', { key: k, [m]: true, bubbles: true, cancelable: true });
        document.body.dispatchEvent(event);
        return event.defaultPrevented;
      }, [key, modifier]);

    // Dispatched rather than pressed, so the browser doesn't really reload or save
    for (const modifier of ['metaKey', 'ctrlKey'] as const) {
      expect(await press('r', modifier)).toBe(false);
      expect(await press('s', modifier)).toBe(false);
    }

    await host.getByTitle('Invite — show QR code and link').click();
    await host.keyboard.press('r');
    await host.keyboard.press('s');
    await host.keyboard.press('Escape');
    await expect(host.getByRole('dialog')).toBeHidden();

    // A later vote reaching the host shows any stray action would have landed by now
    await vote(guest, 5);
    await expect(participant(host, 'Guesty')).toContainText('✓ Voted');
    await expect(me(host)).toContainText('✓ Voted');
    await expect(results).toBeHidden();
  });

  test('S toggles spectator mode', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await guest.keyboard.press('s');
    await expect(participant(host, 'Guesty')).toContainText('Spectator');
    await expect(card(guest, 5)).toHaveCount(0);
    await guest.keyboard.press('s');
    await expect(card(guest, 5)).toBeVisible();
  });
});

test('the new-round notice can be dismissed', async ({ newPlayer }) => {
  const { host, guest } = await startRoom(newPlayer);
  await vote(host, 1);
  await vote(guest, 2);
  await reveal(host);
  await host.getByRole('button', { name: 'New Round' }).click();

  const notice = guest.getByRole('status', { name: 'New round started' });
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(notice).toBeHidden();
});
