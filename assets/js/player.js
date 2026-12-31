// 재생 상태를 가진 단일 오디오. 화면 전환과 무관하게 유지된다.
import { playable, artistShort } from './data.js';

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`lyricbook.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`lyricbook.${k}`, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } },
};
export { store };

const mix = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

class Player extends EventTarget {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = 'metadata';
    this.base = []; this.queue = []; this.index = -1;
    this.shuffle = store.get('shuffle', false);
    this.repeat = store.get('repeat', 'off'); // off | all | one
    this.error = '';
    this.audio.volume = Math.min(1, Math.max(0, Number(store.get('volume', 0.8)) || 0));
    const a = this.audio;
    for (const e of ['play', 'pause', 'waiting', 'playing', 'loadedmetadata', 'volumechange', 'durationchange']) a.addEventListener(e, () => this.emit('state'));
    for (const e of ['timeupdate', 'seeked']) a.addEventListener(e, () => this.emit('time'));
    a.addEventListener('ended', () => this.ended());
    a.addEventListener('error', () => { if (this.current) { this.error = '음원을 불러오지 못했습니다.'; this.emit('state'); } });
    this.mediaKeys();
  }
  emit(type) { this.dispatchEvent(new Event(type)); }
  get current() { return this.queue[this.index] || null; }
  get playing() { return !!this.current && !this.audio.paused; }
  get duration() { return Number.isFinite(this.audio.duration) ? this.audio.duration : this.current?.duration ?? NaN; }

  // list 안에서 track부터 재생
  start(track, list, at = 0) {
    this.base = list.filter(playable);
    if (!this.base.includes(track)) this.base.unshift(track);
    this.queue = this.shuffle ? [track, ...mix(this.base.filter((t) => t !== track))] : [...this.base];
    this.load(this.queue.indexOf(track), at);
  }
  load(i, at = 0, play = true) {
    this.index = i;
    this.error = '';
    this.audio.src = new URL(this.current.audioSrc, document.baseURI).href;
    if (at) this.seek(at);
    if (play) this.play();
    this.emit('track'); this.emit('state');
    this.meta();
  }
  play() {
    if (!this.current) return;
    if (this.error) { this.load(this.index); return; }
    this.audio.play().catch((e) => {
      if (e.name === 'AbortError') return;
      this.error = e.name === 'NotAllowedError' ? '재생 버튼을 한 번 더 눌러 주세요.' : '음원을 재생할 수 없습니다.';
      this.emit('state');
      if (e.name === 'NotAllowedError') this.error = '';
    });
  }
  toggle() { this.audio.paused ? this.play() : this.audio.pause(); }
  seek(s) {
    const go = () => { this.audio.currentTime = Math.max(0, Math.min(s, this.audio.duration || s)); };
    this.audio.readyState ? go() : this.audio.addEventListener('loadedmetadata', go, { once: true });
  }
  next(auto = false) {
    if (!this.current) return;
    if (this.index + 1 < this.queue.length) this.load(this.index + 1);
    else if (this.repeat === 'all' || !auto) {
      if (this.shuffle && this.queue.length > 1) {
        const last = this.current;
        do { this.queue = mix(this.queue); } while (this.queue[0] === last);
      }
      this.load(0);
    }
  }
  prev() {
    if (!this.current) return;
    if (this.audio.currentTime > 3 || this.queue.length === 1) { this.seek(0); return; }
    this.load((this.index - 1 + this.queue.length) % this.queue.length);
  }
  ended() {
    if (this.repeat === 'one') { this.audio.currentTime = 0; this.play(); } else this.next(true);
    this.emit('state');
  }
  toggleShuffle() {
    this.shuffle = !this.shuffle; store.set('shuffle', this.shuffle);
    const cur = this.current;
    if (cur) {
      this.queue = this.shuffle ? [cur, ...mix(this.base.filter((t) => t !== cur))] : [...this.base];
      this.index = this.queue.indexOf(cur);
    }
    this.emit('queue'); this.emit('state');
  }
  cycleRepeat() {
    this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat] || 'off';
    store.set('repeat', this.repeat); this.emit('state');
  }
  add(track) {
    if (this.queue.includes(track)) return false;
    this.base.push(track); this.queue.push(track);
    if (this.index < 0) this.load(0, 0, false);
    this.emit('queue');
    return true;
  }
  remove(track) {
    const i = this.queue.indexOf(track);
    if (i < 0 || i === this.index) return;
    this.queue.splice(i, 1);
    this.base = this.base.filter((t) => t !== track);
    if (i < this.index) this.index--;
    this.emit('queue');
  }
  setVolume(v) { this.audio.volume = v; this.audio.muted = v === 0; if (v) store.set('volume', v); }
  toggleMute() {
    this.audio.muted = !this.audio.muted;
    if (!this.audio.muted && !this.audio.volume) this.audio.volume = 0.5;
  }
  meta() {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    const t = this.current;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title, artist: artistShort(t), album: t.albumObj?.title || '',
      artwork: t.cover ? [{ src: new URL(t.cover, document.baseURI).href }] : [],
    });
  }
  mediaKeys() {
    if (!('mediaSession' in navigator)) return;
    const on = (k, f) => { try { navigator.mediaSession.setActionHandler(k, f); } catch { /* 미지원 */ } };
    on('play', () => this.play()); on('pause', () => this.audio.pause());
    on('previoustrack', () => this.prev()); on('nexttrack', () => this.next());
    on('seekto', (d) => this.seek(d.seekTime));
  }
}
export const player = new Player();
