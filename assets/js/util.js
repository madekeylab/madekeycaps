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
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4"/></svg>',
  tag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/></svg>',
  collab: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/></svg>',
  team: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.5 20c.8-3.3 2.9-5 5.5-5s4.7 1.7 5.5 5M10.5 20c.8-3.3 2.9-5 5.5-5s4.7 1.7 5.5 5"/></svg>',
  camera: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3.5L9 5h6l1.5 2H20v12H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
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
    [/payout account required/, '판매하려면 먼저 정산 계좌를 등록해 주세요.'],
    [/maker only/, '작가 계정만 할 수 있어요. 판매 › 작가 계정에서 신청해 주세요.'],
    [/own listing/, '내가 올린 상품은 살 수 없어요.'],
    [/per user limit|invalid qty/, '1인 신청 한도를 넘었습니다.'],
    [/refund account required/, '목표 미달로 취소될 때 돌려받을 환불 계좌를 적어 주세요.'],
    [/opens too soon/, '오픈 일시는 지금부터 12시간 이후로 정해 주세요.'],
    [/has entries/, '이미 신청자가 있어 조건을 바꿀 수 없어요. 취소만 할 수 있습니다.'],
    [/locked/, '오픈이 지났거나 결과가 나온 공제는 고칠 수 없어요.'],
    [/tracking required/, '송장 번호(택배사 포함)를 적어 주세요.'],
    [/cw_id required|grade required/, '판매할 작품과 상태를 골라 주세요.'],
    [/invalid photo/, '사진을 다시 올려 주세요.'],
    [/daily limit reached/, '하루 등록 한도를 넘었습니다. 내일 다시 시도해 주세요.'],
    [/Token has expired or is invalid|otp_expired|invalid.*otp/i, '인증번호가 맞지 않거나 시간이 지났어요. 다시 받아 주세요.'],
    [/phone provider|sms provider|Unsupported phone|phone.*disabled|Phone signups are disabled/i, '문자 인증이 아직 준비되지 않았어요. 이메일로 로그인해 주세요.'],
    [/only request this after|security purposes/i, '잠시 후에 다시 요청해 주세요.'],
    [/login required|로그인/, '로그인이 필요합니다.'],
    [/out of stock|재고/, '재고가 부족한 상품이 있습니다.'],
    [/unavailable|판매하지/, '지금은 신청·구매할 수 없는 상태입니다.'],
    [/too many|limit/, '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.'],
    [/rate limit|email rate/i, '메일 발송 한도를 넘었습니다. 잠시 후 다시 시도해 주세요.'],
    [/admin only|permission|policy/i, '권한이 없습니다.'],
    [/cannot cancel|변경할 수 없/, '이미 처리된 주문은 취소할 수 없습니다.'],
    [/cannot update|not yours/, '지금 상태에서는 바꿀 수 없어요.'],
    [/Failed to fetch|NetworkError/i, '네트워크 연결을 확인해 주세요.']
  ];
  for (const [re, txt] of map) if (re.test(m)) return txt;
  console.warn(e);
  return '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

// 판매 상품 표기
export const GRADES = { mint: '미사용·새것 같음', good: '사용감 적음', used: '사용감 있음', flaw: '하자 있음' };
export const condLabel = p => p.condition === 'used' ? '중고' : '새제품';
export const sellerLabel = p => p.condition === 'used' ? (p.seller_id ? '회원 중고' : 'Madekeycaps 중고') : (p.seller_id ? '작가 직판' : 'Madekeycaps');
export const condBadge = p => `<span class="cond ${p.condition === 'used' ? 'used' : 'new'}">${condLabel(p)}</span>`;

// 사진 줄이기 + 위치정보(EXIF) 제거: 캔버스로 다시 그려 JPEG 로 저장
export async function shrinkImage(file, max = 1280, q = 0.82) {
  if (!/^image\/(jpeg|png|webp|heic|heif|gif)$/i.test(file.type) || file.size > 20 * 1024 * 1024) throw new Error('사진 파일(20MB 이하)만 올릴 수 있어요.');
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  let blob, qq = q;
  do { blob = await new Promise(res => c.toBlob(res, 'image/jpeg', qq)); qq -= 0.12; } while (blob && blob.size > 950 * 1024 && qq > 0.3);
  if (!blob) throw new Error('사진을 처리하지 못했어요.');
  return blob;
}
// datetime-local 입력값 <-> ISO
export const toLocalInput = iso => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
export const fromLocalInput = v => v ? new Date(v).toISOString() : '';
export function untilText(iso) {
  const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return '';
  const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
  return d ? `${d}일 ${h}시간` : h ? `${h}시간 ${m}분` : `${m}분`;
}
export const fmtShort = iso => { try { return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
export const b64uToBytes = s => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(t + '==='.slice((t.length + 3) % 4)), c => c.charCodeAt(0)); };
export const bytesToB64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
