import { db, load, esc, fmt, fmtDate, webUrl, artistName, artistShort, href, albumTracks, SORTS, inOrder, playable, embedUrl } from './data.js';
import { MODES, loadLyrics, renderLyrics, lyricsText, lineAt, LEAD } from './lyrics.js';
import { player, store } from './player.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view'), bar = $('#player'), listen = $('#listen'), queueBox = $('#queue');
const ROOT = new URL(document.baseURI).pathname;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const PATHS = {
  play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  prev: 'M5 5h2.5v14H5zM20 5v14L9 12z', next: 'M16.500 5H19v14h-2.500zM4 5v14l11-7z',
};
const LINES = {
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  repeat: 'M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3',
  volume: 'M4 9.500v5h3.500L12 19V5L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12',
  mute: 'M4 9.500v5h3.500L12 19V5L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5',
  queue: 'M4 6h16M4 12h10M4 18h10M18 12v7M18 12l3 2',
  expand: 'M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5', close: 'M5 5l14 14M19 5L5 19',
  down: 'M5 9l7 7 7-7', text: 'M4 6h16M4 10h16M4 14h16M4 18h9',
};
const ic = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[n] ? `<path d="${PATHS[n]}"/>` : `<path class="s" d="${LINES[n]}"/>`}</svg>`;
const btn = (act, icon, label, extra = '') => `<button type="button" class="ib" data-act="${act}" aria-label="${label}" title="${label}" ${extra}>${ic(icon)}</button>`;
const playBtn = (act, id, label) => `<button type="button" class="pb" data-act="${act}" data-id="${esc(id)}" data-label="${label}" aria-label="${label}" title="${label}">${ic('play')}</button>`;
const img = (t, thumb, extra = '') => t.cover
  ? `<img src="${esc((thumb && t.coverThumb) || t.cover)}" alt="${esc(t.title)} 앨범 커버" ${extra}>`
  : `<span class="nocover">${esc(t.title)}</span>`;
// 재킷 앞뒷면 사이에 CD가 끼워진 앨범
const pack = (t) => `<div class="pack" data-id="${esc(t.id)}"><div class="jk-back"></div><div class="cd" aria-hidden="true"><div class="cd-print"><b>${esc(t.title)}</b><small>${esc(artistShort(t))}</small></div></div><div class="jk-front">${img(t)}</div></div>`;
const explicit = (t) => (t.explicit ? '<abbr class="ex" title="Explicit">E</abbr>' : '');

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2200);
}
async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    if (!ok) { toast('복사하지 못했습니다'); return; }
  }
  toast(done);
}

// ── 테마 ────────────────────────────────────────────
const DEFAULT = { ground: '#ffffff', ink: '#111111', paper: '#ffffff', paperInk: '#111111', accent: '#111111' };
function paint(el, theme) {
  const c = { ...DEFAULT, ...(theme?.colors || {}) }, d = theme?.display || {};
  const set = (k, v) => (v ? el.style.setProperty(k, v) : el.style.removeProperty(k));
  set('--ground', c.ground); set('--ink', c.ink); set('--paper', c.paper); set('--paper-ink', c.paperInk); set('--accent', c.accent);
  set('--display', d.family && `"${d.family.replace(/"/g, '')}", "IBM Plex Sans KR", sans-serif`);
  set('--display-weight', d.weight); set('--display-max', d.maxSize); set('--display-stretch', d.stretch);
  el.classList.toggle('grain', theme?.texture === 'grain');
}
const loadedCss = new Set();
function css(url) {
  if (!url || loadedCss.has(url)) return Promise.resolve();
  loadedCss.add(url);
  return new Promise((done) => {
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: url, onload: done, onerror: done });
    document.head.append(l); setTimeout(done, 1500);
  });
}
const themeCss = (th) => Promise.all([css(th?.css), css(th?.fontUrl)]);

// ── 화면 전환 ───────────────────────────────────────
let page = { type: 'boot' }, token = 0;
history.scrollRestoration = 'manual';
const keepScroll = () => history.replaceState({ ...history.state, y: scrollY }, '');

async function route(y = 0, focus = false) {
  const my = ++token;
  let rel;
  try { rel = decodeURIComponent(location.pathname.slice(ROOT.length)).replace(/index\.html$/, ''); } catch { rel = '?'; }
  const slug = rel.match(/^tracks\/([^/]+)\/?$/)?.[1];
  const t = slug && db.tracks.find((x) => x.slug === slug);
  if (t) {
    let ly;
    try { [ly] = await Promise.all([loadLyrics(t), themeCss(t.theme)]); } catch (e) { console.error(e); ly = null; }
    if (my !== token) return;
    page = { type: 'track', t, ly };
    drawTrack();
  } else if (rel === '') { page = { type: 'home' }; drawHome(); } else { page = { type: '404' }; draw404(); }
  scrollTo({ top: y, behavior: 'instant' });
  if (focus) view.focus({ preventScroll: true });
  mark(true); syncPlayButtons();
}
function go(url) {
  if (new URL(url, document.baseURI).href === location.href) { scrollTo({ top: 0 }); return; }
  keepScroll(); history.pushState({}, '', url); route(0, true);
}
addEventListener('popstate', (e) => {
  if (!listen.hidden) { hideListen(); if (page.path === location.pathname) return; }
  else if (e.state?.listen) { showListen(); return; }
  route(e.state?.y || 0);
});
let scrollTimer;
addEventListener('scroll', () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(() => listen.hidden && keepScroll(), 200); }, { passive: true });
addEventListener('pagehide', keepScroll);

function setHead(title) { document.title = title; page.path = location.pathname; }
const brand = () => (db.site.logo ? `<img src="${esc(db.site.logo)}" alt="${esc(db.site.name)}">` : esc(db.site.name));
const footer = () => `<footer><span>${esc(db.site.name)}</span><span>${esc(db.site.title)}</span></footer>`;

// ── 메인: 디스코그래피 ──────────────────────────────
const KINDS = {
  all: ['전체', () => true],
  single: ['싱글', (t) => t.categories.includes('SINGLE')],
  album: ['앨범', (t) => t.categories.includes('ALBUM')],
  ost: ['OST', (t) => t.categories.some((c) => /OST|SOUNDTRACK/.test(c))],
};
const filters = { q: '', world: '', artist: '', kind: 'all', sort: 'added' };

function drawHome() {
  document.body.dataset.view = 'home'; delete document.body.dataset.track;
  paint(document.body, null);
  const qs = new URLSearchParams(location.search);
  for (const k in filters) filters[k] = qs.get(k) || { kind: 'all', sort: 'added' }[k] || '';
  if (!KINDS[filters.kind]) filters.kind = 'all';
  if (!SORTS[filters.sort]) filters.sort = 'added';
  const opts = (list, cur, all) => `<option value="">${all}</option>` + list.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.nameKo ? `${x.name} (${x.nameKo})` : x.name)}</option>`).join('');
  view.innerHTML = `
  <header class="mast">
    <h1><a href="./" data-link aria-label="MIJONJAELOG : LYRIC BOOK 메인으로"><span>MIJONJAELOG</span> <span>: LYRIC BOOK</span></a></h1>
    <p class="brand">${brand()}</p>
  </header>
  <form class="tools" role="search" id="tools">
    <fieldset><legend class="vh">분류</legend>${Object.entries(KINDS).map(([k, [n]]) => `<label><input type="radio" name="kind" value="${k}"${k === filters.kind ? ' checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
    <label><span class="vh">세계관</span><select id="world" name="world">${opts(db.worlds, filters.world, '모든 세계관')}</select></label>
    <label><span class="vh">아티스트</span><select id="artist" name="artist">${opts(db.artists, filters.artist, '모든 아티스트')}</select></label>
    <label><span class="vh">정렬</span><select id="sort" name="sort"><option value="added">최신 등록순</option><option value="release"${filters.sort === 'release' ? ' selected' : ''}>발매순</option></select></label>
    <label class="search"><span class="vh">곡 검색</span><input id="q" name="q" type="search" placeholder="곡명, 아티스트, 세계관, 장르 검색" value="${esc(filters.q)}" autocomplete="off"></label>
  </form>
  <div id="list"></div>${footer()}`;
  setHead(db.site.title);
  const form = $('#tools');
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', () => {
    Object.assign(filters, Object.fromEntries(new FormData(form)));
    const p = new URLSearchParams(Object.entries(filters).filter(([k, v]) => v && !(k === 'kind' && v === 'all') && !(k === 'sort' && v === 'added')));
    history.replaceState(history.state, '', `${ROOT}${p.size ? `?${p}` : ''}`);
    drawList();
  });
  drawList();
}

const haystack = (t) => [t.title, t.subtitle, t.shortTitle, artistName(t), t.work, t.albumObj?.title, ...t.worldObjs.flatMap((w) => [w.name, w.nameKo]), ...t.genres, ...t.categories].filter(Boolean).join(' ').toLowerCase().replace(/’/g, "'");
function matched() {
  const words = filters.q.toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean);
  return db.tracks.filter((t) => words.every((w) => haystack(t).includes(w))
    && (!filters.world || t.worlds?.includes(filters.world))
    && (!filters.artist || t.artists?.includes(filters.artist))
    && KINDS[filters.kind][1](t)).sort(SORTS[filters.sort]);
}
function drawList() {
  const hits = matched(), groups = new Map();
  for (const t of hits) { const k = t.album || `#${t.id}`; groups.has(k) ? groups.get(k).push(t) : groups.set(k, [t]); }
  const box = $('#list');
  if (!hits.length) {
    box.innerHTML = db.tracks.length
      ? '<div class="empty"><p>조건에 맞는 곡이 없습니다.</p><button type="button" class="tb" data-act="reset">검색 조건 지우기</button></div>'
      : '<p class="empty">아직 등록된 곡이 없습니다.</p>';
    return;
  }
  const rows = [...groups].map(([key, ts]) => {
    const multi = albumTracks(key).length > 1, a = ts[0].albumObj;
    if (multi) ts.sort((x, y) => (x.discNumber || 1) - (y.discNumber || 1) || (x.trackNumber || 0) - (y.trackNumber || 0));
    const t = ts[0], cover = (multi && a?.cover) ? { ...t, cover: a.cover, coverThumb: null, title: a.title } : t;
    const covers = multi && new Set(ts.map((x) => x.cover)).size > 1; // 곡마다 커버가 다른 앨범
    const uniq = (f) => [...new Set(ts.flatMap(f))].filter(Boolean).join(', ');
    const who = ts.some((x) => x.artistObjs.length) ? `<p class="who">${esc(uniq((x) => x.artistObjs.map((p) => (p.nameKo ? `${p.name} (${p.nameKo})` : p.name))))}</p>` : '';
    const dl = `<dl>
          ${uniq((x) => [x.work]) ? `<dt>작품</dt><dd>${esc(uniq((x) => [x.work]))}</dd>` : ''}
          <dt>세계관</dt><dd>${esc(uniq((x) => x.worldObjs.map((w) => w.name))) || '없음'}</dd>
          <dt>발매일</dt><dd>${fmtDate(multi ? a.releaseDate || t.releaseDate : t.releaseDate)}</dd>
          ${uniq((x) => x.genres) ? `<dt>장르</dt><dd>${esc(uniq((x) => x.genres))}</dd>` : ''}
          <dt>분류</dt><dd>${esc(uniq((x) => x.categories))}</dd>
        </dl>`;
    if (!multi) return `<article class="rel">
      <a class="cover" href="${href(t)}" data-link aria-label="${esc(t.title)} 가사 보기">${img(cover)}</a>
      <div class="info">
        <div class="hd"><div>
          <h2><a href="${href(t)}" data-link>${esc(t.title)}</a>${explicit(t)}</h2>
          ${t.subtitle ? `<p class="sub" lang="en">${esc(t.subtitle)}</p>` : ''}
        </div>${playable(t) ? playBtn('track', t.id, '재생') : ''}</div>
        ${who}${dl}
      </div></article>`;
    // 검색 중이거나 결과가 앨범 하나뿐이면 곡이 바로 보이도록 펼쳐 둔다
    const open = folds.get(key) ?? (groups.size === 1 || !!filters.q.trim()), f = `type="button" data-act="fold" data-id="${esc(key)}" aria-expanded="${open}"`;
    return `<article class="rel${open ? ' open' : ''}" data-key="${esc(key)}">
      <button class="cover" ${f} aria-label="${esc(a.title)} 곡 목록">${img(cover)}</button>
      <div class="info">
        <div class="hd"><div>
          <h2><button ${f}>${esc(a.title)}</button></h2>
          <button class="fold" ${f}>${ts.length}곡${ic('down')}</button>
        </div>${ts.some(playable) ? playBtn('albumtoggle', key, '앨범 전체 재생') : ''}</div>
        <div class="more"${open ? '' : ' hidden'}>
          <ol class="tl${covers ? ' pics' : ''}">${ts.map((x) => `<li><a href="${href(x)}" data-link><i>${x.trackNumber ?? ''}</i>${covers ? img(x, true) : ''}<b>${esc(x.title)}${explicit(x)}</b><i>${fmt(x.duration)}</i></a></li>`).join('')}</ol>
          ${who}${dl}
        </div>
      </div></article>`;
  });
  box.innerHTML = `<div class="count"><span>${hits.length}곡</span>${hits.filter(playable).length > 1 ? '<button type="button" class="tb" data-act="all">목록 전체 재생</button>' : ''}</div>
    <div class="grid" data-n="${Math.min(rows.length, 4)}">${rows.join('')}</div>`;
  syncPlayButtons();
}
// 앨범은 접어 두고, 누르면 곡 목록을 펼친다
const folds = new Map(); // 사용자가 직접 여닫은 상태
function fold(key) {
  const r = $$('.rel[data-key]', view).find((x) => x.dataset.key === key), open = r.classList.toggle('open');
  folds.set(key, open);
  $('.more', r).hidden = !open;
  $$('[data-act=fold]', r).forEach((b) => b.setAttribute('aria-expanded', open));
}

// ── 개별 음원 페이지 ────────────────────────────────
let size = store.get('size', 18);
const shareUrl = (t) => new URL(href(t), document.baseURI).href;
const currentMode = (ly) => {
  const m = store.get('mode', null);
  return MODES[m] ? m : ly.translated ? 'bilingual' : 'original';
};

function drawTrack() {
  const { t, ly } = page, a = t.albumObj, sibs = albumTracks(t.album), multi = sibs.length > 1;
  document.body.dataset.view = 'track'; document.body.dataset.track = t.slug;
  paint(document.body, t.theme);
  const row = (k, v) => (v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '');
  const links = t.externalLinks.filter((l) => webUrl(l.url));
  const order = multi ? sibs : inOrder(), i = order.indexOf(t);
  const pv = order[i - 1], nx = order[i + 1];
  // 제목 길이에 따라 활자 크기를 맞춘다 (한글은 폭이 넓다)
  const len = Math.max(...t.title.split(/\s+/).map((w) => [...w].reduce((n, c) => n + (/[ᄀ-힣一-鿿ぁ-ヿ]/.test(c) ? 1.15 : 0.9), 0)), 3);
  view.innerHTML = `
  <nav class="top"><a href="./" data-link class="logo" aria-label="MIJONJAELOG : LYRIC BOOK 메인으로">MIJONJAELOG : LYRIC BOOK</a><a href="./" data-link class="home">${brand()}</a></nav>
  <header class="hero">
    <div class="hero-cover">${pack(t)}</div>
    <div class="hero-text">
      <div class="ttl"><h1 style="--len:${len.toFixed(2)}">${esc(t.title)}</h1>${playable(t) ? playBtn('track', t.id, '재생') : ''}</div>
      ${t.subtitle ? `<p class="sub" lang="en">${esc(t.subtitle)}</p>` : ''}
      ${artistName(t) ? `<p class="who">${esc(artistName(t))}</p>` : ''}
      <p class="acts">${playable(t) ? `${multi ? `<button type="button" class="tb" data-act="album" data-id="${esc(t.album)}">앨범 전체 재생</button>` : ''}
        <button type="button" class="tb" data-act="enqueue">대기열에 추가</button>
        <button type="button" class="tb" data-act="listen">감상 모드</button>` : ''}
        <button type="button" class="tb" data-act="share">공유</button></p>
      <dl>
        ${row('소속 작품', t.work)}${row('세계관', t.worldObjs.map((w) => w.name).join(', '))}
        ${a && multi ? row('앨범', `${a.title}, ${t.trackNumber}번 트랙`) : ''}
        ${row('분류', t.categories.join(', '))}${row('장르', t.genres.join(', '))}
        ${row('발매일', fmtDate(t.releaseDate))}${row('재생 시간', t.duration ? fmt(t.duration) : '')}${row('BPM', t.bpm)}
        ${row('Explicit', t.explicit == null ? '' : t.explicit ? 'Yes' : 'No')}
      </dl>
    </div>
  </header>
  ${t.intro?.length || links.length ? `<section class="intro">
    ${t.intro?.length ? `<div><h2>곡 소개</h2><div>${t.intro.map((p) => `<p>${esc(p)}</p>`).join('')}</div></div>` : ''}
    ${links.length ? `<div><h2>음원 감상</h2><div><ul class="links">${links.map((l, n) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || webUrl(l.url).hostname)}에서 듣기</a>${embedUrl(l) ? `<button type="button" class="tb" data-act="embed" data-n="${n}">여기서 열기</button>` : ''}</li>`).join('')}</ul><div id="embed"></div></div></div>` : ''}
  </section>` : ''}
  <section class="paper" id="lyrics" aria-label="가사">${ly?.total || ly?.sections.length ? `
    <div class="ltools">
      <div class="seg" role="group" aria-label="가사 열람 모드">${Object.entries(MODES).map(([k, n]) => `<button type="button" data-act="mode" data-mode="${k}">${n}</button>`).join('')}</div>
      <div class="lt2">
        <span class="sz" role="group" aria-label="글자 크기"><button type="button" class="tb" data-act="smaller" aria-label="글자 작게">가−</button><button type="button" class="tb" data-act="bigger" aria-label="글자 크게">가+</button></span>
        ${ly.synced ? '<button type="button" class="tb" data-act="follow">자동 스크롤</button>' : ''}
        <button type="button" class="tb" data-act="copymode">현재 모드 복사</button><button type="button" class="tb" data-act="copyall">전체 복사</button>
      </div>
    </div>
    <p class="lnote" id="lnote"></p>
    <div class="lyrics" id="ly"></div>` : `<p class="notice">${ly ? (t.categories.includes('INSTRUMENTAL') ? '연주곡입니다.' : '가사 등록 전입니다.') : '가사를 불러오지 못했습니다. 새로고침해 주세요.'}</p>`}
  </section>
  <nav class="pn" aria-label="다른 곡">
    ${pv ? `<a href="${href(pv)}" data-link rel="prev"><small>이전 곡</small>${esc(pv.title)}</a>` : ''}
    ${nx ? `<a href="${href(nx)}" data-link rel="next"><small>다음 곡</small>${esc(nx.title)}</a>` : ''}
    <a href="./" data-link class="back"><small>${esc(db.site.title)}</small>전체 디스코그래피</a>
  </nav>${footer()}`;
  setHead(`${t.title} — ${artistShort(t)} | ${db.site.name}`);
  drawLyrics(); setSize(size);
}
function drawLyrics() {
  if (page.type === 'track' && $('#ly')) {
    const { ly } = page, mode = currentMode(ly);
    $('#ly').innerHTML = renderLyrics(ly, mode); $('#ly').dataset.mode = mode;
    $$('[data-act=mode]', view).forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    $('#lnote').textContent = mode === 'original' || ly.translated === ly.total ? ''
      : ly.translated ? '번역이 등록되지 않은 줄은 원문으로 표시합니다.' : '한국어 번역은 등록 전입니다. 원문으로 표시합니다.';
    const f = $('[data-act=follow]', view);
    if (f) f.setAttribute('aria-pressed', follow);
  }
  mark(true);
}
function setSize(n) {
  size = Math.min(30, Math.max(14, n)); store.set('size', size);
  document.documentElement.style.setProperty('--fs', `${size}px`);
  document.documentElement.style.setProperty('--lh', `${Math.round(size * 1.9)}px`);
}

function draw404() {
  document.body.dataset.view = 'home'; delete document.body.dataset.track;
  paint(document.body, null);
  view.innerHTML = '<div class="notice"><p>이 주소에 등록된 곡이 없습니다.</p><p><a class="tb" href="./" data-link>전체 디스코그래피로 이동</a></p></div>';
  setHead(`페이지 없음 | ${db.site.name}`);
}

// ── 재생 연결 ───────────────────────────────────────
function playTrack(t, at) {
  if (player.current === t) { at == null ? player.toggle() : (player.seek(at), player.play()); return; }
  const sibs = albumTracks(t.album);
  player.start(t, sibs.length > 1 ? sibs : inOrder(), at || 0);
}
function playAlbum(id) {
  const list = albumTracks(id).filter(playable);
  if (list.length) player.start(player.shuffle ? list[Math.floor(Math.random() * list.length)] : list[0], list);
}

function drawPlayer() {
  bar.innerHTML = `
    <input class="seek" type="range" min="0" max="1000" value="0" step="1" aria-label="재생 위치">
    <a class="now" data-link href="./"><span class="art"></span><span class="nt"><b></b><small></small></span></a>
    <div class="ctl">${btn('shuffle', 'shuffle', '셔플', 'data-wide')}${btn('prev', 'prev', '이전 곡')}${btn('toggle', 'play', '재생')}${btn('next', 'next', '다음 곡')}${btn('repeat', 'repeat', '반복', 'data-wide')}</div>
    <div class="aux"><span class="time"><span data-t="cur">0:00</span> / <span data-t="dur"></span></span>
      <span class="vol">${btn('mute', 'volume', '음소거')}<input class="volr" type="range" min="0" max="1" step="0.01" aria-label="볼륨"></span>
      ${btn('queue', 'queue', '재생 대기열', 'aria-expanded="false"')}${btn('listen', 'expand', '감상 모드 펼치기')}${btn('min', 'down', '플레이어 최소화')}</div>`;
}
let mini = store.get('mini', false);
function onTrack() {
  const t = player.current;
  if (!t) return;
  bar.hidden = false; document.body.classList.add('has-player');
  const n = $('.now', bar);
  n.href = href(t); n.setAttribute('aria-label', `${t.title}, ${artistShort(t)} 가사 보기`);
  $('.art', n).innerHTML = img(t, true, 'aria-hidden="true"');
  $('b', n).textContent = t.title; $('small', n).textContent = artistShort(t);
  drawQueue(); lastLine = -2;
  loadLyrics(t).then(() => mark(true)).catch(() => {});
  if (!listen.hidden) drawListen();
  onTime();
}
const swap = (b, icon, label) => {
  if (b.dataset.icon === icon && b.getAttribute('aria-label') === label) return;
  b.dataset.icon = icon; b.innerHTML = ic(icon); b.setAttribute('aria-label', label); b.title = label;
};
function onState() {
  const on = player.playing, muted = player.audio.muted || !player.audio.volume;
  for (const r of [bar, listen]) {
    $$('[data-act=toggle]', r).forEach((b) => swap(b, on ? 'pause' : 'play', on ? '일시정지' : '재생'));
    $$('[data-act=mute]', r).forEach((b) => swap(b, muted ? 'mute' : 'volume', muted ? '음소거 해제' : '음소거'));
    $$('[data-act=shuffle]', r).forEach((b) => b.setAttribute('aria-pressed', player.shuffle));
    $$('[data-act=repeat]', r).forEach((b) => {
      const l = { off: '반복 없음', all: '전체 반복', one: '한 곡 반복' }[player.repeat];
      b.setAttribute('aria-label', l); b.title = l; b.dataset.on = player.repeat; b.setAttribute('aria-pressed', player.repeat !== 'off');
    });
    $$('.volr', r).forEach((v) => { if (document.activeElement !== v || muted) v.value = muted ? 0 : player.audio.volume; v.style.setProperty('--p', `${v.value * 100}%`); });
  }
  bar.classList.toggle('mini', mini);
  document.body.classList.toggle('mini-player', mini);
  $$('[data-act=min]', bar).forEach((b) => swap(b, 'down', mini ? '플레이어 펼치기' : '플레이어 최소화'));
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
  if (player.error && player.error !== lastError) toast(player.error);
  lastError = player.error;
  syncPlayButtons(); onTime();
}
let lastError = '';
function syncPlayButtons() {
  $$('.pack').forEach((p) => {
    const cur = player.current?.id === p.dataset.id;
    p.classList.toggle('out', cur); p.classList.toggle('spin', cur && player.playing);
  });
  $$('.pb', view).forEach((b) => {
    const cur = player.current, mine = b.dataset.act === 'track' ? cur?.id === b.dataset.id : !!cur && cur.album === b.dataset.id;
    const on = mine && player.playing;
    b.toggleAttribute('data-cur', mine);
    swap(b, on ? 'pause' : 'play', on ? '일시정지' : b.dataset.label);
  });
  setProg();
}
function setProg() {
  const d = player.duration, n = d ? (player.audio.currentTime / d) * 100 : 0;
  $$('[data-act=toggle], .pb[data-cur]').forEach((b) => b.style.setProperty('--prog', n.toFixed(2)));
}
let dragging = false;
function onTime() {
  if (!player.current) return;
  const d = player.duration, c = player.audio.currentTime;
  setProg();
  for (const r of [bar, listen]) {
    $$('.seek', r).forEach((s) => {
      if (!dragging) s.value = d ? (c / d) * 1000 : 0;
      s.style.setProperty('--p', `${s.value / 10}%`);
      s.setAttribute('aria-valuetext', `${fmt(c)} / ${fmt(d)}`);
    });
    if (!dragging) $$('[data-t=cur]', r).forEach((e) => { e.textContent = fmt(c); });
    $$('[data-t=dur]', r).forEach((e) => { e.textContent = fmt(d); });
  }
  mark();
}

// ── 싱크 가사 ───────────────────────────────────────
let follow = store.get('follow', true), lastLine = -2, handsOff = 0;
for (const e of ['wheel', 'touchmove']) addEventListener(e, () => { handsOff = Date.now() + 4000; }, { passive: true });
async function mark(force) {
  const t = player.current;
  if (!t) return;
  let ly;
  try { ly = await loadLyrics(t); } catch { return; }
  if (!ly.synced || player.current !== t) return;
  const i = lineAt(ly, player.audio.currentTime);
  if (i === lastLine && !force) return;
  lastLine = i;
  const hosts = [];
  if (page.type === 'track' && page.t === t) hosts.push([$('#ly'), null]);
  if (!listen.hidden) hosts.push([$('.lly', listen), $('.lly', listen)]);
  for (const [h, box] of hosts) {
    if (!h) continue;
    h.classList.add('live');
    $$('.ln.on', h).forEach((x) => x.classList.remove('on'));
    const el = $(`.ln[data-i="${i}"]`, h);
    if (!el) continue;
    el.classList.add('on');
    if (!follow || Date.now() < handsOff || player.audio.paused || (!box && !listen.hidden)) continue;
    const r = el.getBoundingClientRect(), behavior = calm.matches ? 'instant' : 'smooth';
    if (box) box.scrollTo({ top: box.scrollTop + r.top - box.getBoundingClientRect().top - box.clientHeight * 0.4, behavior });
    else scrollTo({ top: scrollY + r.top - innerHeight * 0.42, behavior });
  }
}

// ── 대기열 ──────────────────────────────────────────
function drawQueue() {
  queueBox.innerHTML = `<header><h2>재생 대기열</h2>${btn('queue', 'close', '대기열 닫기')}</header>
    <ol>${player.queue.map((t, i) => `<li${i === player.index ? ' aria-current="true"' : ''}>
      <button type="button" data-act="jump" data-n="${i}"><b>${esc(t.title)}</b><small>${esc(artistShort(t))}</small></button>
      ${i === player.index ? '<small>재생 중</small>' : btn('drop', 'close', `${esc(t.title)} 대기열에서 제거`, `data-n="${i}"`)}</li>`).join('')}</ol>`;
}
function toggleQueue(open = queueBox.hidden) {
  queueBox.hidden = !open;
  $$('[data-act=queue]', bar).forEach((b) => b.setAttribute('aria-expanded', open));
}

// ── 감상 모드 ───────────────────────────────────────
let listenLyrics = store.get('listenLyrics', true), opener = null;
function openListen(t) {
  if (t && player.current !== t) playTrack(t);
  if (!player.current) return;
  opener = document.activeElement;
  // 지원하지 않는 브라우저(iPhone 등)에서는 창 안에서 가득 채워 보여 준다
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  keepScroll(); history.pushState({ listen: true }, '', location.href);
  showListen();
}
function showListen() {
  if (!player.current) return;
  listen.hidden = false; toggleQueue(false);
  document.documentElement.classList.add('locked');
  view.inert = bar.inert = true;
  drawListen().then(() => $('[data-act=closelisten]', listen)?.focus());
}
let closing = false;
function closeListen() { if (closing || listen.hidden) return; closing = true; history.back(); }
// 전체 화면에서 Esc를 누르면 브라우저가 먼저 처리하므로 해제 신호를 받아 함께 닫는다
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) closeListen(); });
function hideListen() {
  listen.hidden = true; closing = false;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  document.documentElement.classList.remove('locked');
  view.inert = bar.inert = false;
  opener?.isConnected && opener.focus({ preventScroll: true });
}
async function drawListen() {
  const t = player.current;
  let ly = null;
  try { [ly] = await Promise.all([loadLyrics(t), themeCss(t.theme)]); } catch { /* 가사 없이 표시 */ }
  if (player.current !== t || listen.hidden) return;
  const sibs = albumTracks(t.album), album = sibs.length > 1, list = album ? sibs : player.queue;
  const keep = listen.contains(document.activeElement) && document.activeElement.dataset.act;
  paint(listen, t.theme); listen.dataset.track = t.slug;
  const has = !!ly?.sections.length, show = has && listenLyrics;
  listen.classList.toggle('with-lyrics', show);
  listen.innerHTML = `
    <div class="amb"></div>
    <header><div><h2>${esc(t.title)}</h2><p>${esc(artistShort(t))}</p></div><span>${has ? `<button type="button" class="tb" data-act="llyrics" aria-pressed="${show}">가사</button>` : ''}${ly?.synced ? `<button type="button" class="tb" data-act="follow" aria-pressed="${follow}">자동 스크롤</button>` : ''}${btn('closelisten', 'close', '큰 화면 닫기 (Esc)')}</span></header>
    <div class="stage"><div class="lc">${pack(t)}</div>
      ${show ? `<div class="lly" tabindex="0" aria-label="가사">${renderLyrics(ly, currentMode(ly))}</div>` : `<div class="ltl"><h3>${album ? esc(t.albumObj.title) : '재생 대기열'}</h3><ol>${list.map((x) => `<li${x === t ? ' aria-current="true"' : ''}><button type="button" data-act="pick" data-id="${esc(x.id)}"${playable(x) ? '' : ' disabled'}><b>${esc(x.title)}</b><small>${esc(artistShort(x))}</small><i>${fmt(x.duration)}</i></button></li>`).join('')}</ol></div>`}
    </div>
    <div class="deck"><input class="seek" type="range" min="0" max="1000" value="0" aria-label="재생 위치">
      <span class="time"><span data-t="cur"></span> / <span data-t="dur"></span></span>
      <div class="ctl">${btn('shuffle', 'shuffle', '셔플')}${btn('prev', 'prev', '이전 곡')}${btn('toggle', 'play', '재생')}${btn('next', 'next', '다음 곡')}${btn('repeat', 'repeat', '반복')}</div>
      <span class="vol">${btn('mute', 'volume', '음소거')}<input class="volr" type="range" min="0" max="1" step="0.01" aria-label="볼륨"></span></div>`;
  if (t.cover) $('.amb', listen).style.backgroundImage = `url("${new URL(t.coverThumb || t.cover, document.baseURI).href}")`;
  $('.pack', listen).getBoundingClientRect(); // CD가 들어간 상태를 먼저 그려 나오는 움직임을 보인다

  onState(); mark(true);
  if (keep) $(`[data-act=${keep}]`, listen)?.focus();
}

// ── 입력 ────────────────────────────────────────────
const ACT = {
  track: (b) => playTrack(db.tracks.find((t) => t.id === b.dataset.id)),
  album: (b) => playAlbum(b.dataset.id),
  fold: (b) => fold(b.dataset.id),
  albumtoggle: (b) => (player.current?.album === b.dataset.id ? player.toggle() : playAlbum(b.dataset.id)),
  all: () => { const l = matched().filter(playable); player.start(l[0], l); },
  reset: () => { history.replaceState(history.state, '', ROOT); drawHome(); $('#q').focus(); },
  enqueue: () => toast(player.add(page.t) ? '대기열에 추가했습니다' : '이미 대기열에 있습니다'),
  share: async () => {
    const url = shareUrl(page.t);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: page.t.shortTitle || page.t.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    copy(url, '곡 주소를 복사했습니다');
  },
  embed: (b) => {
    const l = page.t.externalLinks.filter((x) => webUrl(x.url))[b.dataset.n];
    player.audio.pause();
    $('#embed').innerHTML = `<iframe src="${esc(embedUrl(l))}" title="${esc(l.label || '외부 음원')}" allow="encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
  },
  mode: (b) => { store.set('mode', b.dataset.mode); drawLyrics(); },
  smaller: () => setSize(size - 2), bigger: () => setSize(size + 2),
  copymode: () => { const m = currentMode(page.ly); copy(lyricsText(page.t, page.ly, m), `${MODES[m]} 가사를 복사했습니다`); },
  copyall: () => copy(lyricsText(page.t, page.ly, 'bilingual'), '가사 전체를 복사했습니다'),
  follow: () => { follow = !follow; store.set('follow', follow); handsOff = 0; $$('[data-act=follow]').forEach((x) => x.setAttribute('aria-pressed', follow)); mark(true); },
  toggle: () => player.toggle(), prev: () => player.prev(), next: () => player.next(),
  shuffle: () => { player.toggleShuffle(); toast(player.shuffle ? '셔플 켬' : '셔플 끔'); },
  repeat: () => { player.cycleRepeat(); toast({ off: '반복 없음', all: '전체 반복', one: '한 곡 반복' }[player.repeat]); },
  mute: () => player.toggleMute(),
  queue: () => toggleQueue(),
  jump: (b) => { const n = +b.dataset.n; n === player.index ? player.toggle() : player.load(n); },
  drop: (b) => player.remove(player.queue[b.dataset.n]),
  min: () => { mini = !mini; store.set('mini', mini); toggleQueue(false); onState(); },
  listen: (b) => openListen(bar.contains(b) ? null : page.t),
  closelisten: closeListen,
  llyrics: () => { listenLyrics = !listenLyrics; store.set('listenLyrics', listenLyrics); drawListen(); },
  pick: (b) => {
    const t = db.tracks.find((x) => x.id === b.dataset.id), n = player.queue.indexOf(t);
    if (t === player.current) player.toggle(); else if (n >= 0) player.load(n); else playTrack(t);
  },
};
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[data-link]');
  if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) { e.preventDefault(); toggleQueue(false); go(link.href); return; }
  const b = e.target.closest('[data-act]');
  if (b) { ACT[b.dataset.act]?.(b); return; }
  const ln = e.target.closest('.ln[data-time]');
  if (ln && !String(getSelection())) seekLine(ln);
});
function seekLine(ln) { handsOff = 0; playTrack(listen.contains(ln) ? player.current : page.t, Math.max(0, ln.dataset.time - LEAD)); }
document.addEventListener('input', (e) => {
  if (e.target.matches('.volr')) player.setVolume(+e.target.value);
  if (e.target.matches('.seek')) {
    dragging = true;
    e.target.style.setProperty('--p', `${e.target.value / 10}%`);
    $$('[data-t=cur]').forEach((x) => { x.textContent = fmt((e.target.value / 1000) * player.duration); });
  }
});
document.addEventListener('change', (e) => {
  if (e.target.matches('.seek')) { player.seek((e.target.value / 1000) * player.duration); dragging = false; }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!queueBox.hidden) toggleQueue(false); else closeListen(); return; }
  if (e.target.matches('.ln[data-time]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); seekLine(e.target); return; }
  if (e.key === ' ' && player.current && !e.target.closest('input,select,textarea,button,a')) { e.preventDefault(); player.toggle(); }
  if (e.key === 'Tab' && !listen.hidden) {
    const f = $$('button:not(:disabled),input,[tabindex="0"]', listen).filter((x) => x.offsetParent), a = f[0], z = f.at(-1);
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});
player.addEventListener('track', onTrack);
player.addEventListener('queue', drawQueue);
player.addEventListener('state', onState);
player.addEventListener('time', onTime);
// timeupdate 는 1초에 네 번쯤만 오므로, 재생 중에는 화면이 그려질 때마다 가사 위치를 확인한다
let beat = 0;
const pulse = () => { beat = player.playing ? requestAnimationFrame(pulse) : 0; mark(); };
player.addEventListener('state', () => { if (player.playing && !beat) pulse(); });

// ── 시작 ────────────────────────────────────────────
drawPlayer();
load().then(() => { if (history.state?.listen) history.replaceState({}, ''); return route(history.state?.y || 0); }).catch((e) => {
  console.error(e);
  view.innerHTML = `<div class="notice"><p>데이터를 불러오지 못했습니다.</p><p>${esc(e.message)}</p></div>`;
});
