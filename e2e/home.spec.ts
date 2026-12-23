import { test, expect, createRoom, enterName, me, roomCodeOf, card, expectParticipantCount } from './support/fixtures';

test.describe('home page', () => {
  test('creates a room and makes the creator the host', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    await expect(me(host)).toContainText('Host');
    await expect(host.getByRole('button', { name: 'Room Settings' })).toBeVisible();
  });

  test('joins an existing room by code', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);

    const guest = await newPlayer();
    await guest.goto('/');
    await guest.getByLabel('Room code').fill(code.toLowerCase());
    await guest.getByRole('button', { name: 'Join Room' }).click();
    await guest.waitForURL(`/room/${code}`);
    await enterName(guest, 'Guesty');
    await expect(me(guest)).toContainText('Guesty');
    await expectParticipantCount(host, 2);
  });

  test('joins straight away with a name, using a pasted invite link', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);

    const guest = await newPlayer();
    await guest.goto('/');
    await guest.getByLabel('Your name').fill('Guesty');
    await guest.getByLabel('Room code').fill(host.url());
    await expect(guest.getByLabel('Room code')).toHaveValue(code);
    await guest.getByRole('button', { name: 'Join Room' }).click();
    await expect(me(guest)).toContainText('Guesty');
  });

  test('needs a name, and a long enough password if there is one, to create a room', async ({ newPlayer }) => {
    const page = await newPlayer();
    await page.goto('/');
    const create = page.getByRole('button', { name: 'Create Room', exact: true });
    await create.click();
    await expect(page.getByText('Please enter your name')).toBeVisible();

    await page.getByLabel('Your name').fill('Hosty');
    await page.getByRole('button', { name: 'Add a password' }).click();
    const password = page.getByLabel('Room password');
    await password.fill('short');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await password.press('Enter');
    await expect(page.getByText('Password must be at least 6 characters')).toBeVisible();

    await password.fill('hunter2');
    await password.press('Enter');
    await page.waitForURL(/\/room\/[A-Z0-9]{6}$/);
    await expect(me(page)).toContainText('Host');
    await page.getByTitle('Invite — show QR code and link').click();
    await expect(page.getByText('Guests also need the room password.')).toBeVisible();
  });

  test('reports an unknown room code', async ({ newPlayer }) => {
    const page = await newPlayer();
    await page.goto('/');
    await page.getByLabel('Room code').fill('ZZZZZZ');
    await page.getByRole('button', { name: 'Join Room' }).click();
    await expect(page.getByText('Room not found. Please check the code and try again.')).toBeVisible();
    await expect(page).toHaveURL('/');
  });

  test('asks for the password of a protected room once, and carries the name over', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host, { password: 'hunter2' });

    const guest = await newPlayer();
    await guest.goto('/');
    await guest.getByLabel('Your name').fill('Guesty');
    await guest.getByLabel('Room code').fill(code);
    await guest.getByRole('button', { name: 'Join Room' }).click();
    await expect(guest.getByPlaceholder('Your name')).toHaveValue('Guesty');
    await expect(guest.getByRole('alert').filter({ hasText: 'password' })).toHaveCount(0);
    await guest.getByPlaceholder('Room password').fill('hunter2');
    await guest.getByRole('button', { name: 'Join Room' }).click();
    await expect(me(guest)).toContainText('Guesty');
  });

  test('a template sets the scale and settings', async ({ newPlayer }) => {
    const host = await newPlayer();
    await host.goto('/');
    await host.getByLabel('Your name').fill('Hosty');
    await host.getByRole('button', { name: 'Bug Triage' }).click();
    await expect(host.getByText('T-Shirt Sizes · host reveals · anonymous voting')).toBeVisible();
    await host.getByRole('button', { name: 'Create Room', exact: true }).click();
    await host.waitForURL(/\/room\/[A-Z0-9]{6}$/);

    // T-shirt sizes and anonymous voting
    await expect(card(host, 'XL')).toBeVisible();
    await expect(card(host, 13)).toHaveCount(0);
    await expect(host.getByText('Anonymous voting is active')).toBeVisible();
    expect(roomCodeOf(host)).toHaveLength(6);
  });
});

test('home page fits on one screen without scrolling', async ({ newPlayer }) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 780 }]) {
    const page = await newPlayer({ viewport });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Create Room', exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    expect(overflow, `page overflows by ${overflow}px at ${viewport.width}x${viewport.height}`).toBeLessThanOrEqual(0);
  }
});

test('an unknown room link shows an error', async ({ newPlayer }) => {
  const page = await newPlayer();
  await page.goto('/room/ZZZZZZ');
  await expect(page.getByText('Room not found')).toBeVisible();
});
