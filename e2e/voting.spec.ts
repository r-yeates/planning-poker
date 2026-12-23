import type { Page } from '@playwright/test';
import { test, expect, startRoom, vote, reveal, card, participant, me, setSetting, confirmDialog } from './support/fixtures';

test.describe('voting', () => {
  test('votes stay hidden until the host reveals them', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);

    await vote(guest, 13);
    await expect(participant(host, 'Guesty')).toContainText('✓ Voted');
    await expect(participant(host, 'Guesty')).not.toContainText('13');
    await expect(participant(guest, 'Hosty')).toContainText('Waiting...');
    await expect(host.getByText('1 of 2 voted')).toBeVisible();

    await vote(host, 3);
    await reveal(host);
    await expect(participant(host, 'Guesty')).toContainText('13');
    await expect(participant(guest, 'Hosty')).toContainText('3');
  });

  test('your own vote shows at once, and is taken back if it cannot be saved', async ({ newPlayer }) => {
    const { guest } = await startRoom(newPlayer);
    let failVote = () => {};
    const held = new Promise<void>((resolve) => (failVote = resolve));
    await guest.route('**/api/room', async (route) => {
      if (route.request().postDataJSON()?.action !== 'vote') return route.continue();
      await held;
      await route.abort();
    });

    await card(guest, 5).click();
    await expect(me(guest)).toContainText('✓ Voted'); // the request is still waiting
    failVote();
    await expect(me(guest)).toContainText('Waiting...');
  });

  test('a voter can change their vote before the reveal', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await vote(guest, 3);
    // Rapid changes without waiting: the last click must win
    await card(guest, 13).click();
    await card(guest, 2).click();
    await vote(guest, 21);
    await vote(host, 21);
    await reveal(host);
    await expect(participant(host, 'Guesty')).toContainText('21');
    await expect(host.getByText('Perfect agreement')).toBeVisible();
    await expect(host.getByText('Suggested: 21pt')).toBeVisible();
  });

  test('voting is closed after the reveal', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await vote(guest, 5);
    await vote(host, 5);
    await reveal(host);

    // The results replace the cards, so there is nothing left to click
    await expect(guest.getByRole('heading', { name: 'Vote Distribution' })).toBeVisible();
    await expect(card(guest, 8)).toHaveCount(0);
    await guest.keyboard.press('6'); // the shortcut for 8 is ignored too
    await expect(participant(host, 'Guesty')).toContainText('5');
    await expect(participant(host, 'Guesty')).not.toContainText('8');
  });

  test('shows statistics after the reveal', async ({ newPlayer }) => {
    const { host, guests } = await startRoom(newPlayer, ['Ana', 'Bo']);
    await vote(host, 2);
    await vote(guests[0], 3);
    await vote(guests[1], 8);
    await reveal(host);

    await expect(host.getByText('3 votes')).toBeVisible();
    await expect(host.getByText('Some disagreement')).toBeVisible(); // 2 of 3 on neighbouring cards
    await expect(host.getByText('Suggested: 3pt')).toBeVisible(); // no favourite, so the middle card
    // Each card lists who voted for it
    await expect(host.getByRole('listitem', { name: '2pt: 1 vote, 33%, you' })).toBeVisible();
    await expect(host.getByRole('listitem', { name: '8pt: 1 vote, 33%, Bo' })).toBeVisible();
    // Empty cards inside the range are shown so the gap is visible
    await expect(host.getByRole('listitem', { name: /^5pt: 0 votes/ })).toBeVisible();

  });

  test('"?" and coffee votes are reported but not averaged', async ({ newPlayer }) => {
    const { host, guests } = await startRoom(newPlayer, ['Ana', 'Bo']);
    await vote(host, 5);
    await vote(guests[0], '?');
    await vote(guests[1], '☕');
    await reveal(host);

    await expect(host.getByText('3 votes · 1 estimate')).toBeVisible();
    await expect(host.getByText('Suggested: 5pt')).toBeVisible();
    await expect(host.getByRole('listitem', { name: /^\?: 1 vote/ })).toBeVisible();
    await expect(host.getByRole('listitem', { name: /^☕: 1 vote/ })).toBeVisible();
  });

  test('a reveal with nobody estimating suggests nothing', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await vote(host, '?');
    await vote(guest, '?');
    await reveal(host);
    await expect(host.getByRole('listitem', { name: /^\?: 2 votes/ })).toBeVisible();
    await expect(host.getByText(/Suggested:/)).toHaveCount(0);
  });

  test('the host can reveal before everyone has voted', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await vote(host, 8);
    await expect(host.getByText('1 of 2 voted')).toBeVisible();
    await reveal(host);
    await expect(participant(host, 'Guesty')).toContainText('No vote');
    await expect(guest.getByRole('heading', { name: 'Vote Distribution' })).toBeVisible();
  });

  test('only the host sees the reveal and new-round controls', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await expect(host.getByRole('button', { name: 'Reveal Votes' })).toBeVisible();
    await expect(guest.getByRole('button', { name: /reveal/i })).toHaveCount(0);

    await vote(host, 1);
    await vote(guest, 1);
    await reveal(host);
    await expect(host.getByRole('button', { name: 'New Round' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'New Round' })).toHaveCount(0);
  });

  test('moving on from an unrevealed round asks first', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await vote(guest, 3);

    // "N" starts a new round; with unrevealed votes it must confirm
    await host.keyboard.press('n');
    await confirmDialog(host, 'Cancel');
    await expect(host.getByText('1 of 2 voted')).toBeVisible();

    await host.keyboard.press('n');
    await confirmDialog(host, 'Discard and continue');
    await expect(host.getByText('0 of 2 voted')).toBeVisible();
    await expect(me(guest)).toContainText('Waiting...');
  });
});

test.describe('nudging', () => {
  test('the host nudges only the people who still have to vote', async ({ newPlayer }) => {
    const { host, guests } = await startRoom(newPlayer, ['Ana', 'Bo']);
    const [ana, bo] = guests;
    await expect(ana.getByRole('button', { name: /^Nudge/ })).toHaveCount(0);
    await vote(ana, 5);

    await host.getByRole('button', { name: 'Nudge 1 person' }).click();
    await expect(host.getByRole('button', { name: 'Nudge sent' })).toBeDisabled();

    await expect(bo.getByText('Your vote is needed')).toBeVisible();
    await expect(bo).toHaveTitle(/Your vote is needed/);
    await expect(ana.getByText('Your vote is needed')).toHaveCount(0);
    await expect(host.getByText('Your vote is needed')).toHaveCount(0);

    // Voting answers the nudge
    await vote(bo, 3);
    await expect(bo.getByText('Your vote is needed')).toHaveCount(0);
    await expect(bo).not.toHaveTitle(/Your vote is needed/);
    await expect(host.getByRole('button', { name: /^Nudge/ })).toHaveCount(0);
  });

  test('a host’s nudge reaches a co-host', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await participant(host, 'Guesty').getByRole('button', { name: 'Make Co-host' }).click();
    await expect(me(guest)).toContainText('Co-host');

    await host.getByRole('button', { name: 'Nudge 1 person' }).click();
    await expect(guest.getByText('Your vote is needed')).toBeVisible();
    await expect(host.getByText('Your vote is needed')).toHaveCount(0);
  });

  test('a co-host’s nudge reaches the host but not themselves', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await participant(host, 'Guesty').getByRole('button', { name: 'Make Co-host' }).click();

    await guest.getByRole('button', { name: 'Nudge 1 person' }).click();
    await expect(host.getByText('Your vote is needed')).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Nudge sent' })).toBeDisabled();
    await expect(guest.getByText('Your vote is needed')).toHaveCount(0);
  });
});

test.describe('spectators', () => {
  test('cannot vote and do not hold up the round', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);

    const toggle = guest.getByRole('button', { name: 'Voting', exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(guest.getByRole('button', { name: 'Spectating', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(guest.getByText(/in spectator mode/)).toBeVisible();
    await expect(card(guest, 5)).toHaveCount(0);
    await expect(participant(host, 'Guesty')).toContainText('Spectator');

    // Only the host counts now
    await expect(host.getByText('0 of 1 voted')).toBeVisible();
    await vote(host, 5);
    await expect(host.getByText('Everyone has voted! Click to reveal.')).toBeVisible();
  });

  test('switching to spectator withdraws an unrevealed vote', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await vote(guest, 8);
    await expect(host.getByText('1 of 2 voted')).toBeVisible();
    await guest.getByRole('button', { name: 'Voting', exact: true }).click();
    await expect(host.getByText('0 of 1 voted')).toBeVisible();

    // And back again
    await guest.getByRole('button', { name: 'Spectating', exact: true }).click();
    await expect(card(guest, 8)).toBeVisible();
    await expect(host.getByText('0 of 2 voted')).toBeVisible();
  });

  test('switching shows before the server answers, and is undone if it fails', async ({ newPlayer }) => {
    const { guest } = await startRoom(newPlayer);
    let answer = () => {};
    const held = new Promise<void>((resolve) => { answer = resolve; });
    await guest.route('**/api/room', async (route) => {
      if (route.request().postDataJSON().action !== 'toggleRole') return route.continue();
      await held;
      await route.fulfill({ status: 500, json: { error: 'Could not switch' } });
    });

    await guest.getByRole('button', { name: 'Voting', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Spectating', exact: true })).toBeVisible();
    await expect(guest.getByText(/in spectator mode/)).toBeVisible();

    answer();
    await expect(guest.getByRole('button', { name: 'Voting', exact: true })).toBeVisible();
    await expect(card(guest, 5)).toBeVisible();
  });
});

test.describe('staggered reveal', () => {
  /** Reveals, and returns each different state of the page on the way: who has turned over, and whether the results are up. */
  async function recordReveal(host: Page) {
    await host.evaluate(() => {
      const seen: string[] = [];
      const record = () => {
        const cards = [...document.querySelectorAll('[data-testid="participant-card"]')];
        const flipped = cards.filter((c) => /Voted \d/.test(c.textContent ?? '')).length;
        const inOrder = cards.slice(0, flipped).every((c) => /Voted \d/.test(c.textContent ?? ''));
        const results = document.body.textContent?.includes('Suggested:') ? ' + results' : '';
        const state = `${flipped}${inOrder ? '' : ' out of order'}${results}`;
        if (seen[seen.length - 1] !== state) seen.push(state);
      };
      record();
      new MutationObserver(record).observe(document.body, { subtree: true, childList: true, characterData: true });
      (window as unknown as { seen: string[] }).seen = seen;
    });
    await reveal(host);
    await expect(host.getByText('Suggested: 3pt')).toBeVisible();
    return host.evaluate(() => (window as unknown as { seen: string[] }).seen);
  }

  async function votedRoom(newPlayer: Parameters<typeof startRoom>[0]) {
    const { host, guests } = await startRoom(newPlayer, ['Ana', 'Bo']);
    await vote(host, 2);
    await vote(guests[0], 3);
    await vote(guests[1], 8);
    await expect(host.getByText('Everyone has voted! Click to reveal.')).toBeVisible();
    return host;
  }

  test('cards turn over one by one, then the results appear', async ({ newPlayer }) => {
    const host = await votedRoom(newPlayer);
    expect(await recordReveal(host)).toEqual(['0', '1', '2', '3', '3 + results']);
  });

  test('reduced motion shows everything at once', async ({ newPlayer }) => {
    const host = await votedRoom(newPlayer);
    await host.emulateMedia({ reducedMotion: 'reduce' });
    expect(await recordReveal(host)).toEqual(['0', '3 + results']);
  });
});

test.describe('auto-reveal', () => {
  test('reveals once every voter has voted', async ({ newPlayer }) => {
    const { host, guest } = await startRoom(newPlayer);
    await setSetting(host, 'Auto-reveal votes', true);

    await vote(host, 3);
    await vote(guest, 5);
    await expect(guest.getByRole('heading', { name: 'Vote Distribution' })).toBeVisible();
    await expect(host.getByRole('heading', { name: 'Vote Distribution' })).toBeVisible();
  });

  test('does not reveal while someone is still voting', async ({ newPlayer }) => {
    const { host } = await startRoom(newPlayer);
    await setSetting(host, 'Auto-reveal votes', true);
    await vote(host, 3);
    // Longer than the client's reveal jitter (1–2.5s)
    await host.waitForTimeout(3_500);
    await expect(host.getByRole('heading', { name: 'Vote Distribution' })).toBeHidden();
  });
});
