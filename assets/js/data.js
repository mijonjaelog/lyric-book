// data/*.json 을 읽어 서로 연결한다. 곡 추가 시 이 파일은 수정하지 않는다.
export const db = { site: {}, worlds: [], artists: [], albums: [], tracks: [] };

export async function getFile(path) {
  const res = await fetch(new URL(path, document.baseURI), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} (${res.status})`);
  return res;
}

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fmt = (s) => {
  if (!Number.isFinite(s) || s < 0) return '–:––';
  s = Math.floor(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const fmtDate = (d) => (d ? d.replaceAll('-', '.') : '미정');
export const webUrl = (u) => {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x : null; } catch { return null; }
};

const pick = (list, ids) => (ids || []).map((id) => {
  const hit = list.find((x) => x.id === id);
  if (!hit) console.warn(`[lyric-book] 등록되지 않은 id: ${id}`);
  return hit;
}).filter(Boolean);

export async function load() {
  const names = ['site', 'worlds', 'artists', 'albums', 'tracks'];
  const files = await Promise.all(names.map((n) => getFile(`data/${n}.json`).then((r) => r.json())));
  names.forEach((n, i) => { db[n] = files[i]; });

  const seen = new Set();
  const first = {}; // 같은 앨범의 곡은 붙여서 트랙 순으로 둔다
  db.tracks.forEach((t, i) => { if (t.album) first[t.album] ??= i; });
  db.tracks = db.tracks.filter((t) => t.published !== false).map((t, order) => {
    if (seen.has(t.slug)) console.warn(`[lyric-book] slug 중복: ${t.slug}`);
    seen.add(t.slug);
    const album = db.albums.find((a) => a.id === t.album) || null;
    return {
      ...t, group: first[t.album] ?? order, order, albumObj: album,
      artistObjs: pick(db.artists, t.artists),
      worldObjs: pick(db.worlds, t.worlds),
      categories: t.categories || [], genres: t.genres || [], externalLinks: t.externalLinks || [],
      releaseDate: t.releaseDate || album?.releaseDate || null,
      cover: t.cover || album?.cover || null,
      theme: { ...(album?.theme || {}), ...(t.theme || {}) },
    };
  });
  return db;
}

export const artistName = (t) => t.artistObjs.map((a) => (a.nameKo ? `${a.name} (${a.nameKo})` : a.name)).join(', ');
// 아티스트가 없는 곡(OST 등)은 앨범명, 앨범도 없으면 세계관 이름으로 대신 표시한다
export const artistShort = (t) => t.artistObjs.map((a) => a.name).join(', ') || t.albumObj?.title || t.worldObjs[0]?.name || '';
export const href = (t) => `tracks/${encodeURIComponent(t.slug)}/`;
export const albumTracks = (id) => db.tracks.filter((t) => t.album && t.album === id)
  .sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0));

export const SORTS = {
  added: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.group - a.group
    || (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0),
  // 발매일이 없는 곡은 항상 뒤로
  release: (a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '') || SORTS.added(a, b),
};
export const inOrder = (list = db.tracks) => [...list].sort(SORTS.added);

// ── 음원 판별: 감상 페이지 URL은 오디오 파일로 취급하지 않는다 ──
const LISTEN_PAGE = /(^|\.)(youtube(-nocookie)?\.com|youtu\.be|suno\.com|suno\.ai|soundcloud\.com|spotify\.com|apple\.com|melon\.com|genie\.co\.kr|bugs\.co\.kr|music-flo\.com|bandcamp\.com)$/i;
const DIRECT_CDN = /^(cdn\d*|audiopipe)\.suno\.(ai|com)$/i;
const EXT = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i;
const FORMATS = ['mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'webm'];
export function playable(t) {
  if (!t.audioSrc) return false;
  let u;
  try { u = new URL(t.audioSrc, document.baseURI); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (LISTEN_PAGE.test(u.hostname) && !DIRECT_CDN.test(u.hostname)) return false;
  return EXT.test(u.pathname) || FORMATS.includes(String(t.audioFormat || '').toLowerCase());
}

// ── 공식 임베드를 지원하는 서비스만 변환한다 ──
export function embedUrl(link) {
  const u = webUrl(link.url);
  if (!u || link.embed === false) return null;
  const h = u.hostname.replace(/^(www|m|music)\./, '');
  const enc = encodeURIComponent;
  if (h === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${enc(u.pathname.slice(1))}`;
  if (h === 'youtube.com') {
    const id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
    return id ? `https://www.youtube-nocookie.com/embed/${enc(id)}` : null;
  }
  if (h === 'soundcloud.com') return `https://w.soundcloud.com/player/?url=${enc(u.href)}&auto_play=false`;
  if (h === 'suno.com') {
    const id = u.pathname.match(/^\/(?:song|embed)\/([\w-]+)/)?.[1];
    return id ? `https://suno.com/embed/${id}` : null;
  }
  if (h === 'open.spotify.com') {
    const m = u.pathname.match(/\/(track|album|playlist)\/(\w+)/);
    return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : null;
  }
  return null;
}
