import {
  test,
  expect,
  createRoom,
  joinRoom,
  enterName,
  me,
  participant,
  setSetting,
  expectParticipantCount,
} from './support/fixtures';

test.describe('name prompt', () => {
  test('requires a name', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);

    const guest = await newPlayer();
    await guest.goto(`/room/${code}`);
    await expect(guest.getByRole('heading', { name: 'Enter Your Name' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Join Room' })).toBeDisabled();
    await guest.getByPlaceholder('Your name').fill('   ');
    await expect(guest.getByRole('button', { name: 'Join Room' })).toBeDisabled();
  });

  test('collapses whitespace in names', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);
    const guest = await newPlayer();
    await joinRoom(guest, code, '  Ada    Lovelace ');
    await expect(participant(host, 'Ada Lovelace')).toBeVisible();
  });

  test('remembers the name and rejoins on reload', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);
    const guest = await newPlayer();
    await joinRoom(guest, code, 'Guesty');

    const lookups: string[] = [];
    guest.on('request', (r) => {
      if (r.url().endsWith('/api/room') && r.postDataJSON()?.action === 'lookup') lookups.push(r.url());
    });
    await guest.reload();
    await expect(me(guest)).toContainText('Guesty');
    await expect(guest.getByPlaceholder('Your name')).toHaveCount(0);
    expect(lookups, 'connects without asking about the room first').toEqual([]);
    await expectParticipantCount(host, 2);
  });
});

test.describe('returning visitors', () => {
  test('confirm a prefilled name on an invite link, also after leaving', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);
    const guest = await newPlayer();
    await joinRoom(guest, code, 'Guesty');
    await guest.getByTitle('Leave Room').click();
    await guest.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click();
    await guest.waitForURL('/');
    await expect(guest.getByLabel('Your name')).toHaveValue('Guesty');

    await guest.goto(`/room/${code}`);
    await expect(guest.getByText(`room ${code}`)).toBeVisible();
    await expect(guest.getByPlaceholder('Your name')).toHaveValue('Guesty');
    await expectParticipantCount(host, 1);
    await enterName(guest, 'Renamed');
    await expect(participant(host, 'Renamed')).toBeVisible();
  });

  test('are not locked out by a saved name that is too long', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);
    const guest = await newPlayer();
    await guest.goto('/');
    await guest.evaluate(() => localStorage.setItem('userName', 'x'.repeat(60)));
    await guest.goto(`/room/${code}`);
    await expect(guest.getByPlaceholder('Your name')).toHaveValue('x'.repeat(40));
    await guest.getByRole('button', { name: 'Join Room' }).click();
    await expect(me(guest)).toBeVisible();
  });
});

test('joins as a spectator', async ({ newPlayer }) => {
  const host = await newPlayer();
  const code = await createRoom(host);
  const guest = await newPlayer();
  await guest.goto(`/room/${code}`);
  await guest.getByLabel('Join as a spectator').check();
  await enterName(guest, 'Watcher');
  await expect(participant(host, 'Watcher')).toContainText('Spectator');
});

test('a failed join keeps the form and can be retried', async ({ newPlayer }) => {
  const host = await newPlayer();
  const code = await createRoom(host);
  const guest = await newPlayer();
  await guest.goto(`/room/${code}`);
  await expect(guest.getByPlaceholder('Your name')).toBeVisible();
  await guest.route('**/api/room', (route) => route.abort());
  await enterName(guest, 'Guesty');
  await expect(guest.getByRole('alert').filter({ hasText: 'Network error' })).toBeVisible();
  await expect(guest.getByPlaceholder('Your name')).toHaveValue('Guesty');

  await guest.unroute('**/api/room');
  await guest.getByRole('button', { name: 'Join Room' }).click();
  await expect(me(guest)).toContainText('Guesty');
});

test.describe('unreliable connection', () => {
  test('a new room is not reported missing when Firestore is unreachable, and opens once it is back', async ({ newPlayer }) => {
    const host = await newPlayer();
    const listen = /google\.firestore\.v1\.Firestore\/Listen\//;
    await host.route(listen, (route) => route.abort());

    await host.goto('/');
    await host.getByLabel('Your name').fill('Hosty');
    await host.getByRole('button', { name: 'Create Room', exact: true }).click();
    await host.waitForURL(/\/room\/[A-Z0-9]{6}$/);

    // Whichever message comes first must be the connection one
    const message = host.getByText(/Room not found|Having trouble connecting/);
    await expect(message).toHaveText(/Having trouble connecting/, { timeout: 20_000 });

    await host.unroute(listen);
    await expect(me(host)).toBeVisible({ timeout: 30_000 }); // Firestore retries with a growing delay
  });
});

test.describe('password-protected rooms', () => {
  test('the creator joins without the password', async ({ newPlayer }) => {
    const host = await newPlayer();
    await createRoom(host, { password: 'hunter2' });
    await expect(me(host)).toContainText('Host');
  });

  test('rejects a wrong password and accepts the right one', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host, { password: 'hunter2' });

    const guest = await newPlayer();
    await guest.goto(`/room/${code}`);
    await expect(guest.getByRole('heading', { name: 'Enter Name & Password' })).toBeVisible();
    await enterName(guest, 'Guesty', 'wrong');
    // By role, because the Next.js dev overlay repeats logged errors in the page
    await expect(guest.getByRole('alert').filter({ hasText: 'Incorrect password' })).toBeVisible();

    await enterName(guest, 'Guesty', 'hunter2');
    await expect(me(guest)).toContainText('Guesty');
    await expectParticipantCount(host, 2);
  });
});

test.describe('locked rooms', () => {
  test('turn away new participants but keep existing ones', async ({ newPlayer }) => {
    const host = await newPlayer();
    const code = await createRoom(host);
    const guest = await newPlayer();
    await joinRoom(guest, code, 'Guesty');

    // Locked while the form is open: the form stays, with the reason
    const latecomer = await newPlayer();
    await latecomer.goto(`/room/${code}`);
    await expect(latecomer.getByPlaceholder('Your name')).toBeVisible();
    await setSetting(host, 'Lock room', true);
    await enterName(latecomer, 'Late');
    await expect(latecomer.getByRole('alert').filter({ hasText: 'This room is locked' })).toBeVisible();
    await expect(latecomer.getByPlaceholder('Your name')).toHaveValue('Late');

    // Locked already: say so before asking for anything
    await latecomer.reload();
    await expect(latecomer.getByRole('heading', { name: 'Room locked' })).toBeVisible();
    await expect(latecomer.getByPlaceholder('Your name')).toHaveCount(0);

    // An existing participant can still come back
    await guest.reload();
    await expect(me(guest)).toContainText('Guesty');
    await expectParticipantCount(host, 2);

    // Unlocking lets the latecomer in
    await setSetting(host, 'Lock room', false);
    await latecomer.getByRole('button', { name: 'Check again' }).click();
    await enterName(latecomer, 'Late');
    await expectParticipantCount(host, 3);
  });
});
