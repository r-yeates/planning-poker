interface Round {
  votes: Record<string, unknown>;
  voterNames?: Record<string, string>;
}

/**
 * The round history without this person's votes and name, or null if they aren't in it.
 * Rounds voted on anonymously are keyed by index, so there is nothing in them to find.
 */
export function withoutVoter<T extends Round>(history: T[] | undefined, uid: string): T[] | null {
  const mentions = (round: Round) => Object.hasOwn(round.votes, uid) || Object.hasOwn(round.voterNames ?? {}, uid);
  if (!history?.some(mentions)) return null;
  const omit = <V>(record: Record<string, V>) => Object.fromEntries(Object.entries(record).filter(([id]) => id !== uid));
  return history.map((round) =>
    mentions(round)
      ? { ...round, votes: omit(round.votes), ...(round.voterNames ? { voterNames: omit(round.voterNames) } : {}) }
      : round
  );
}
