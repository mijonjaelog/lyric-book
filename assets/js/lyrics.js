// 가사 읽기 · 싱크 연결 · 표시 · 복사
import { getFile, esc, artistName } from './data.js';

export const MODES = { original: 'ORIGINAL', translation: 'TRANSLATION', bilingual: 'BILINGUAL' };
const cache = new Map();

// TXT 원고: [구간] / 원문 / (한국어 번역)
export function parseText(text) {
  const sections = [];
  let sec = null, prev = null, blank = false;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { prev = null; blank = true; continue; }
    const head = line.match(/^\[(.+)\]$/);
    if (head) { sections.push(sec = { label: head[1], lines: [] }); prev = null; continue; }
    if (!sec) sections.push(sec = { label: '', lines: [] });
    const tr = line.match(/^\((.*[가-힣].*)\)$/);
    if (tr && prev) { prev.translation = tr[1]; prev = null; continue; }
    sec.lines.push(prev = { original: line, translation: null, gap: blank && sec.lines.length > 0 });
    blank = false;
  }
  return { sections };
}

export function parseLrc(text) {
  const out = [];
  let untimed = false; // 시간 없이 자리만 적어 둔 줄이 있으면 파일에 적힌 순서를 지킨다
  const offset = Number(text.match(/^\[offset:\s*([+-]?\d+)\s*\]/im)?.[1] || 0) / 1000;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d+):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!stamps.length) {
      if (line.trim() && !/^\s*\[[a-z#]+:.*\]\s*$/i.test(line)) { untimed = true; out.push({ time: null, text: line.trim() }); }
      continue;
    }
    const body = line.replace(/\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
    for (const s of stamps) out.push({ time: Math.max(0, +s[1] * 60 + parseFloat(s[2].replace(':', '.')) - offset), text: body });
  }
  return untimed ? out : out.sort((a, b) => a.time - b.time);
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// 타임스탬프를 가사 줄에 순서대로 연결. 짝이 없는 줄에는 시간을 만들어 넣지 않는다.
function attachSync(lines, entries) {
  let at = 0;
  for (const e of entries) {
    const timed = Number.isFinite(e.time);
    if (Number.isInteger(e.line)) { if (timed && lines[e.line]) lines[e.line].time = e.time; continue; }
    const key = norm(e.text);
    if (!key) continue;
    const i = lines.findIndex((l, n) => n >= at && norm(l.original) === key);
    if (i < 0) continue;
    if (timed) lines[i].time = e.time;
    at = i + 1;
  }
}

export function loadLyrics(t) {
  if (!cache.has(t.id)) {
    const job = read(t);
    job.catch(() => cache.delete(t.id));
    cache.set(t.id, job);
  }
  return cache.get(t.id);
}

async function read(t) {
  if (!t.lyrics) return { sections: [], lines: [], total: 0, translated: 0, synced: false };
  const res = await getFile(t.lyrics);
  const data = /\.txt$/i.test(t.lyrics) ? parseText(await res.text()) : await res.json();
  const lines = [];
  for (const s of data.sections) for (const l of s.lines) { l.i = lines.length; lines.push(l); }
  if (t.lyricsSync) {
    try {
      const r = await getFile(t.lyricsSync);
      const raw = /\.json$/i.test(t.lyricsSync) ? await r.json() : parseLrc(await r.text());
      attachSync(lines, Array.isArray(raw) ? raw : raw.lines || []);
    } catch (e) { console.warn('[lyric-book] 싱크 가사를 읽지 못해 일반 가사로 표시합니다.', e); }
  }
  return {
    ...data, lines, total: lines.length,
    translated: lines.filter((l) => l.translation).length,
    synced: lines.some((l) => l.time != null),
  };
}

export function renderLyrics(ly, mode, lang = ly.language || 'und') {
  return ly.sections.map((s) => `<section class="sec">
    <h3>${esc(s.label)}</h3>
    <div class="lines">${s.lines.map((l) => {
      const o = `<span class="o${l.mark === 'strike' ? ' strike' : ''}" lang="${esc(lang)}">${esc(l.original)}</span>`;
      const tr = l.translation;
      let body = o;
      if (mode === 'translation') body = tr ? `<span class="t" lang="ko">${esc(tr)}</span>` : o.replace('class="o', 'class="untranslated o');
      else if (mode === 'bilingual' && tr) body = `${o}<span class="t" lang="ko">(${esc(tr)})</span>`;
      const seek = l.time != null ? ` role="button" tabindex="0" data-time="${l.time}"` : '';
      return `<p class="ln${l.gap ? ' gap' : ''}" data-i="${l.i}"${seek}>${body}</p>`;
    }).join('')}</div></section>`).join('');
}

export function lyricsText(t, ly, mode) {
  const body = ly.sections.map((s) => [s.label && `[${s.label}]`, ...s.lines.flatMap((l) => {
    if (mode === 'original') return [l.original];
    if (mode === 'translation') return [l.translation || l.original];
    return l.translation ? [l.original, `(${l.translation})`] : [l.original];
  })].filter(Boolean).join('\n')).join('\n\n');
  return `${t.title}${t.subtitle ? ` — ${t.subtitle}` : ''}\n${artistName(t) ? `${artistName(t)}\n` : ''}\n${body}\n`;
}

// 손으로 찍은 시간은 실제 노래보다 조금 늦으므로 그만큼 먼저 켠다 (초)
export const LEAD = 0.2;
// 현재 시간에 해당하는 줄 번호 (없으면 -1)
export function lineAt(ly, time) {
  let hit = -1, best = -1;
  for (const l of ly.lines) if (l.time != null && l.time <= time + LEAD && l.time >= best) { best = l.time; hit = l.i; }
  return hit;
}
