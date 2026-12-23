// Shades dark enough for white initials to meet WCAG AA
const AVATAR_COLORS = [
  'bg-blue-600', 'bg-green-700', 'bg-purple-600', 'bg-pink-700', 'bg-yellow-700',
  'bg-red-600', 'bg-indigo-600', 'bg-teal-700', 'bg-orange-700', 'bg-cyan-700',
];

/** Used for everyone in anonymous rooms, where a personal colour would give away who is who. */
const ANONYMOUS_AVATAR_COLOR = 'bg-slate-600';

export function getInitials(name: string) {
  if (!name) return '';
  const parts = name.trim().split(' ');
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** A stable colour per participant id. */
export function getAvatarColor(id: string, anonymous = false) {
  if (anonymous) return ANONYMOUS_AVATAR_COLOR;
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

/** Host first, then co-hosts, then alphabetical by name — a stable order that doesn't jump around as people vote. */
export function sortParticipants<T extends { name: string; isHost: boolean; isCoHost?: boolean }>(participants: Record<string, T>): [string, T][] {
  const rank = (p: T) => (p.isHost ? 0 : p.isCoHost ? 1 : 2);
  return Object.entries(participants).sort(([, a], [, b]) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
