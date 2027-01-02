import { invoke } from '@tauri-apps/api/core';

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error(`Tauri command "${cmd}" requires desktop runtime`);
  }
  return invoke<T>(cmd, args);
}

export interface UpstreamQuestionsPayload {
  api_prompt: string;
  cdn_prompt: string;
  api_question: any;
  cdn_question: any;
}

export interface UpstreamStatus {
  configured: boolean;
  hosts?: { api: number; cdn: number } | null;
}

export interface StorageInfo {
  app_dir: string;
  total_bytes: number;
  cookie_bytes: number;
  session_bytes: number;
  cache_bytes: number;
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  release_url: string;
  release_notes: string;
  published_at?: string | null;
}

export interface AudioProbeResult {
  ok: boolean;
  status?: number | null;
  contentType?: string | null;
  contentLength?: number | null;
  reason?: string | null;
  finalUrl?: string | null;
  latencyMs: number;
}

export interface DownloadAudioResult {
  path: string;
  fileName: string;
  folderPath: string;
  bytes: number;
  skipped: boolean;
}

export interface ResolvedAudioSource {
  id: string;
  display_name: string;
  url: string;
}

export const backend = {
  // Upstream configuration
  upstreamStatus: () => safeInvoke<UpstreamStatus>('upstream_status'),
  upstreamQuestions: () => safeInvoke<UpstreamQuestionsPayload>('upstream_questions'),
  upstreamConfigure: (api: number, cdn: number) =>
    safeInvoke<UpstreamStatus>('upstream_configure', { api, cdn }),
  upstreamReset: () => safeInvoke<void>('upstream_reset'),

  // Auth
  qrKey: () => safeInvoke<{ unikey: string; url: string }>('auth_qr_key'),
  qrCheck: (unikey: string) => safeInvoke<any>('auth_qr_check', { unikey }),
  sendSMS: (phone: string, countryCode = '86') =>
    safeInvoke<any>('auth_send_sms', { phone, countryCode }),
  loginPhone: (phone: string, captcha: string, countryCode = '86') =>
    safeInvoke<any>('auth_login_phone', { phone, captcha, countryCode }),
  loginCookie: (cookie: string) => safeInvoke<any>('auth_login_cookie', { cookie }),
  logout: () => safeInvoke<any>('auth_logout'),
  refreshLogin: () => safeInvoke<any>('auth_refresh'),
  account: () => safeInvoke<{ profile: any | null; loggedIn: boolean }>('auth_account'),

  // Generic encrypted eapi
  eapi: <T = any>(path: string, payload: Record<string, any> = {}) =>
    safeInvoke<T>('eapi_call', { path, payload }),

  // Specialized endpoints
  songDetails: (ids: number[]) => safeInvoke<{ songs: any[]; privileges: any[] }>('song_details', { ids }),
  songUrl: (ids: number[], level: string) => safeInvoke<{ data: any[] }>('song_url', { ids, level }),
  songLyric: (id: number) => safeInvoke<any>('song_lyric', { id }),
  playlistTracks: (op: 'add' | 'del', playlistId: number, trackIds: number[]) =>
    safeInvoke<any>('playlist_tracks', { op, playlistId, trackIds }),
  subscribeArtist: (id: number, subscribe: boolean) =>
    safeInvoke<any>('subscribe_artist', { id, subscribe }),
  scrobbleStart: (trackId: number, sourceId: number) =>
    safeInvoke<void>('scrobble_start', { trackId, sourceId }),
  scrobbleFinish: (trackId: number, sourceId: number, seconds: number) =>
    safeInvoke<void>('scrobble_finish', { trackId, sourceId, seconds }),
  resolveUnblock: (
    track: { id: number; name: string; artist: string; duration_ms: number; is_program?: boolean },
    order: string[]
  ) => safeInvoke<ResolvedAudioSource | null>('resolve_unblock', { track, order }),
  probeAudioUrl: (url: string, timeoutMs?: number) =>
    safeInvoke<AudioProbeResult>('probe_audio_url', { url, timeoutMs: timeoutMs ?? null }),
  proxyAudioUrl: (url: string) => safeInvoke<string>('proxy_audio_url', { url }),
  getDownloadDir: (customDir?: string | null) =>
    safeInvoke<string>('get_download_dir', { customDir: customDir ?? null }),
  validateDownloadDir: (path: string) =>
    safeInvoke<string>('validate_download_dir', { path }),
  pickDownloadDir: (initialDir?: string | null) =>
    safeInvoke<string | null>('pick_download_dir', { initialDir: initialDir ?? null }),
  openDownloadDir: (subfolder?: string | null, customDir?: string | null) =>
    safeInvoke<string>('open_download_dir', {
      subfolder: subfolder ?? null,
      customDir: customDir ?? null,
    }),
  revealDownloadedFile: (path: string) =>
    safeInvoke<boolean>('reveal_downloaded_file', { path }),
  downloadAudioFile: (args: {
    url: string;
    fileStem: string;
    subfolder?: string | null;
    customDir?: string | null;
  }) =>
    safeInvoke<DownloadAudioResult>('download_audio_file', {
      url: args.url,
      fileStem: args.fileStem,
      subfolder: args.subfolder ?? null,
      customDir: args.customDir ?? null,
    }),
  customSourcesList: () => safeInvoke<any[]>('custom_sources_list'),
  customSourceGetScript: (id: string) => safeInvoke<string>('custom_source_get_script', { id }),
  customSourceImportText: (script: string, originUrl?: string | null, fallbackName?: string | null) =>
    safeInvoke<any>('custom_source_import_text', { script, originUrl: originUrl ?? null, fallbackName: fallbackName ?? null }),
  customSourceImportUrl: (url: string) => safeInvoke<any>('custom_source_import_url', { url }),
  customSourceSetEnabled: (id: string, enabled: boolean) =>
    safeInvoke<void>('custom_source_set_enabled', { id, enabled }),
  customSourceRemove: (id: string) => safeInvoke<void>('custom_source_remove', { id }),
  customSourceHttp: (req: {
    url: string;
    method: string;
    headers: Record<string, string>;
    bodyBase64?: string | null;
    timeoutMs?: number;
  }) =>
    safeInvoke<{
      statusCode: number;
      statusMessage: string;
      headers: Record<string, string>;
      rawBase64: string;
    }>('custom_source_http', { req }),
  customSourceLookup: (
    source: 'kw' | 'kg',
    track: { id: number; name: string; artist: string; duration_ms: number; is_program?: boolean }
  ) =>
    safeInvoke<{ source: string; songmid: string; hash?: string | null; albumId?: string | null } | null>(
      'custom_source_lookup',
      { source, track }
    ),
  buildShareUrl: (kind: 'song' | 'playlist' | 'album' | 'artist' | 'radio', id: number) =>
    safeInvoke<string | null>('build_share_url', { kind, id }),

  // Local storage
  loadStore: <T = any>(name: 'settings' | 'session' | 'lyrics_window' | 'downloads') =>
    safeInvoke<T | null>('load_json_store', { name }),
  saveStore: (name: 'settings' | 'session' | 'lyrics_window' | 'downloads', value: any) =>
    safeInvoke<void>('save_json_store', { name, value }),
  storageInfo: () => safeInvoke<StorageInfo>('get_storage_info'),
  clearCache: () => safeInvoke<number>('clear_app_cache'),
  checkUpdates: () => safeInvoke<UpdateCheckResult>('check_updates'),

  // Desktop lyrics & media controls
  setDesktopLyricsVisible: (visible: boolean) =>
    safeInvoke<void>('set_desktop_lyrics_visible', { visible }),
  setDesktopLyricsLocked: (locked: boolean) =>
    safeInvoke<void>('set_desktop_lyrics_locked', { locked }),
  centerDesktopLyrics: () => safeInvoke<void>('center_desktop_lyrics'),
  syncDesktopLyrics: (payload: any) => safeInvoke<void>('sync_desktop_lyrics', { payload }),
  lyricsWindowCommand: (action: string) => safeInvoke<void>('lyrics_window_command', { action }),
  updateMediaMetadata: (meta: {
    title: string;
    artist: string;
    album: string;
    coverUrl?: string | null;
    durationSecs: number;
  }) => safeInvoke<void>('update_media_metadata', meta),
  updateMediaPlayback: (playing: boolean, progressSecs: number) =>
    safeInvoke<void>('update_media_playback', { playing, progressSecs }),
  quitApp: () => safeInvoke<void>('quit_app'),
  appVersion: () => safeInvoke<{ version: string; platform: string; arch: string }>('get_app_version'),
};

// High-level API helpers mirroring MusicAPI.swift
export const musicApi = {
  personalizedPlaylists: (limit = 30) =>
    backend.eapi('/personalized/playlist', { limit, total: true, n: 1000 }).then((r) => r.result ?? []),
  recommendResource: () =>
    backend.eapi('/v1/discovery/recommend/resource', {}).then((r) => r.recommend ?? []),
  dailySongs: () =>
    backend.eapi('/v3/discovery/recommend/songs', {}).then((r) => r.data?.dailySongs ?? []),
  dislikeDailySong: (id: number) =>
    backend.eapi('/v2/discovery/recommend/dislike', { resId: id, resType: 4, sceneType: 1 }).then((r) => r.data),
  toplists: () => backend.eapi('/toplist', {}).then((r) => r.list ?? []),
  newAlbums: (area = 'ALL', limit = 20, offset = 0) =>
    backend.eapi('/album/new', { area, limit, offset, total: true }).then((r) => r.albums ?? []),
  topArtists: (limit = 60) =>
    backend.eapi('/toplist/artist', { type: 1, limit, offset: 0, total: true }).then((r) => r.list?.artists ?? []),
  playlistBrief: (id: number) =>
    backend.eapi('/v6/playlist/detail', { id, n: 1, s: 0 }).then((r) => r.playlist),
  playlistDetail: (id: number) =>
    backend.eapi('/v6/playlist/detail', { id, n: 100000, s: 8 }),
  topPlaylists: (category: string, order = 'hot', limit = 50, offset = 0) =>
    backend.eapi('/playlist/list', { cat: category, order, limit, offset, total: true }),
  highQualityPlaylists: (category = '全部', limit = 50, before = 0) =>
    backend.eapi('/playlist/highquality/list', { cat: category, limit, lasttime: before, total: true }),
  createPlaylist: (name: string, isPrivate = false) =>
    backend.eapi('/playlist/create', { name, privacy: isPrivate ? 10 : 0, type: 'NORMAL' }),
  deletePlaylist: (id: number) => backend.eapi('/playlist/remove', { ids: `[${id}]` }),
  subscribePlaylist: (id: number, subscribe: boolean) =>
    backend.eapi(`/playlist/${subscribe ? 'subscribe' : 'unsubscribe'}`, { id }),
  userPlaylists: (uid: number, limit = 2000, offset = 0) =>
    backend.eapi('/user/playlist', { uid, limit, offset, includeVideo: true }).then((r) => r.playlist ?? []),
  likedTrackIDs: (uid: number) =>
    backend.eapi('/song/like/get', { uid }).then((r) => (r.ids ?? []) as number[]),
  likeTrack: (id: number, like: boolean) =>
    backend.eapi('/radio/like', { alg: 'itembased', trackId: String(id), like: like ? 'true' : 'false', time: '3' }),
  likedAlbums: (limit = 200, offset = 0) =>
    backend.eapi('/album/sublist', { limit, offset, total: true }).then((r) => r.data ?? []),
  likedArtists: (limit = 200, offset = 0) =>
    backend.eapi('/artist/sublist', { limit, offset, total: true }).then((r) => r.data ?? []),
  recentSongs: (limit = 300) =>
    backend.eapi('/play-record/song/list', { limit }).then((r) => r.data?.list ?? []),
  playRecords: (uid: number, week: boolean) =>
    backend.eapi('/v1/play/record', { uid, type: week ? 1 : 0 }).then((r) => (week ? r.weekData : r.allData) ?? []),
  cloudSongs: (limit = 1000, offset = 0) =>
    backend.eapi('/v1/cloud/get', { limit, offset }),
  cloudDelete: (id: number) =>
    backend.eapi('/cloud/del', { songIds: `[${id}]` }),
  personalFM: () => backend.eapi('/v1/radio/get', {}).then((r) => r.data ?? []),
  fmTrash: (id: number) =>
    backend.eapi('/radio/trash/add', { alg: 'RT', songId: String(id), time: '25' }),
  intelligenceList: (songId: number, playlistId: number) =>
    backend.eapi('/playmode/intelligence/list', {
      songId,
      type: 'fromPlayOne',
      playlistId,
      startMusicId: songId,
      count: 1,
    }).then((r) => (r.data ?? []).map((item: any) => item.songInfo).filter(Boolean)),
  album: (id: number) => backend.eapi(`/v1/album/${id}`, {}),
  albumDynamic: (id: number) => backend.eapi('/album/detail/dynamic', { id }),
  subscribeAlbum: (id: number, subscribe: boolean) =>
    backend.eapi(`/album/${subscribe ? 'sub' : 'unsub'}`, { id }),
  artist: (id: number) => backend.eapi(`/v1/artist/${id}`, {}),
  artistSongs: (id: number, order: 'hot' | 'time' = 'hot', limit = 50, offset = 0) =>
    backend.eapi('/v1/artist/songs', { id, order, offset, limit, private_cloud: 'true', work_type: 1 }),
  artistAlbums: (id: number, limit = 100, offset = 0) =>
    backend.eapi(`/artist/albums/${id}`, { limit, offset, total: true }),
  similarArtists: (id: number) =>
    backend.eapi('/discovery/simiArtist', { artistid: id }).then((r) => r.artists ?? []),
  search: (keywords: string, type: 1 | 10 | 100 | 1000 | 1009, limit = 30, offset = 0) =>
    backend.eapi('/cloudsearch/pc', { s: keywords, type, limit, offset, total: true }).then((r) => r.result ?? {}),
  searchSuggest: (keywords: string) =>
    backend.eapi('/search/suggest/web', { s: keywords }).then((r) => r.result ?? {}),
  searchSuggestKeywords: (keywords: string) =>
    backend.eapi('/search/suggest/keyword', { s: keywords }).then((r) => (r.result?.allMatch ?? []).map((m: any) => m.keyword)),
  searchDefaultKeyword: () =>
    backend.eapi('/search/defaultkeyword/get', {}).then((r) => r.data?.showKeyword ?? ''),
  hotSearches: () =>
    backend.eapi('/hotsearchlist/get', {}).then((r) => r.data ?? []),
  comments: (threadId: string, limit = 20, offset = 0) =>
    backend.eapi(`/v1/resource/comments/${threadId}`, { limit, offset }),
  hotComments: (threadId: string, page = 1, pageSize = 20, cursor?: string) =>
    backend.eapi('/v2/resource/comments', {
      threadId,
      pageNo: Math.max(1, page),
      pageSize,
      cursor: cursor ?? `normalHot#${Math.max(0, page - 1) * pageSize}`,
      sortType: 2,
      showInner: true,
    }),
  commentFloor: (threadId: string, parentCommentId: number, time = -1, limit = 20) =>
    backend.eapi('/resource/comment/floor/get', { parentCommentId, threadId, time, limit }),
  likeComment: (threadId: string, commentId: number, like: boolean) =>
    backend.eapi(like ? '/v1/comment/like' : '/v1/comment/unlike', {
      threadId,
      commentId: String(commentId),
    }),
  // Podcasts
  subscribedRadios: (limit = 30, offset = 0) =>
    backend.eapi('/djradio/get/subed', { limit, offset, total: true }),
  radioDetail: (id: number) => backend.eapi('/djradio/v2/get', { id }).then((r) => r.data),
  radioPrograms: (radioId: number, asc = false, limit = 30, offset = 0) =>
    backend.eapi('/dj/program/byradio', { radioId, limit, offset, asc }),
  hotRadios: (limit = 30, offset = 0) => backend.eapi('/djradio/hot/v1', { limit, offset }),
  recommendedRadios: () => backend.eapi('/djradio/recommend/v1', {}).then((r) => r.djRadios ?? []),
  subscribeRadio: (id: number, subscribe: boolean) =>
    backend.eapi(subscribe ? '/djradio/sub' : '/djradio/unsub', { id }),
  programDetail: (id: number) => backend.eapi('/dj/program/detail', { id }).then((r) => r.program),
};
