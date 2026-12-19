import { Route } from '../types/music';

export interface ResolvedLink {
  route?: Route;
  songId?: number;
}

/**
 * Resolves pasted URLs / kumone:// links into in-app routes or playable song IDs.
 */
export function resolveMusicLink(input: string): ResolvedLink | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Accept kumone://song/123, kumone://playlist/123, kumone://album/123, kumone://artist/123, kumone://radio/123
  const custom = trimmed.match(/^kumone:\/\/(song|playlist|album|artist|radio)\/(\d+)/i);
  if (custom) {
    const kind = custom[1].toLowerCase();
    const id = Number(custom[2]);
    if (kind === 'song') return { songId: id };
    if (kind === 'playlist') return { route: { page: 'playlist', id } };
    if (kind === 'album') return { route: { page: 'album', id } };
    if (kind === 'artist') return { route: { page: 'artist', id } };
    if (kind === 'radio') return { route: { page: 'radio', id } };
  }

  // Standard web URL patterns: /song?id=123, /#/playlist?id=123, /djradio?id=123, /album?id=123, /artist?id=123
  const m = trimmed.match(/https?:\/\/[^/\s]+(?:\/#)?\/(song|playlist|album|artist|djradio|radio)\?[^\s]*\bid=(\d+)/i);
  if (m) {
    const kind = m[1].toLowerCase();
    const id = Number(m[2]);
    if (kind === 'song') return { songId: id };
    if (kind === 'playlist') return { route: { page: 'playlist', id } };
    if (kind === 'album') return { route: { page: 'album', id } };
    if (kind === 'artist') return { route: { page: 'artist', id } };
    if (kind === 'djradio' || kind === 'radio') return { route: { page: 'radio', id } };
  }

  return null;
}
