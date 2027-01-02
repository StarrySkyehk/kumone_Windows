export interface ArtistRef {
  id: number;
  name: string;
}

export interface AlbumRef {
  id: number;
  name: string;
  picUrl?: string | null;
}

export interface TrackPrivilege {
  id: number;
  st?: number;
  fee?: number;
  pl?: number;
  dl?: number;
  maxbr?: number;
  playMaxbr?: number;
  flag?: number;
  cp?: number;
  freeTrialPrivilege?: {
    resConsumable?: boolean;
    userConsumable?: boolean;
  };
}

export interface Track {
  id: number;
  name: string;
  artists: ArtistRef[];
  album: AlbumRef;
  durationMS: number;
  alias: string[];
  transNames: string[];
  fee: number;
  mvID: number;
  trackNo: number;
  disc?: string | null;
  noCopyright: boolean;
  isCloud: boolean;
  embeddedPrivilege?: TrackPrivilege | null;
  programID?: number | null;
  radioID?: number | null;
}

export interface UserProfile {
  userId: number;
  nickname: string;
  avatarUrl?: string | null;
  backgroundUrl?: string | null;
  signature?: string | null;
  vipType: number;
}

export interface PlaylistCreator {
  userId: number;
  nickname: string;
  avatarUrl?: string | null;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  coverURL?: string | null;
  playCount: number;
  trackCount: number;
  updateTime?: number | null;
  copywriter?: string | null;
  creator?: PlaylistCreator | null;
  specialType: number;
  privacy: number;
  subscribed: boolean;
}

export interface PlaylistDetail {
  id: number;
  name: string;
  coverImgUrl?: string | null;
  creator?: PlaylistCreator | null;
  description?: string | null;
  trackCount: number;
  playCount: number;
  subscribedCount: number;
  subscribed: boolean;
  trackIds: { id: number }[];
  tracks: Track[];
  specialType: number;
  updateTime: number;
}

export interface AlbumSummary {
  id: number;
  name: string;
  picUrl?: string | null;
  blurPicUrl?: string | null;
  artist?: ArtistRef | null;
  artists?: ArtistRef[];
  size?: number;
  publishTime?: number;
  subType?: string | null;
  type?: string | null;
  company?: string | null;
  description?: string | null;
}

export interface ArtistSummary {
  id: number;
  name: string;
  picUrl?: string | null;
  img1v1Url?: string | null;
  alias?: string[];
  briefDesc?: string | null;
  musicSize?: number;
  albumSize?: number;
  followed?: boolean;
}

export interface ToplistItem {
  id: number;
  name: string;
  coverImgUrl?: string | null;
  updateFrequency?: string | null;
  description?: string | null;
  playCount?: number;
  trackCount?: number;
}

export interface PodcastRadio {
  id: number;
  name: string;
  picUrl?: string | null;
  desc?: string | null;
  subCount?: number;
  programCount?: number;
  category?: string | null;
  subed?: boolean;
  dj?: {
    userId: number;
    nickname: string;
    avatarUrl?: string | null;
  } | null;
}

export interface PodcastProgram {
  id: number;
  name: string;
  coverUrl?: string | null;
  description?: string | null;
  duration?: number;
  listenerCount?: number;
  createTime?: number;
  radio?: PodcastRadio | null;
  mainSong?: any;
}

export interface CommentUser {
  userId: number;
  nickname: string;
  avatarUrl?: string | null;
}

export interface SongComment {
  commentId: number;
  user: CommentUser;
  content: string;
  time: number;
  timeStr?: string | null;
  likedCount: number;
  liked: boolean;
  replyCount?: number;
  beReplied?: Array<{
    beRepliedCommentId?: number;
    content?: string | null;
    user?: CommentUser | null;
  }>;
  ipLocation?: { location?: string | null } | null;
}

export interface LyricWord {
  text: string;
  start: number;
  duration: number;
  end: number;
}

export interface LyricLine {
  id: number;
  time: number;
  end: number;
  text: string;
  translation?: string;
  romaji?: string;
  words?: LyricWord[];
}

export interface ParsedLyrics {
  lines: LyricLine[];
  isInstrumental: boolean;
  isSynced: boolean;
  contributor?: string;
  translationContributor?: string;
}

export type RepeatMode = 'off' | 'all' | 'one';
export type AudioQuality = 'standard' | 'higher' | 'exhigh' | 'lossless' | 'hires' | 'sky';
export type NowPlayingLayout = 'classic' | 'vinyl' | 'minimal';
export type AppearanceMode = 'system' | 'light' | 'dark';
export type AppLocale = 'zh-CN' | 'en';
export type AudioSourceID = 'pyncmd' | 'kugou' | 'kuwo';

export type Route =
  | { page: 'home' }
  | { page: 'explore' }
  | { page: 'fm' }
  | { page: 'toplists' }
  | { page: 'daily' }
  | { page: 'recents' }
  | { page: 'collections' }
  | { page: 'cloud' }
  | { page: 'podcasts' }
  | { page: 'radio'; id: number }
  | { page: 'playlist'; id: number }
  | { page: 'album'; id: number }
  | { page: 'artist'; id: number }
  | { page: 'search'; query: string };

export interface EqSettings {
  enabled: boolean;
  preset: string;
  preamp: number; // dB -12..+12
  gains: number[]; // 10 bands in dB
}

export interface DesktopLyricsSettings {
  visible: boolean;
  locked: boolean;
  fontSize: number;
  subFontSize: number;
  showTranslation: boolean;
  translationFirst: boolean;
  twoLine: boolean;
  opacity: number;
  color: string;
  karaoke: boolean;
  showBackground: boolean;
  backgroundOpacity: number; // 0.05..0.95
  textStroke: boolean;
}

export interface SettingsState {
  appearance: AppearanceMode;
  locale: AppLocale;
  audioQuality: AudioQuality;
  unblockEnabled: boolean;
  unblockOrder: string[];
  enabledBuiltInSources: AudioSourceID[];
  showHotSearch: boolean;
  showTranslation: boolean;
  showRomaji: boolean;
  lyricsFontScale: number;
  nowPlayingLayout: NowPlayingLayout;
  autoPlayOnLaunch: boolean;
  autoNextRetryCount: number;
  autoNextRetryTimeoutSec: number;
  closeToTray: boolean;
  scrobbleEnabled: boolean;
  autoCheckUpdates: boolean;
  customDownloadDir: string;
  desktopLyrics: DesktopLyricsSettings;
  eq: EqSettings;
}

export function normalizeTrack(raw: any): Track {
  const ar = raw?.ar ?? raw?.artists ?? [];
  const al = raw?.al ?? raw?.album ?? { id: 0, name: '', picUrl: null };
  return {
    id: Number(raw?.id ?? 0),
    name: String(raw?.name ?? ''),
    artists: Array.isArray(ar)
      ? ar.map((a: any) => ({ id: Number(a?.id ?? 0), name: String(a?.name ?? '') }))
      : [],
    album: {
      id: Number(al?.id ?? 0),
      name: String(al?.name ?? ''),
      picUrl: al?.picUrl ?? raw?.picUrl ?? null,
    },
    durationMS: Number(raw?.dt ?? raw?.duration ?? 0),
    alias: Array.isArray(raw?.alia) ? raw.alia : Array.isArray(raw?.alias) ? raw.alias : [],
    transNames: Array.isArray(raw?.tns) ? raw.tns : [],
    fee: Number(raw?.fee ?? 0),
    mvID: Number(raw?.mv ?? raw?.mvid ?? 0),
    trackNo: Number(raw?.no ?? 0),
    disc: raw?.cd ?? null,
    noCopyright: raw?.noCopyrightRcmd != null,
    isCloud: raw?.pc != null,
    embeddedPrivilege: raw?.privilege ?? null,
    programID: raw?.kumoneProgramId ?? null,
    radioID: raw?.kumoneRadioId ?? null,
  };
}

export function normalizePlaylistSummary(raw: any): PlaylistSummary {
  return {
    id: Number(raw?.id ?? 0),
    name: String(raw?.name ?? ''),
    coverURL: raw?.picUrl ?? raw?.coverImgUrl ?? null,
    playCount: Math.floor(Number(raw?.playCount ?? raw?.playcount ?? 0)),
    trackCount: Number(raw?.trackCount ?? 0),
    updateTime: raw?.updateTime ?? null,
    copywriter: raw?.copywriter ?? null,
    creator: raw?.creator
      ? {
          userId: Number(raw.creator.userId ?? 0),
          nickname: String(raw.creator.nickname ?? ''),
          avatarUrl: raw.creator.avatarUrl ?? null,
        }
      : null,
    specialType: Number(raw?.specialType ?? 0),
    privacy: Number(raw?.privacy ?? 0),
    subscribed: Boolean(raw?.subscribed),
  };
}

export function normalizeProgramToTrack(prog: PodcastProgram): Track {
  const main = prog.mainSong ?? {};
  const hostName = prog.radio?.dj?.nickname ?? main?.artists?.[0]?.name ?? '播客主播';
  const radioName = prog.radio?.name ?? '';
  return {
    id: Number(main?.id ?? prog.id),
    name: String(prog.name ?? main?.name ?? ''),
    artists: [{ id: 0, name: hostName }],
    album: { id: 0, name: radioName, picUrl: prog.coverUrl ?? prog.radio?.picUrl ?? null },
    durationMS: Number(prog.duration ?? main?.duration ?? 0),
    alias: [],
    transNames: [],
    fee: 0,
    mvID: 0,
    trackNo: 0,
    noCopyright: false,
    isCloud: false,
    programID: prog.id,
    radioID: prog.radio?.id ?? null,
  };
}

export function isTrackGrey(track: Track, privilege?: TrackPrivilege | null): boolean {
  const p = privilege ?? track.embeddedPrivilege;
  if (track.isCloud) return false;
  if (track.noCopyright) return true;
  if (!p) return false;
  if ((p.st ?? 0) < 0) return true;
  if (p.fee === 1 && (p.pl ?? 0) === 0) return true;
  return false;
}
