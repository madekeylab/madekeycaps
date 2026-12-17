// 공통 유틸 — 모든 외부 데이터는 esc() 또는 textContent 로만 화면에 넣습니다.
export const CDN = 'https://cdn.keycap-archivist.com/keycaps/';
const ID = /^[0-9a-f]{6,12}$/;
export const SLUG = /^[a-z0-9-]{1,60}$/;
export const isId = v => ID.test(String(v || ''));
export const thumb = id => isId(id) ? CDN + '250/' + id + '.jpg' : '';
export const full = id => isId(id) ? CDN + id + '.jpg' : '';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
// 링크는 http(s) 만 허용 (javascript:, data: 차단)
export const safeUrl = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
export const num = n => Number(n || 0).toLocaleString('ko-KR');
export const won = n => num(n) + '원';
export const uid6 = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');

export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

const MONTH = ['', '1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'];
export const fmtDate = (d, t) => {
  if (t) { const y = Math.floor(t / 100), m = t % 100; return m ? `${y}년 ${MONTH[m]}` : `${y}년`; }
  return d || '';
};
export const fmtTime = iso => { try { return new Date(iso).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
export const years = m => m.y0 ? (m.y0 === m.y1 ? `${m.y0}` : `${m.y0}–${m.y1}`) : '';
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const img = (id, alt, lazy = true) => isId(id) ? `<img src="${thumb(id)}" alt="${esc(alt)}" ${lazy ? 'loading="lazy"' : ''} decoding="async">` : '';

export const COUNTRIES = { kr: '대한민국', us: '미국', vn: '베트남', id: '인도네시아', ca: '캐나다', br: '브라질', fr: '프랑스', th: '태국', sg: '싱가포르', cn: '중국', ph: '필리핀', jp: '일본', tw: '대만', gb: '영국', de: '독일', au: '호주', my: '말레이시아', hk: '홍콩' };
export const country = c => COUNTRIES[c] || (c ? c.toUpperCase() : '');
export const STEMS = { mx: 'MX', topre: 'Topre', alps: 'Alps', choc: 'Choc', tmx: 'Topre+MX', bs: 'BS' };
export const PHONE = /^01[016789][0-9]{7,8}$/;
export const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,}$/i;

export const IC = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  ig: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6"/></svg>',
  web: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h4l10 12h4M3 18h4l3-3.6M14 9.6L17 6h4M18 3l3 3-3 3M18 15l3 3-3 3"/></svg>',
  cart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11h10.2L20 8H6.2"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>',
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  cheer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.8z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  gallery: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18M5 20V9l7-5 7 5v11M9 20v-6h6v6"/></svg>',
  spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/></svg>'
};

// 토스트 알림
export function toast(msg, kind = '') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg;
  box.appendChild(t); setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
}

// 사용자에게 보여줄 오류 문구 (서버 내부 메시지를 그대로 노출하지 않음)
export function errMsg(e) {
  const m = String(e?.message || e || '');
  const map = [
    [/login required|로그인/, '로그인이 필요합니다.'],
    [/out of stock|재고/, '재고가 부족한 상품이 있습니다.'],
    [/unavailable|판매하지/, '판매가 끝난 상품이 있습니다.'],
    [/too many|limit/, '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.'],
    [/rate limit|email rate/i, '메일 발송 한도를 넘었습니다. 잠시 후 다시 시도해 주세요.'],
    [/admin only|permission|policy/i, '권한이 없습니다.'],
    [/cannot cancel|변경할 수 없/, '이미 처리된 주문은 취소할 수 없습니다.'],
    [/Failed to fetch|NetworkError/i, '네트워크 연결을 확인해 주세요.']
  ];
  for (const [re, txt] of map) if (re.test(m)) return txt;
  console.warn(e);
  return '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}
