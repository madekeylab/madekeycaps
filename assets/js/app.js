import { $, $$, esc, safeUrl, num, won, store, fmtDate, fmtTime, years, shuffle, img, thumb, full, isId, SLUG, IC, country, STEMS, PHONE, EMAIL, toast, errMsg, GRADES, condBadge, sellerLabel } from './util.js';
import { api, auth } from './backend.js';
import { logView, quiz, buildProfile, recommend, topMakers } from './reco.js';
import { viewAtlas } from './atlas.js';
import { viewAdmin } from './admin.js';
import { viewSell } from './market.js';
import { viewGB, gbCard, ENTRY } from './groupbuy.js';
import { registerSW, pushState, enablePush, disablePush, demoLocalNotify } from './push.js';

// 다른 사이트가 iframe 으로 감싸 클릭을 가로채는 것(클릭재킹) 방지
if (window.top !== window.self) { document.documentElement.hidden = true; try { window.top.location = window.self.location.href; } catch {} }

const main = $('#main');
const PAGE = 96;

/* ===================== 상태 ===================== */
let INDEX = null;
const BY = new Map(), CACHE = new Map();
const S = {
  favs: store.get('aa.favs', []),   // 로그아웃 상태 수집함 (로그인하면 서버로 옮김)
  owned: [], follows: [], products: [], prices: {}, counts: {}, gbs: [], unread: 0,
  cart: store.get('mk.cart', []),
  home: { q: '', cc: '', sort: 'name', az: '', scroll: 0 }
};
const favIds = () => new Set(S.favs.map(f => f.i));
const ownIds = () => new Set(S.owned.map(f => f.i));
// 한 작품(컬러웨이)의 판매 목록: 새제품 먼저, 싼 순
const listingsFor = cw => S.products.filter(p => p.cw_id === cw && p.active).sort((a, b) => (a.condition === 'used') - (b.condition === 'used') || (b.stock > 0) - (a.stock > 0) || a.price - b.price);
function stockSummary(cw) {
  const l = listingsFor(cw).filter(p => p.stock > 0);
  if (!l.length) return null;
  const sum = c => l.filter(p => (p.condition === 'used') === c).reduce((a, p) => a + p.stock, 0);
  return { nNew: sum(false), nUsed: sum(true), min: Math.min(...l.map(p => p.price)) };
}
const photoUrl = p => api.photos.url(p);
const makerName = slug => BY.get(slug)?.name || slug;
const styleName = g => INDEX?.styles?.[g] || '';
const followed = slug => S.follows.some(f => f.maker_slug === slug);

async function loadIndex() {
  const r = await fetch('data/makers.json', { credentials: 'omit' });
  if (!r.ok) throw new Error('index');
  INDEX = await r.json();
  INDEX.makers.forEach(m => BY.set(m.slug, m));
}
async function loadMaker(slug) {
  if (!SLUG.test(slug)) throw new Error('bad slug');
  if (CACHE.has(slug)) return CACHE.get(slug);
  const r = await fetch('data/makers/' + slug + '.json', { credentials: 'omit' });
  if (!r.ok) throw new Error('maker');
  const d = await r.json(); CACHE.set(slug, d); return d;
}
async function findItem(slug, cw) {
  const m = await loadMaker(slug);
  for (const s of m.sculpts) for (const c of s.cw) if (c.i === cw) return { ...c, sc: s.n, sid: s.i, m: slug, sculpt: s, maker: m };
  return null;
}
const slim = it => ({ i: it.i, n: it.n, sc: it.sc, m: it.m, sid: it.sid, d: it.d, t: it.t, c: it.c, st: it.st, nw: it.nw });

async function loadShared() {
  const [p, pr, c, g] = await Promise.allSettled([api.products.list(), api.prices.all(), api.follows.counts(), api.gb.list()]);
  S.products = p.value || []; S.prices = pr.value || {}; S.counts = c.value || {}; S.gbs = g.value || [];
}
async function refreshUnread() {
  if (!auth.user) { S.unread = 0; return; }
  try { S.unread = await api.notifications.unread(); } catch { S.unread = 0; }
}
async function loadUserData() {
  if (!auth.user) { S.owned = []; S.follows = []; S.favs = store.get('aa.favs', []); return; }
  try {
    const local = store.get('aa.favs', []);
    if (local.length) { for (const f of local) await api.favorites.add(f); store.set('aa.favs', []); }
    const [f, o, fo] = await Promise.all([api.favorites.list(), api.collection.list(), api.follows.list()]);
    S.favs = f; S.owned = o; S.follows = fo;
    await refreshUnread();
  } catch (e) { toast(errMsg(e), 'bad'); }
}

/* ===================== 헤더 ===================== */
function renderHeader() {
  const u = auth.user;
  const cartN = S.cart.reduce((a, c) => a + c.qty, 0);
  $('#cartBtn').innerHTML = `${IC.cart}<span class="sr">장바구니</span>${cartN ? `<span class="badge">${cartN}</span>` : ''}`;
  $('#favCount').hidden = !S.favs.length; $('#favCount').textContent = S.favs.length;
  const nNew = myMakersNew().length;
  $('#userArea').innerHTML = u
    ? `<a class="icon-btn" href="#/alerts" aria-label="알림${S.unread ? ` ${S.unread}건` : ''}">${IC.bell}${S.unread ? `<span class="badge">${S.unread > 99 ? '99+' : S.unread}</span>` : ''}</a>
       <a class="atlas-btn" href="#/atlas">${IC.gallery}<span>My Atlas</span>${nNew ? `<span class="badge new">NEW</span>` : ''}</a>
       <details class="menu"><summary aria-label="내 계정">${IC.user}</summary>
        <div class="menu-pop">
          <p class="menu-mail">${esc(auth.contact)}${auth.isAdmin ? ' · 관리자' : auth.makerSlug ? ` · ${esc(makerName(auth.makerSlug))} 작가` : ''}</p>
          <a href="#/atlas">My Atlas</a><a href="#/alerts">알림함</a><a href="#/orders">주문·신청 내역</a><a href="#/sell/sales">판매 관리</a><a href="#/account">내 정보·알림 설정</a>
          ${auth.isAdmin ? '<a href="#/admin">관리자</a>' : ''}
          <button type="button" id="logout">로그아웃</button>
        </div></details>`
    : `<button class="btn sm" id="loginBtn" type="button">로그인</button>`;
  $('#logout')?.addEventListener('click', async () => { await api.auth.signOut(); toast('로그아웃했습니다'); location.hash = '#/'; });
  $('#loginBtn')?.addEventListener('click', () => openLogin());
  $('#demoBar').hidden = api.mode !== 'demo';
}
function myMakersNew() {
  if (!INDEX || !auth.user) return [];
  const built = INDEX.built ? new Date(String(INDEX.built).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3T00:00:00')) : new Date(0);
  return S.follows.filter(f => BY.get(f.maker_slug)?.nn && new Date(f.last_seen_at) < built).map(f => f.maker_slug);
}

/* ===================== 로그인 ===================== */
function openLogin(next) {
  const d = $('#dlg'), demo = api.mode === 'demo';
  let tab = store.get('mk.loginTab', 'phone');
  const demoOpts = demo ? `<div class="demo-opts"><label class="chk"><input type="checkbox" name="admin"> 관리자 화면도 체험 (데모 전용)</label>
      <label class="chk"><input type="checkbox" name="maker"> 작가 계정으로 체험 <select name="mslug" aria-label="체험할 작가">${INDEX.makers.slice(0, 400).map(m => `<option value="${esc(m.slug)}">${esc(m.name)}</option>`).join('')}</select></label></div>` : '';
  const opts = f => demo ? { admin: f.admin?.checked, maker: f.maker?.checked ? f.mslug.value : '' } : {};
  const done = () => { d.close(); toast('로그인했습니다'); if (next) location.hash = next; };
  function draw() {
    d.innerHTML = `<div class="dlg-in">
      <h2>로그인 · 가입</h2>
      <div class="seg tabs2" role="tablist"><button type="button" role="tab" data-t="phone" aria-selected="${tab === 'phone'}" class="${tab === 'phone' ? 'on' : ''}">휴대폰 문자 인증</button><button type="button" role="tab" data-t="email" aria-selected="${tab === 'email'}" class="${tab === 'email' ? 'on' : ''}">이메일 링크</button></div>
      ${tab === 'phone' ? `<form id="phForm" novalidate>
        <p class="mute">휴대폰으로 받은 6자리 인증번호를 입력하면 바로 로그인돼요. 처음이면 자동으로 가입됩니다.</p>
        <div class="row nowrap"><label class="fld grow"><span>휴대폰 번호</span><input name="phone" inputmode="numeric" autocomplete="tel" maxlength="13" placeholder="01012345678" required></label>
        <button class="btn ghost" type="button" id="sendOtp">인증번호 받기</button></div>
        <label class="fld" id="otpWrap" hidden><span>인증번호 6자리</span><input name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"></label>
        <p class="fine" id="otpHint"></p>
        ${demoOpts}
        <p class="err" id="loginErr" role="alert"></p>
        <div class="dlg-act"><button class="btn ghost" type="button" data-x>닫기</button><button class="btn" type="submit" id="verify" disabled>확인</button></div>
      </form>` : `<form id="loginForm" novalidate>
        <p class="mute">${demo ? '데모 모드입니다. 이메일만 입력하면 이 브라우저에서 바로 로그인됩니다.' : '이메일로 받은 로그인 링크를 누르면 바로 로그인됩니다. 비밀번호가 필요 없어요.'}</p>
        <label class="fld"><span>이메일</span><input type="email" name="email" required maxlength="254" autocomplete="email" inputmode="email"></label>
        ${demoOpts}
        <p class="err" id="loginErr" role="alert"></p>
        <div class="dlg-act"><button class="btn ghost" type="button" data-x>닫기</button><button class="btn" type="submit">${demo ? '로그인' : '로그인 링크 받기'}</button></div>
      </form>`}
      <p class="fine">로그인하면 수집·My Atlas·주문·판매 내역이 계정에 저장됩니다. 연락처는 로그인·거래 안내에만 사용합니다.</p></div>`;
    $$('[data-x]', d).forEach(x => x.addEventListener('click', () => d.close()));
    $$('[data-t]', d).forEach(x => x.addEventListener('click', () => { tab = x.dataset.t; store.set('mk.loginTab', tab); draw(); }));
    if (tab === 'phone') bindPhone(); else bindEmail();
  }
  function bindPhone() {
    const f = $('#phForm'), err = $('#loginErr'); let sentTo = '', timer = 0;
    $('#sendOtp').addEventListener('click', async () => {
      const ph = f.phone.value.replace(/\D/g, '');
      if (!PHONE.test(ph)) { err.textContent = '휴대폰 번호를 확인해 주세요. (예: 01012345678)'; return; }
      const b = $('#sendOtp'); b.disabled = true; err.textContent = '';
      try {
        const r = await api.auth.phoneSend(ph);
        sentTo = ph; $('#otpWrap').hidden = false; $('#verify').disabled = false; f.otp.focus();
        $('#otpHint').textContent = r.demo ? `데모 모드: 인증번호는 ${r.demo} 입니다.` : `${ph.replace(/^(\d{3})(\d+)(\d{4})$/, '$1-$2-$3')} 로 보냈어요. 5분 안에 입력해 주세요.`;
        let left = 60; clearInterval(timer);
        timer = setInterval(() => { left--; b.textContent = left > 0 ? `다시 받기 (${left})` : '다시 받기'; if (left <= 0) { clearInterval(timer); b.disabled = false; } }, 1000);
      } catch (e) { err.textContent = errMsg(e); b.disabled = false; }
    });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const code = f.otp.value.replace(/\D/g, '');
      if (!sentTo) { err.textContent = '먼저 인증번호를 받아 주세요.'; return; }
      if (!/^\d{6}$/.test(code)) { err.textContent = '인증번호 6자리를 입력해 주세요.'; return; }
      $('#verify').disabled = true;
      try { await api.auth.phoneVerify(sentTo, code, opts(f)); clearInterval(timer); done(); }
      catch (ex) { err.textContent = errMsg(ex); $('#verify').disabled = false; }
    });
  }
  function bindEmail() {
    $('#loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, email = f.email.value.trim();
      if (!EMAIL.test(email)) { $('#loginErr').textContent = '이메일 주소를 확인해 주세요.'; return; }
      f.querySelector('[type=submit]').disabled = true;
      try {
        const r = await api.auth.signIn(email, opts(f));
        if (r.sent) { f.innerHTML = `<h3>메일을 확인해 주세요</h3><p><b>${esc(email)}</b> 으로 로그인 링크를 보냈습니다. 같은 브라우저에서 링크를 열어 주세요.</p><div class="dlg-act"><button class="btn" type="button" data-x>확인</button></div>`; $('[data-x]', f).addEventListener('click', () => d.close()); }
        else done();
      } catch (err) { $('#loginErr').textContent = errMsg(err); f.querySelector('[type=submit]').disabled = false; }
    });
  }
  draw();
  d.showModal();
}
function needLogin(next) { if (auth.user) return false; openLogin(next); toast('로그인이 필요합니다'); return true; }

/* ===================== 수집 / 보유 / 응원 / 장바구니 ===================== */
async function toggleFav(it) {
  const on = favIds().has(it.i);
  if (auth.user) {
    try { on ? await api.favorites.remove(it.i) : await api.favorites.add(slim(it)); } catch (e) { return toast(errMsg(e), 'bad'); }
  }
  S.favs = on ? S.favs.filter(f => f.i !== it.i) : [slim(it), ...S.favs];
  if (!auth.user) store.set('aa.favs', S.favs);
  toast(on ? '수집에서 뺐습니다' : '수집에 담았습니다');
  renderHeader(); paintMarks();
}
async function toggleOwn(it) {
  if (needLogin()) return;
  const on = ownIds().has(it.i);
  try {
    if (on) { await api.collection.remove(it.i); S.owned = S.owned.filter(o => o.i !== it.i); }
    else { await api.collection.add(slim(it)); S.owned.push({ ...slim(it), src: 'manual' }); await follow(it.m, true); }
    toast(on ? 'My Atlas 에서 뺐습니다' : 'My Atlas 전시실에 올렸습니다');
  } catch (e) { toast(errMsg(e), 'bad'); }
  paintMarks();
}
async function follow(slug, quiet) {
  if (followed(slug)) return;
  await api.follows.add(slug);
  S.follows.push({ maker_slug: slug, last_seen_at: new Date().toISOString() });
  S.counts[slug] = (S.counts[slug] || 0) + 1;
  if (!quiet) toast(`${makerName(slug)} 작가를 응원합니다`);
  renderHeader();
}
function addToCart(pid, qty = 1) {
  const p = S.products.find(x => x.id === pid);
  if (!p || !p.active || p.stock < 1) return toast('품절된 상품입니다', 'bad');
  const c = S.cart.find(x => x.id === pid);
  const q = Math.min(p.stock, 5, (c?.qty || 0) + qty);
  if (c) c.qty = q; else S.cart.push({ id: pid, qty: q });
  store.set('mk.cart', S.cart); renderHeader(); toast('장바구니에 담았습니다');
}
// 화면에 보이는 카드의 하트·보유 표시 갱신
function paintMarks() {
  const F = favIds(), O = ownIds();
  $$('.cw[data-i]').forEach(el => {
    el.classList.toggle('is-fav', F.has(el.dataset.i));
    el.classList.toggle('is-own', O.has(el.dataset.i));
  });
  $$('[data-fav]').forEach(b => { const on = F.has(b.dataset.fav); b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = on ? '수집함' : '수집'; });
  $$('[data-own]').forEach(b => { const on = O.has(b.dataset.own); b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = on ? '보유 중' : '보유 작품 등록'; });
}

/* ===================== 카드 / 그리드 ===================== */
// 카드에 판매 수량 표시: 새제품·중고 개수 + 최저가
function priceTag(it) {
  const s = stockSummary(it.i);
  if (!s) return '';
  return `<span class="ptag">${won(s.min)}~</span><span class="qtags">${s.nNew ? `<i class="cond new">새 ${s.nNew}</i>` : ''}${s.nUsed ? `<i class="cond used">중고 ${s.nUsed}</i>` : ''}</span>`;
}
function cwCard(it, idx, sub) {
  const F = favIds(), O = ownIds();
  return `<a class="cw${F.has(it.i) ? ' is-fav' : ''}${O.has(it.i) ? ' is-own' : ''}" href="#/item/${esc(it.m)}/${esc(it.i)}" data-i="${esc(it.i)}" data-k="${idx}">
    <div class="ph">${img(it.i, it.n || it.sc)}</div>
    <span class="heart" aria-hidden="true">${IC.heart}</span>
    ${it.nw ? '<span class="nw">NEW</span>' : it.c ? `<span class="lim">${esc(it.c)}개</span>` : ''}
    ${priceTag(it)}
    <span><span class="t">${esc(it.n || '이름 미상')}</span><span class="s">${esc(sub(it))}</span>${it.why ? `<span class="why">${esc(it.why)}</span>` : ''}</span>
  </a>`;
}
let pager = null;
function pagedGrid(box, items, sub, cls = '') {
  if (pager) pager.disconnect();
  let shown = 0;
  const grid = document.createElement('div'); grid.className = 'grid ' + cls;
  const more = document.createElement('div'); more.className = 'more';
  box.replaceChildren(grid, more);
  const step = () => {
    const next = items.slice(shown, shown + PAGE);
    grid.insertAdjacentHTML('beforeend', next.map((it, j) => cwCard(it, shown + j, sub)).join(''));
    shown += next.length;
    more.innerHTML = shown < items.length ? `<button class="btn ghost" type="button">더 보기 (${num(items.length - shown)}점 남음)</button>` : '';
  };
  more.addEventListener('click', e => { if (e.target.closest('button')) step(); });
  grid.addEventListener('click', e => {
    const c = e.target.closest('.cw'); if (!c || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); openLB(items, +c.dataset.k);
  });
  step();
  pager = new IntersectionObserver(es => { if (es[0].isIntersecting && shown < items.length) step(); }, { rootMargin: '800px' });
  pager.observe(more);
}
const subMakerSculpt = it => [makerName(it.m), it.sc].filter(Boolean).join(' · ');
function makerCard(m) {
  return `<a class="mk" href="#/maker/${esc(m.slug)}">
    <div class="mk-tray n${m.cov.length}">${m.cov.map(i => `<div class="c">${img(i, m.name)}</div>`).join('')}</div>
    ${m.nn ? '<span class="nw mk-nw">NEW</span>' : ''}
    <div class="mk-b">
      <h3>${esc(m.name)}</h3>
      <span class="ig">${m.igh ? '@' + esc(m.igh) : '&nbsp;'}</span>
      <span class="meta"><span>조각 ${num(m.ns)}</span><span>컬러웨이 ${num(m.nc)}</span>${m.cc ? `<span>${esc(country(m.cc))}</span>` : ''}${S.counts[m.slug] ? `<span>응원 ${num(S.counts[m.slug])}</span>` : ''}</span>
    </div></a>`;
}
function linkBtns(m) {
  const b = [], ig = safeUrl(m.ig), web = safeUrl(m.web), dc = safeUrl(m.dc), src = safeUrl(m.src);
  if (ig) b.push(`<a class="btn ig" href="${esc(ig)}" target="_blank" rel="noopener noreferrer">${IC.ig}<span>@${esc(m.igh || '인스타그램')}</span></a>`);
  if (web) b.push(`<a class="btn ghost" href="${esc(web)}" target="_blank" rel="noopener noreferrer">${IC.web}<span>웹사이트</span></a>`);
  if (dc) b.push(`<a class="btn ghost" href="${esc(dc)}" target="_blank" rel="noopener noreferrer">${IC.chat}<span>디스코드</span></a>`);
  if (src) b.push(`<a class="btn ghost" href="${esc(src)}" target="_blank" rel="noopener noreferrer">${IC.doc}<span>카탈로그</span></a>`);
  return b.join('');
}
const poolItem = p => ({ i: p.i, n: p.n, sc: p.sc, m: p.m, st: p.st || [], nw: p.nw, t: p.t, d: p.d });

/* ===================== 홈 ===================== */
function viewHome() {
  const T = INDEX.totals;
  const picks = shuffle(INDEX.pool.slice()).slice(0, 12).map(poolItem);
  const newest = INDEX.newest.slice(0, 12).map(poolItem);
  const feat = shuffle(INDEX.makers.filter(m => m.nn || m.nc > 300).slice()).slice(0, 8);
  main.innerHTML = `
  <section class="hero"><div class="hero-in">
    <div class="fade-in">
      <h1>손으로 빚은 키캡,<br><em>Madekeycaps</em></h1>
      <p>전 세계 아티산 작가 ${num(T.makers)}명, 컬러웨이 ${num(T.colorways)}점을 백과사전처럼 찾아보고, 재고가 있는 작품은 바로 주문하세요. 좋아하는 작가를 응원하면 신작 소식을 가장 먼저 받아볼 수 있어요.</p>
    </div>
    <div class="entry">
      <a class="ent" href="#/makers"><span class="ent-img">${feat.slice(0, 3).map(m => img(m.cov[0], m.name, false)).join('')}</span><b>작가 둘러보기</b><span>${num(T.makers)}명의 아티산 작가</span></a>
      <a class="ent" href="#/discover"><span class="ent-img">${picks.slice(0, 3).map(p => img(p.i, p.n, false)).join('')}</span><b>무작위로 발견하기</b><span>취향 추천과 랜덤 탐색</span></a>
      <a class="ent ent-hot" href="#/new"><span class="ent-img">${newest.slice(0, 3).map(p => img(p.i, p.n, false)).join('')}</span><b>신제품</b><span>최근 출시된 아티산</span></a>
    </div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>작가 둘러보기</h2><p>신작을 낸 작가와 활발한 작가를 골랐어요.</p></div><a class="btn ghost" href="#/makers">전체 작가 ${num(T.makers)}명</a></div>
    <div class="makers">${feat.map(makerCard).join('')}</div>
  </div></section>

  <section class="sec band-dark"><div class="wrap">
    <div class="sec-h"><div><h2>무작위로 발견하기</h2><p>아카이브에서 골라 온 12점. 마음에 들면 눌러서 크게 보세요.</p></div><a class="btn" href="#/discover">${IC.shuffle}<span>더 발견하기</span></a></div>
    <div class="tray" id="tray">${picks.map((p, k) => `<button class="slot" type="button" data-k="${k}" aria-label="${esc(p.n)} — ${esc(makerName(p.m))}">${img(p.i, p.n)}<span>${esc(p.n)} · ${esc(makerName(p.m))}</span></button>`).join('')}</div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>신제품</h2><p>최근 출시·등록된 컬러웨이입니다. 재고가 있으면 가격이 표시돼요.</p></div><a class="btn ghost" href="#/new">신제품 전체 보기</a></div>
    <div id="newGrid"></div>
  </div></section>`;
  $('#tray').addEventListener('click', e => { const s = e.target.closest('.slot'); if (s) openLB(picks, +s.dataset.k); });
  pagedGrid($('#newGrid'), newest, it => `${makerName(it.m)} · ${fmtDate(it.d, it.t)}`);
  $('#newGrid .more').hidden = true;
}

function viewNew() {
  main.innerHTML = `<section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>신제품</h2><p>최근 출시일 기준, 아카이브에 새로 등록된 작품까지 모았습니다. (데이터 기준일 ${esc(String(INDEX.built || '').replace(/(\d{4})(\d\d)(\d\d)/, '$1.$2.$3'))})</p></div></div>
    <div id="g"></div></div></section>`;
  pagedGrid($('#g'), INDEX.newest.map(poolItem), it => `${makerName(it.m)} · ${fmtDate(it.d, it.t)}`);
}

/* ===================== 작가 목록 ===================== */
const firstL = n => { const c = n.trim()[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
function viewMakers() {
  const H = S.home;
  const ccs = [...new Set(INDEX.makers.map(m => m.cc).filter(Boolean))].sort((a, b) => country(a).localeCompare(country(b), 'ko'));
  main.innerHTML = `<section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>작가</h2><p>이름이나 인스타그램 계정으로 찾아보세요. 작가를 누르면 작품 전체를 볼 수 있어요.</p></div></div>
    <div class="bar">
      <label class="search">${IC.search}<input id="q" type="search" maxlength="60" placeholder="작가 이름, @인스타그램 검색" aria-label="작가 검색" autocomplete="off"></label>
      <select class="sel" id="cc" aria-label="국가"><option value="">모든 국가</option>${ccs.map(c => `<option value="${esc(c)}">${esc(country(c))}</option>`).join('')}</select>
      <select class="sel" id="sort" aria-label="정렬">${[['name', '이름순'], ['new', '신작 있는 작가 먼저'], ['cw', '컬러웨이 많은 순'], ['cheer', '응원 많은 순'], ['recent', '최근 활동 순']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
    </div>
    <div class="az" id="az" role="group" aria-label="첫 글자"></div>
    <p class="count" id="cnt" aria-live="polite"></p>
    <div class="makers" id="makers"></div></div></section>`;
  $('#q').value = H.q; $('#cc').value = H.cc; $('#sort').value = H.sort;
  $('#q').addEventListener('input', e => { H.q = e.target.value; draw(); });
  $('#cc').addEventListener('change', e => { H.cc = e.target.value; draw(); });
  $('#sort').addEventListener('change', e => { H.sort = e.target.value; draw(); });
  $('#az').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; H.az = H.az === b.dataset.l ? '' : b.dataset.l; draw(); });
  function draw() {
    const q = H.q.trim().toLowerCase().replace(/^@/, '');
    let list = INDEX.makers.filter(m => (!q || m.name.toLowerCase().includes(q) || (m.igh || '').toLowerCase().includes(q)) && (!H.cc || m.cc === H.cc));
    const letters = new Set(list.map(m => firstL(m.name)));
    if (H.az) list = list.filter(m => firstL(m.name) === H.az);
    const by = { name: (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }), new: (a, b) => b.nn - a.nn || b.lt - a.lt, cw: (a, b) => b.nc - a.nc, cheer: (a, b) => (S.counts[b.slug] || 0) - (S.counts[a.slug] || 0) || b.nc - a.nc, recent: (a, b) => b.lt - a.lt };
    list.sort(by[H.sort]);
    $('#az').innerHTML = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l => `<button type="button" data-l="${l}" class="${H.az === l ? 'on' : ''}" ${letters.has(l) ? '' : 'disabled'} aria-pressed="${H.az === l}">${l}</button>`).join('');
    $('#cnt').textContent = `작가 ${num(list.length)}명`;
    $('#makers').innerHTML = list.length ? list.map(makerCard).join('') : `<div class="empty full"><b>찾는 작가가 없어요</b>검색어나 필터를 바꿔 보세요.</div>`;
  }
  draw();
}

/* ===================== 작가 상세 ===================== */
async function viewMaker(slug, sculptId) {
  const m0 = BY.get(slug); if (!m0) return viewNotFound();
  document.title = `${m0.name} — Madekeycaps`;
  main.innerHTML = `<div class="loading"><div class="spinner"></div><p>${esc(m0.name)}의 작품을 불러오는 중…</p></div>`;
  let m; try { m = await loadMaker(slug); } catch { return viewError(); }
  if (location.hash.split('/')[2] !== slug) return;
  if (auth.user && followed(slug)) { api.follows.touch(slug).catch(() => {}); const f = S.follows.find(x => x.maker_slug === slug); if (f) f.last_seen_at = new Date().toISOString(); renderHeader(); }

  const all = [];
  m.sculpts.forEach(s => s.cw.forEach(c => all.push({ ...c, sc: s.n, sid: s.i, m: slug, o: all.length })));
  const st = { sid: m.sculpts.some(s => s.i === sculptId) ? sculptId : '', q: '', sort: 'cat' };
  const pr = S.prices[slug];
  const shopItems = S.products.filter(p => p.maker_slug === slug && p.active && p.stock > 0);
  const gbs = S.gbs.filter(g => g.maker_slug === slug && ['upcoming', 'open', 'deciding'].includes(g.phase));
  const styles = (m0.sg || []).slice(0, 6).map(g => `<span class="tag">${esc(styleName(g))}</span>`).join('');

  main.innerHTML = `
  <section class="mhead"><div class="mhead-in">
    <div class="fade-in">
      <a class="crumb" href="#/makers">${IC.back}작가 목록</a>
      <h1>${esc(m.name)} ${m0.nn ? '<span class="nw big">NEW</span>' : ''}</h1>
      <p class="handle">${m.igh ? '@' + esc(m.igh) : '&nbsp;'}</p>
      <ul class="stats">
        <li><b>${num(m.ns)}</b><span>조각</span></li>
        <li><b>${num(m.nc)}</b><span>컬러웨이</span></li>
        ${years(m) ? `<li><b>${years(m)}</b><span>활동 연도</span></li>` : ''}
        <li><b id="cheerN">${num(S.counts[slug] || 0)}</b><span>응원</span></li>
        ${pr ? `<li><b>${won(pr.min_price)}~</b><span>참고 가격대</span></li>` : ''}
      </ul>
      <div class="row">
        <button class="btn cheer" id="cheer" type="button" aria-pressed="${followed(slug)}">${IC.cheer}<span>${followed(slug) ? '응원 중' : '응원하기'}</span></button>
        <button class="btn ghost" id="custom" type="button">${IC.chat}<span>커스텀 주문 문의</span></button>
        <button class="btn ghost" id="collab" type="button">${IC.collab}<span>이 작가와 콜라보하기</span></button>
        ${linkBtns(m)}
      </div>
      ${styles ? `<div class="mstyles">${styles}</div>` : ''}
    </div>
    <div class="mcover" aria-hidden="true">${m.cov.map(i => `<div>${img(i, '', false)}</div>`).join('')}</div>
  </div></section>
  ${gbs.length ? `<section class="sec tight"><div class="wrap"><div class="sec-h"><div><h2>진행 중인 공제</h2><p>목표 인원이 모이면 할인가로 제작이 확정돼요.</p></div><a class="btn ghost sm" href="#/gb">공제 전체 보기</a></div><div class="gb-grid">${gbs.map(g => gbCard(api, makerName, g)).join('')}</div></div></section>` : ''}
  ${shopItems.length ? `<section class="sec tight"><div class="wrap"><div class="sec-h"><div><h2>지금 구매 가능</h2><p>새제품 ${num(shopItems.filter(p => p.condition !== 'used').reduce((a, p) => a + p.stock, 0))}개 · 중고 ${num(shopItems.filter(p => p.condition === 'used').reduce((a, p) => a + p.stock, 0))}개</p></div><a class="btn ghost sm" href="#/shop">구매 전체 보기</a></div><div class="shop-grid">${shopItems.map(productCard).join('')}</div></div></section>` : ''}
  <div class="rail-wrap"><div class="rail" id="rail" role="tablist" aria-label="조각 선택"></div></div>
  <section class="sec"><div class="wrap">
    <div class="bar">
      <label class="search">${IC.search}<input id="cq" type="search" maxlength="60" placeholder="컬러웨이 이름 검색" aria-label="컬러웨이 검색" autocomplete="off"></label>
      <select class="sel" id="csort" aria-label="정렬"><option value="cat">카탈로그 순</option><option value="new">최신 출시 순</option><option value="old">오래된 출시 순</option><option value="name">이름순</option></select>
    </div>
    <div class="sculpt-info" id="sinfo"></div>
    <p class="count" id="ccnt" aria-live="polite"></p>
    <div id="cws"></div></div></section>`;

  $('#cheer').addEventListener('click', async () => {
    if (needLogin()) return;
    const b = $('#cheer');
    try {
      if (followed(slug)) { await api.follows.remove(slug); S.follows = S.follows.filter(f => f.maker_slug !== slug); S.counts[slug] = Math.max(0, (S.counts[slug] || 1) - 1); toast('응원을 취소했습니다'); }
      else await follow(slug);
    } catch (e) { return toast(errMsg(e), 'bad'); }
    b.setAttribute('aria-pressed', followed(slug)); b.querySelector('span').textContent = followed(slug) ? '응원 중' : '응원하기';
    $('#cheerN').textContent = num(S.counts[slug] || 0); renderHeader();
  });
  $('#custom').addEventListener('click', () => openCustom(slug));
  $('#collab').addEventListener('click', () => openCollab(slug));
  const rail = $('#rail');
  rail.innerHTML = `<button class="chip all" type="button" role="tab" data-s="">전체 <small>${num(all.length)}</small></button>` +
    m.sculpts.map(s => `<button class="chip" type="button" role="tab" data-s="${esc(s.i)}">${img(s.cw[0].i, s.n)}${esc(s.n)} <small>${num(s.cw.length)}</small></button>`).join('');
  rail.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    st.sid = b.dataset.s; history.replaceState(null, '', `#/maker/${slug}${st.sid ? '/' + st.sid : ''}`); draw(true);
  });
  $('#cq').addEventListener('input', e => { st.q = e.target.value.trim().toLowerCase(); draw(); });
  $('#csort').addEventListener('change', e => { st.sort = e.target.value; draw(); });
  $$('.shop-grid', main).forEach(g => g.addEventListener('click', shopClick));

  function draw(fromRail) {
    $$('.chip', rail).forEach(c => {
      const on = c.dataset.s === st.sid; c.classList.toggle('on', on); c.setAttribute('aria-selected', on);
      if (on && st.sid && !fromRail) rail.scrollLeft = c.offsetLeft - rail.clientWidth / 2 + c.offsetWidth / 2;
    });
    let list = all.filter(c => (!st.sid || c.sid === st.sid) && (!st.q || c.n.toLowerCase().includes(st.q)));
    const by = { cat: (a, b) => a.o - b.o, new: (a, b) => (b.t || 0) - (a.t || 0) || a.o - b.o, old: (a, b) => (a.t || 999999) - (b.t || 999999) || a.o - b.o, name: (a, b) => a.n.localeCompare(b.n, 'en') };
    list = list.slice().sort(by[st.sort]);
    const s = m.sculpts.find(x => x.i === st.sid), info = [];
    if (s) {
      info.push(`<span>조각 <b>${esc(s.n)}</b></span>`);
      if (s.d) info.push(`<span>출시 <b>${esc(s.d)}</b></span>`);
      if (s.p) info.push(`<span>형태 <b>${s.p === 'blank' ? '블랭크' : /^sculpt/.test(s.p) ? '조형' : esc(s.p)}</b></span>`);
      if (s.ds) info.push(`<span>디자인 <b>${({ physical: '수작업 원형', digital: '디지털 모델링', hybrid: '하이브리드' })[s.ds] || esc(s.ds)}</b></span>`);
      if (s.ca) info.push(`<span>캐스팅 <b>${({ resin: '레진', mixed: '혼합 소재' })[s.ca] || esc(s.ca)}</b></span>`);
    }
    $('#sinfo').innerHTML = info.join(''); $('#sinfo').hidden = !info.length;
    $('#ccnt').textContent = `컬러웨이 ${num(list.length)}점`;
    if (!list.length) { $('#cws').innerHTML = `<div class="empty"><b>일치하는 컬러웨이가 없어요</b>다른 이름으로 검색해 보세요.</div>`; return; }
    pagedGrid($('#cws'), list, it => [st.sid ? '' : it.sc, fmtDate(it.d, it.t)].filter(Boolean).join(' · '));
  }
  draw(); window.scrollTo(0, 0);
}

function openCustom(slug, about) {
  if (needLogin()) return;
  const d = $('#dlg');
  d.innerHTML = `<form class="dlg-in" id="cForm" novalidate>
    <h2>${esc(makerName(slug))} · ${about ? '구매 문의' : '커스텀 주문 문의'}</h2>
    <p class="mute">Madekeycaps 가 작가와 연락해 가능 여부·가격·일정을 안내해 드립니다. 답변은 내 정보에 등록한 연락처로 드려요.</p>
    <label class="fld"><span>원하는 내용</span><textarea name="message" minlength="10" maxlength="2000" rows="5" required placeholder="예: 이 조각으로 보라색 갤럭시 컬러, MX 스템 1개 원해요">${about ? esc(`[${about}] 구매 가능 여부 문의드립니다. `) : ''}</textarea></label>
    <label class="fld"><span>예산 (선택)</span><input name="budget" maxlength="60" placeholder="예: 20만 원 이내"></label>
    <p class="err" role="alert" id="cErr"></p>
    <div class="dlg-act"><button class="btn ghost" type="button" data-x>닫기</button><button class="btn" type="submit">문의 보내기</button></div></form>`;
  d.showModal();
  $('[data-x]', d).addEventListener('click', () => d.close());
  $('#cForm').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, msg = f.message.value.trim();
    if (msg.length < 10) { $('#cErr').textContent = '10자 이상 적어 주세요.'; return; }
    try { await api.custom.create({ maker_slug: slug, kind: about ? 'buy' : 'custom', message: msg, budget: f.budget.value.trim(), contact: auth.contact }); d.close(); toast('문의를 보냈습니다. 확인 후 연락드릴게요'); }
    catch (err) { $('#cErr').textContent = errMsg(err); }
  });
}

function openCollab(slug) {
  if (needLogin()) return;
  const d = $('#dlg');
  d.innerHTML = `<form class="dlg-in" id="clForm" novalidate>
    <h2>${esc(makerName(slug))} 작가와 콜라보하기</h2>
    <p class="mute">브랜드·커뮤니티·작가 간 아티산 콜라보 제안을 보내요. 작가 계정이 있으면 작가에게 바로 전달되고, 없으면 Madekeycaps 가 작가에게 연락해 드립니다.</p>
    <div class="two"><label class="fld"><span>제안자 (이름·브랜드)</span><input name="who" required maxlength="60" placeholder="예: OO 키보드 브랜드"></label>
    <label class="fld"><span>콜라보 유형</span><select name="type"><option>브랜드 협업 키캡</option><option>작가 간 공동 작품</option><option>커뮤니티·행사 기념작</option><option>키보드·키트 번들</option><option>기타</option></select></label></div>
    <label class="fld"><span>제안 내용</span><textarea name="message" minlength="20" maxlength="2000" rows="5" required placeholder="콘셉트, 원하는 조각·컬러, 판매 방식(공제·드롭), 수익 배분 아이디어 등"></textarea></label>
    <div class="three"><label class="fld"><span>희망 일정</span><input name="when" maxlength="40" placeholder="예: 2027년 3월"></label>
    <label class="fld"><span>예상 수량</span><input name="qty" maxlength="20" placeholder="예: 50개"></label>
    <label class="fld"><span>예산 (선택)</span><input name="budget" maxlength="60"></label></div>
    <label class="fld"><span>회신 연락처</span><input name="contact" required maxlength="120" placeholder="이메일 또는 인스타그램 @아이디" value="${esc(auth.user?.email || '')}"></label>
    <label class="chk"><input type="checkbox" name="agree"> [필수] 제안 검토·회신을 위해 연락처를 작가와 Madekeycaps 에 제공하는 데 동의합니다.</label>
    <p class="err" role="alert" id="clErr"></p>
    <div class="dlg-act"><button class="btn ghost" type="button" data-x>닫기</button><button class="btn" type="submit">콜라보 신청</button></div></form>`;
  d.showModal();
  $('[data-x]', d).addEventListener('click', () => d.close());
  $('#clForm').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, err = $('#clErr');
    const msg = f.message.value.trim(), who = f.who.value.trim(), contact = f.contact.value.trim();
    if (!who) return err.textContent = '제안자를 적어 주세요.';
    if (msg.length < 20) return err.textContent = '제안 내용을 20자 이상 적어 주세요.';
    if (contact.length < 3) return err.textContent = '회신 받을 연락처를 적어 주세요.';
    if (!f.agree.checked) return err.textContent = '연락처 제공에 동의해 주세요.';
    try { await api.custom.create({ maker_slug: slug, kind: 'collab', message: msg, budget: f.budget.value.trim(), contact, meta: { who, type: f.type.value, when: f.when.value.trim(), qty: f.qty.value.trim() } }); d.close(); toast('콜라보 신청을 보냈어요. 답변은 알림과 연락처로 드려요'); }
    catch (ex) { err.textContent = errMsg(ex); }
  });
}

/* ===================== 판매 목록 (작품 상세) ===================== */
function listingRow(p) {
  const ph = (p.photos || []).map(photoUrl).filter(Boolean);
  const mineL = auth.user && p.seller_id === auth.user.id;
  return `<li class="lst ${p.condition === 'used' ? 'is-used' : 'is-new'}" data-pid="${esc(p.id)}">
    <div class="lst-h">${condBadge(p)}<span class="small mute">${esc(sellerLabel(p))}${p.grade ? ' · ' + esc(GRADES[p.grade] || '') : ''}</span></div>
    <div class="lst-b"><b class="lst-p">${won(p.price)}</b><span class="small ${p.stock ? '' : 'mute'}">${p.stock ? `${num(p.stock)}개` : '품절'}</span>
      ${p.stock && !mineL ? `<span class="row nowrap">${p.stock > 1 ? `<select data-q aria-label="수량">${Array.from({ length: Math.min(5, p.stock) }, (_, k) => `<option>${k + 1}</option>`).join('')}</select>` : ''}<button class="btn ghost sm" type="button" data-cart>${IC.cart}<span>담기</span></button><button class="btn sm" type="button" data-now>바로 주문</button></span>` : mineL ? '<a class="small" href="#/sell/items">내 판매 상품</a>' : ''}</div>
    ${p.note ? `<p class="small pre">${esc(p.note)}</p>` : ''}
    ${ph.length ? `<div class="lst-ph">${ph.map((u, k) => `<button type="button" data-ph="${k}" aria-label="판매 사진 ${k + 1} 크게 보기"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
  </li>`;
}
function listingClick(e) {
  const li = e.target.closest('[data-pid]'); if (!li) return;
  const p = S.products.find(x => String(x.id) === li.dataset.pid); if (!p) return;
  const q = +(li.querySelector('[data-q]')?.value || 1);
  if (e.target.closest('[data-cart]')) addToCart(p.id, q);
  else if (e.target.closest('[data-now]')) { addToCart(p.id, q); location.hash = '#/cart'; }
  else if (e.target.closest('[data-ph]')) showPhotos(p, +e.target.closest('[data-ph]').dataset.ph);
}
function showPhotos(p, k) {
  const urls = (p.photos || []).map(photoUrl).filter(Boolean); if (!urls.length) return;
  const d = $('#dlg');
  const draw = () => { d.innerHTML = `<div class="dlg-in ph-view"><img src="${esc(urls[k])}" alt="${esc(p.title)} 판매 사진 ${k + 1}"><p class="mute small">${condBadge(p)} ${esc(p.title)} · ${k + 1}/${urls.length}</p>
    <div class="dlg-act">${urls.length > 1 ? '<button class="btn ghost" type="button" data-s="-1">이전</button><button class="btn ghost" type="button" data-s="1">다음</button>' : ''}<button class="btn" type="button" data-x>닫기</button></div></div>`;
    $('[data-x]', d).addEventListener('click', () => d.close());
    $$('[data-s]', d).forEach(b => b.addEventListener('click', () => { k = (k + +b.dataset.s + urls.length) % urls.length; draw(); })); };
  draw(); d.showModal();
}

/* ===================== 작품 상세 ===================== */
async function viewItem(slug, cw) {
  if (!BY.get(slug) || !isId(cw)) return viewNotFound();
  main.innerHTML = `<div class="loading"><div class="spinner"></div></div>`;
  let it; try { it = await findItem(slug, cw); } catch { return viewError(); }
  if (!it) return viewNotFound();
  const m = it.maker; logView(slim(it));
  document.title = `${it.n} — ${m.name} — Madekeycaps`;
  const pr = S.prices[slug];
  const rows = [['작가', `<a href="#/maker/${esc(slug)}">${esc(m.name)}</a>`], ['조각', `<a href="#/maker/${esc(slug)}/${esc(it.sid)}">${esc(it.sc)}</a>`]];
  if (it.d || it.t) rows.push(['출시', esc(fmtDate(it.d, it.t))]);
  if (it.c) rows.push(['제작 수량', esc(it.c) + '개']);
  if (it.s?.length) rows.push(['스템', esc(it.s.map(x => STEMS[x] || x).join(', '))]);
  if (it.pc) rows.push(['사진', esc(it.pc)]);
  if (m.cc) rows.push(['국가', esc(country(m.cc))]);
  if (it.st?.length) rows.push(['스타일', it.st.map(g => `<span class="tag">${esc(styleName(g))}</span>`).join(' ')]);
  const L = listingsFor(cw), inStock = L.filter(x => x.stock > 0);
  const nNew = inStock.filter(x => x.condition !== 'used').reduce((a, x) => a + x.stock, 0), nUsed = inStock.filter(x => x.condition === 'used').reduce((a, x) => a + x.stock, 0);
  let buy;
  if (L.length) buy = `<div class="buy">
      <p class="buy-l">지금 판매 중 <span class="mute">${nNew ? `새제품 ${num(nNew)}개` : ''}${nNew && nUsed ? ' · ' : ''}${nUsed ? `중고 ${num(nUsed)}개` : ''}${!nNew && !nUsed ? '모두 품절' : ''}</span></p>
      <p class="buy-p">${inStock.length ? won(Math.min(...inStock.map(x => x.price))) + '<small>부터</small>' : '품절'}</p>
      <ul class="listings">${L.map(listingRow).join('')}</ul>
      <p class="fine">모든 결제는 Madekeycaps 안전거래로 진행돼요. 중고는 구매자가 받은 뒤 확인을 눌러야 판매자에게 정산됩니다.</p>
    </div>`;
  else if (pr) buy = `<div class="buy"><p class="buy-l">${esc(m.name)} 참고 가격대</p><p class="buy-p">${won(pr.min_price)} ~ ${won(pr.max_price)}</p>
      <p class="mute small">${esc(pr.note || '작가의 판매 방식(래플·선착순·커미션)과 시기에 따라 실제 가격은 달라질 수 있습니다.')}</p>
      <p class="buy-s out">현재 판매 중인 새제품·중고 없음</p><button class="btn ghost" id="ask" type="button">구매 문의</button></div>`;
  else buy = `<div class="buy"><p class="buy-l">가격대</p><p class="buy-p small">가격 정보 없음</p>
      <p class="mute small">지금 판매 중인 새제품·중고가 없어요. 수집해 두면 누군가 판매 등록할 때 알림을 보내 드려요.</p>
      <button class="btn ghost" id="ask" type="button">구매 문의</button></div>`;
  const myGB = S.gbs.filter(g => g.cw_id === cw && ['upcoming', 'open'].includes(g.phase));

  main.innerHTML = `<section class="sec"><div class="wrap">
    <a class="crumb dark" href="#/maker/${esc(slug)}/${esc(it.sid)}">${IC.back}${esc(m.name)} · ${esc(it.sc)}</a>
    <div class="item">
      <figure class="item-fig"><img src="${full(cw)}" alt="${esc(it.n)} — ${esc(it.sc)}" decoding="async" class="ok"></figure>
      <div class="item-info">
        ${it.nw ? '<span class="nw">NEW</span>' : ''}
        <h1>${esc(it.n || '이름 미상')}</h1>
        <p class="mute">${esc(m.name)} · ${esc(it.sc)}</p>
        <div class="tagrow">${it.cm ? '<span class="tag p">커미션</span>' : ''}${it.g ? '<span class="tag p">기브어웨이</span>' : ''}${+it.c === 1 ? '<span class="tag">1 of 1</span>' : ''}</div>
        ${myGB.length ? myGB.map(g => `<a class="gb-strip" href="#/gb/${esc(g.id)}"><b>공제 ${g.phase === 'open' ? '오픈' : '예정'}</b> ${won(g.gb_price)} · 목표 ${num(g.min_people)}명 중 ${num(g.people)}명</a>`).join('') : ''}
        ${buy}
        <div class="row">
          <button class="btn ghost fav" type="button" data-fav="${esc(cw)}" aria-pressed="false">${IC.heart}<span>수집</span></button>
          <button class="btn ghost own" type="button" data-own="${esc(cw)}" aria-pressed="false">${IC.gallery}<span>보유 작품 등록</span></button>
          <a class="btn ghost" href="#/sell/new/${esc(slug)}/${esc(cw)}">${IC.tag}<span>${auth.makerSlug === slug ? '판매 등록' : '중고로 판매'}</span></a>
          ${safeUrl(m.ig) ? `<a class="btn ghost" href="${esc(safeUrl(m.ig))}" target="_blank" rel="noopener noreferrer">${IC.ig}<span>작가 인스타그램</span></a>` : ''}
        </div>
        <dl class="dl">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
      </div>
    </div>
    <div class="sec-h mt"><div><h2>같은 조각의 다른 컬러웨이</h2></div></div><div id="sib"></div>
    <div class="sec-h mt"><div><h2>비슷한 스타일 추천</h2><p>스타일 태그와 작가 취향을 바탕으로 골랐어요.</p></div></div><div id="sim"></div>
  </div></section>`;
  paintMarks();
  $('[data-fav]').addEventListener('click', () => toggleFav(it));
  $('[data-own]').addEventListener('click', () => toggleOwn(it));
  $('.listings')?.addEventListener('click', listingClick);
  $('#ask')?.addEventListener('click', () => openCustom(slug, `${it.n} / ${it.sc}`));
  const sib = it.sculpt.cw.filter(c => c.i !== cw).map(c => ({ ...c, sc: it.sc, sid: it.sid, m: slug }));
  if (sib.length) pagedGrid($('#sib'), sib.slice(0, 12), x => fmtDate(x.d, x.t)); else $('#sib').innerHTML = '<p class="mute">이 조각의 다른 컬러웨이가 없어요.</p>';
  $('#sib .more')?.remove();
  const prof = buildProfile({ favs: S.favs, owned: S.owned, follows: S.follows });
  (it.st || []).forEach(g => { prof.st[g] = (prof.st[g] || 0) + 6; }); prof.mk[slug] = (prof.mk[slug] || 0) + 2;
  const cands = [...INDEX.pool, ...INDEX.newest, ...m.sculpts.flatMap(s => s.cw.slice(0, 2).map(c => ({ ...c, sc: s.n, m: slug })))].filter(c => c.sc !== it.sc);
  const sim = recommend(prof, cands, { exclude: new Set([cw]), limit: 12, makerName, styleName });
  const grid = document.createElement('div'); $('#sim').append(grid);
  grid.className = 'grid'; grid.innerHTML = sim.map((x, k) => cwCard(x, k, subMakerSculpt)).join('');
  grid.addEventListener('click', e => { const c = e.target.closest('.cw'); if (c && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openLB(sim, +c.dataset.k); } });
  window.scrollTo(0, 0);
}

/* ===================== 발견 (추천 + 랜덤) ===================== */
async function viewDiscover() {
  const styles = INDEX.styles;
  main.innerHTML = `<section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>취향 추천</h2><p id="recoWhy">좋아하는 스타일을 고르거나, 마음에 드는 작품을 수집하면 추천이 정확해져요.</p></div></div>
    <div class="quiz" id="quiz" role="group" aria-label="좋아하는 스타일 (최대 5개)">${styles.map((s, g) => `<button type="button" class="chip" data-g="${g}" aria-pressed="false">${esc(s)}</button>`).join('')}</div>
    <div id="reco"></div>
  </div></section>
  <section class="sec band-dark"><div class="wrap">
    <div class="sec-h"><div><h2>무작위로 발견하기</h2><p>${num(INDEX.makers.length)}명의 작가에게서 고른 작품을 섞어 보여 드려요.</p></div><button class="btn" id="shuf" type="button">${IC.shuffle}<span>다시 섞기</span></button></div>
    <div id="disc"></div></div></section>`;
  const paintQuiz = () => { const q = quiz.get(); $$('#quiz .chip').forEach(b => { const on = q.includes(+b.dataset.g); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); };
  $('#quiz').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    let q = quiz.get(); const g = +b.dataset.g;
    q = q.includes(g) ? q.filter(x => x !== g) : [...q, g].slice(-5);
    quiz.set(q); paintQuiz(); reco();
  });
  async function reco() {
    const prof = buildProfile({ favs: S.favs, owned: S.owned, follows: S.follows });
    const cands = [...INDEX.pool, ...INDEX.newest];
    for (const slug of topMakers(prof, 3)) {
      try { const m = await loadMaker(slug); m.sculpts.forEach(s => shuffle(s.cw.slice()).slice(0, 3).forEach(c => cands.push({ ...c, sc: s.n, m: slug }))); } catch {}
    }
    const exclude = new Set([...favIds(), ...ownIds()]);
    const items = prof.size ? recommend(prof, cands, { exclude, limit: 24, makerName, styleName }) : shuffle(INDEX.newest.slice()).slice(0, 12).map(poolItem);
    $('#recoWhy').textContent = prof.size ? '수집·보유·응원·최근 본 작품과 고른 스타일을 바탕으로 골랐어요.' : '아직 취향 정보가 없어요. 위에서 좋아하는 스타일을 골라 보세요. 우선 신제품을 보여 드려요.';
    pagedGrid($('#reco'), items, subMakerSculpt);
  }
  const run = () => {
    const items = shuffle(INDEX.pool.slice()).slice(0, 48).map(poolItem);
    const g = document.createElement('div'); g.className = 'grid disc'; $('#disc').replaceChildren(g);
    g.innerHTML = items.map((x, k) => cwCard(x, k, subMakerSculpt)).join('');
    g.addEventListener('click', e => { const c = e.target.closest('.cw'); if (c && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openLB(items, +c.dataset.k); } });
  };
  $('#shuf').addEventListener('click', run);
  paintQuiz(); run(); reco();
}

/* ===================== 구매 ===================== */
function productCard(p) {
  const href = p.cw_id ? `#/item/${esc(p.maker_slug)}/${esc(p.cw_id)}` : `#/product/${esc(p.id)}`;
  const ph = (p.photos || []).map(photoUrl).find(Boolean);
  return `<a class="pc ${p.condition === 'used' ? 'is-used' : ''}" href="${href}">
    <div class="ph">${p.cw_id ? img(p.cw_id, p.title) : ph ? `<img src="${esc(ph)}" alt="${esc(p.title)}" loading="lazy">` : '<div class="img-x">이미지 없음</div>'}${condBadge(p)}</div>
    <div class="pc-b"><span class="pc-m">${esc(makerName(p.maker_slug))} <span class="mute">· ${esc(sellerLabel(p))}</span></span><b>${esc(p.title)}</b>${p.sculpt ? `<span class="mute small">${esc(p.sculpt)}</span>` : ''}${p.grade ? `<span class="small">${esc(GRADES[p.grade] || '')}</span>` : ''}
    <span class="pc-p">${won(p.price)} <em class="${p.stock ? '' : 'out'}">${p.stock ? `재고 ${num(p.stock)}` : '품절'}</em></span></div>
    ${p.stock && !(auth.user && p.seller_id === auth.user.id) ? `<button class="btn sm add" type="button" data-add="${esc(p.id)}">${IC.cart}<span>담기</span></button>` : ''}</a>`;
}
function shopClick(e) {
  const b = e.target.closest('[data-add]'); if (!b) return;
  e.preventDefault(); addToCart(+b.dataset.add, 1);
}
function viewShop() {
  const list = S.products.filter(p => p.active);
  const makers = [...new Set(list.map(p => p.maker_slug))].sort((a, b) => makerName(a).localeCompare(makerName(b)));
  const cnt = c => list.filter(p => c === 'all' || (c === 'used') === (p.condition === 'used')).length;
  const st = S.shopF ||= { c: 'all', m: '', s: 'new', in: true };
  main.innerHTML = `<section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>구매</h2><p>작가가 올린 <b>새제품</b>과 회원이 올린 <b>중고</b>를 한곳에서. 모든 결제는 안전거래로, 판매자에게는 구매자가 받은 뒤 정산돼요.</p></div><div class="row"><a class="btn ghost" href="#/sell">${IC.tag}<span>판매하기</span></a><a class="btn ghost" href="#/cart">${IC.cart}<span>장바구니</span></a></div></div>
    ${api.mode === 'demo' ? '<p class="note">데모 모드의 상품과 가격은 화면 확인용 샘플입니다.</p>' : ''}
    <div class="tabs" id="pc">${[['all', '전체'], ['new', '새제품'], ['used', '중고']].map(([k, l]) => `<button class="chip ${st.c === k ? 'on' : ''}" type="button" data-c="${k}">${l} <small>${num(cnt(k))}</small></button>`).join('')}</div>
    <div class="bar"><select class="sel" id="pm" aria-label="작가"><option value="">모든 작가</option>${makers.map(x => `<option value="${esc(x)}" ${st.m === x ? 'selected' : ''}>${esc(makerName(x))}</option>`).join('')}</select>
      <select class="sel" id="ps" aria-label="정렬"><option value="new">최신 등록 순</option><option value="low">낮은 가격 순</option><option value="high">높은 가격 순</option></select>
      <label class="chk"><input type="checkbox" id="pin" ${st.in ? 'checked' : ''}> 재고 있는 상품만</label></div>
    <div class="shop-grid" id="sg"></div></div></section>`;
  $('#ps').value = st.s;
  const draw = () => {
    st.m = $('#pm').value; st.s = $('#ps').value; st.in = $('#pin').checked;
    let l = list.filter(p => (st.c === 'all' || (st.c === 'used') === (p.condition === 'used')) && (!st.m || p.maker_slug === st.m) && (!st.in || p.stock > 0));
    l = l.slice().sort((a, b) => st.s === 'low' ? a.price - b.price : st.s === 'high' ? b.price - a.price : String(b.created_at).localeCompare(String(a.created_at)));
    $('#sg').innerHTML = l.length ? l.map(productCard).join('') : `<div class="empty full"><b>${list.length ? '조건에 맞는 상품이 없어요' : '아직 판매 중인 상품이 없어요'}</b>${list.length ? '' : '작품을 수집하거나 작가를 응원해 두면 판매가 올라올 때 알림을 보내 드려요.'}</div>`;
  };
  $('#pc').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; st.c = b.dataset.c; $$('#pc .chip').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  ['#pm', '#ps', '#pin'].forEach(x => $(x).addEventListener('change', draw));
  $('#sg').addEventListener('click', shopClick);
  draw();
}
function viewProduct(id) {
  const p = S.products.find(x => String(x.id) === id && x.active);
  if (!p) return viewNotFound();
  if (p.cw_id) { location.replace(`#/item/${p.maker_slug}/${p.cw_id}`); return; }
  const ph = (p.photos || []).map(photoUrl).filter(Boolean);
  main.innerHTML = `<section class="sec"><div class="wrap"><a class="crumb dark" href="#/shop">${IC.back}구매</a>
    <div class="item"><figure class="item-fig">${ph[0] ? `<img src="${esc(ph[0])}" alt="${esc(p.title)}" class="ok">` : '<div class="img-x">이미지 없음</div>'}</figure>
    <div class="item-info">${condBadge(p)}<h1>${esc(p.title)}</h1><p class="mute"><a href="#/maker/${esc(p.maker_slug)}">${esc(makerName(p.maker_slug))}</a>${p.sculpt ? ' · ' + esc(p.sculpt) : ''} · ${esc(sellerLabel(p))}</p>
    <div class="buy"><ul class="listings">${listingRow(p)}</ul></div></div></div></div></section>`;
  $('.listings').addEventListener('click', listingClick);
}

function cartLines() {
  return S.cart.map(c => ({ ...c, p: S.products.find(p => p.id === c.id) })).filter(c => c.p);
}
function viewCart() {
  const lines = cartLines();
  const bad = lines.filter(l => !l.p.active || l.p.stock < l.qty);
  const total = lines.reduce((a, l) => a + l.p.price * l.qty, 0);
  const prof = auth.user?.profile || {};
  main.innerHTML = `<section class="sec"><div class="wrap narrow">
    <div class="sec-h"><div><h2>장바구니 · 주문</h2><p>주문 신청 후 안내되는 계좌로 입금하면 확인 후 발송합니다.</p></div></div>
    ${lines.length ? `<ul class="cart">${lines.map(l => `<li>
        <span class="cart-img">${l.p.cw_id ? img(l.p.cw_id, l.p.title) : ''}</span>
        <span class="cart-t">${condBadge(l.p)} <b>${esc(l.p.title)}</b><span class="mute small">${esc(makerName(l.p.maker_slug))} · ${esc(sellerLabel(l.p))}</span>${!l.p.active || l.p.stock < l.qty ? '<span class="bad small">재고 부족 — 수량을 줄여 주세요</span>' : ''}</span>
        <select data-q="${esc(l.id)}" aria-label="수량">${Array.from({ length: Math.max(1, Math.min(5, l.p.stock)) }, (_, k) => `<option ${k + 1 === l.qty ? 'selected' : ''}>${k + 1}</option>`).join('')}</select>
        <span class="cart-p">${won(l.p.price * l.qty)}</span>
        <button class="x" type="button" data-rm="${esc(l.id)}" aria-label="빼기">✕</button></li>`).join('')}</ul>
      <p class="total">합계 <b>${won(total)}</b> <span class="mute small">배송비는 입금 안내 때 함께 알려 드립니다</span></p>
      ${lines.some(l => l.p.seller_id) ? '<p class="note small">작가 직판·회원 중고 상품은 판매자가 직접 발송하고, 받은 뒤 주문 내역에서 ‘수령 확인’을 눌러 주세요. 그때 판매자에게 정산됩니다(안전거래).</p>' : ''}
      <form id="co" class="co" novalidate>
        <h3>받는 분</h3>
        <label class="fld"><span>이름</span><input name="name" required maxlength="40" autocomplete="name" value="${esc(prof.name || '')}"></label>
        <label class="fld"><span>휴대폰</span><input name="phone" required inputmode="numeric" maxlength="13" autocomplete="tel" placeholder="01012345678" value="${esc(prof.phone || '')}"></label>
        <label class="fld"><span>주소</span><input name="address" required minlength="5" maxlength="200" autocomplete="street-address"></label>
        <label class="fld"><span>요청 사항 (선택)</span><input name="memo" maxlength="300"></label>
        <label class="chk"><input type="checkbox" name="agree" required> [필수] 주문 처리·배송을 위해 이름, 연락처, 주소를 수집·이용하는 데 동의합니다. (주문 완료 후 5년 보관, 전자상거래법)</label>
        <p class="err" role="alert" id="coErr"></p>
        <button class="btn wide" type="submit" ${bad.length ? 'disabled' : ''}>${auth.user ? `${won(total)} 주문 신청` : '로그인하고 주문하기'}</button>
      </form>` : `<div class="empty"><b>장바구니가 비어 있어요</b><a href="#/shop">구매</a>에서 재고가 있는 작품을 골라 보세요.</div>`}
  </div></section>`;
  if (!lines.length) return;
  main.addEventListener('change', e => { const s = e.target.closest('[data-q]'); if (!s) return; S.cart.find(c => c.id === +s.dataset.q).qty = +s.value; store.set('mk.cart', S.cart); renderHeader(); viewCart(); }, { once: true });
  $$('[data-rm]').forEach(b => b.addEventListener('click', () => { S.cart = S.cart.filter(c => c.id !== +b.dataset.rm); store.set('mk.cart', S.cart); renderHeader(); viewCart(); }));
  $('#co').addEventListener('submit', async e => {
    e.preventDefault();
    if (needLogin('#/cart')) return;
    const f = e.target, err = $('#coErr');
    const c = { name: f.name.value.trim(), phone: f.phone.value.replace(/\D/g, ''), address: f.address.value.trim(), memo: f.memo.value.trim() };
    if (!c.name) return err.textContent = '이름을 적어 주세요.';
    if (!PHONE.test(c.phone)) return err.textContent = '휴대폰 번호를 확인해 주세요. (예: 01012345678)';
    if (c.address.length < 5) return err.textContent = '주소를 정확히 적어 주세요.';
    if (!f.agree.checked) return err.textContent = '개인정보 수집·이용에 동의해 주세요.';
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = '주문 접수 중…';
    try {
      const id = await api.orders.place(S.cart.map(x => ({ id: x.id, qty: x.qty })), c);
      S.cart = []; store.set('mk.cart', S.cart);
      await Promise.all([loadShared(), loadUserData()]); renderHeader();
      const bank = await api.settings.get('bank_account').catch(() => '');
      main.innerHTML = `<section class="sec"><div class="wrap narrow done">
        <h2>주문 신청이 접수됐어요</h2><p>주문번호 <b>#${esc(id)}</b></p>
        <div class="buy"><p class="buy-l">입금 계좌</p><p class="buy-p small">${esc(bank || '입금 계좌는 곧 연락처로 안내해 드립니다.')}</p><p class="mute small">입금자명을 주문자 이름과 같게 해 주세요. 입금이 확인되면 작품이 My Atlas 전시실에 자동으로 올라가요.</p></div>
        <div class="row"><a class="btn" href="#/orders">주문 내역</a><a class="btn ghost" href="#/atlas">My Atlas</a></div></div></section>`;
    } catch (ex) { err.textContent = errMsg(ex); btn.disabled = false; btn.textContent = '다시 시도'; }
  });
}

const ST = { pending: '입금 대기', paid: '입금 확인', shipped: '배송 중', done: '완료', cancelled: '취소' };
const SHIP = { waiting: '판매자 발송 준비', shipped: '판매자 발송함', received: '수령 확인', settled: '정산 완료' };
const KIND = { custom: '커스텀 문의', collab: '콜라보 신청', buy: '구매 문의' };
const CST = { new: '접수', contacted: '연락함', accepted: '수락', declined: '거절', closed: '종료' };
async function viewOrders() {
  if (!auth.user) { main.innerHTML = `<div class="empty pad"><b>로그인이 필요합니다</b></div>`; return openLogin('#/orders'); }
  main.innerHTML = `<section class="sec"><div class="wrap narrow"><div class="sec-h"><div><h2>주문 내역</h2><p>작가 직판·중고 상품은 받은 뒤 <b>수령 확인</b>을 눌러야 판매자에게 정산돼요(안전거래).</p></div></div><div id="ol"><div class="spinner"></div></div>
    <div class="sec-h mt"><div><h2>공제 신청</h2></div></div><div id="gl"></div>
    <div class="sec-h mt"><div><h2>보낸 문의 · 콜라보 신청</h2></div></div><div id="cl"></div></div></section>`;
  try {
    const [os, cs, es, bank] = await Promise.all([api.orders.mine(), api.custom.mine(), api.gb.myEntries().catch(() => []), api.settings.get('bank_account').catch(() => '')]);
    const itemHtml = (o, i) => {
      const seller = i.seller_id ? `<span class="small mute">${i.condition === 'used' ? '회원 판매' : '작가 직판'}</span>` : '';
      const ship = i.seller_id && ['paid', 'shipped', 'done'].includes(o.status) ? `<span class="st st-${esc(i.ship_status)}">${SHIP[i.ship_status] || ''}</span>${i.tracking ? ` <span class="small">송장 ${esc(i.tracking)}</span>` : ''}${i.ship_status === 'shipped' ? ` <button class="btn sm" type="button" data-rcv="${esc(o.id)}:${esc(i.product_id)}">수령 확인</button>` : ''}` : '';
      return `<li>${condBadge(i)} ${esc(i.title)} × ${esc(i.qty)} <span class="mute">${won(i.price * i.qty)}</span> ${seller} ${ship}</li>`;
    };
    $('#ol').innerHTML = os.length ? os.map(o => `<div class="order"><div class="order-h"><b>#${esc(o.id)}</b><span class="st st-${esc(o.status)}">${ST[o.status] || ''}</span><span class="mute small">${esc(fmtTime(o.created_at))}</span></div>
      <ul>${(o.order_items || []).map(i => itemHtml(o, i)).join('')}</ul>
      <p>합계 <b>${won(o.total)}</b></p>${o.status === 'pending' ? `<p class="mute small">입금 계좌: ${esc(bank || '연락처로 안내')}</p><button class="btn ghost sm" type="button" data-cancel="${esc(o.id)}">주문 취소</button>` : ''}</div>`).join('') : '<p class="mute">아직 주문이 없어요. <a href="#/shop">구매하러 가기</a></p>';
    $('#gl').innerHTML = es.length ? es.map(e => { const g = S.gbs.find(x => String(x.id) === String(e.gb_id)); return `<div class="order"><div class="order-h"><a href="#/gb/${esc(e.gb_id)}"><b>${esc(g?.title || `공제 #${e.gb_id}`)}</b></a><span class="st st-${esc(e.status)}">${ENTRY[e.status] || ''}</span><span class="mute small">${esc(fmtTime(e.created_at))}</span></div>
      <p>${num(e.qty)}개 · <b>${won(e.amount)}</b></p>${e.status === 'pending' ? `<p class="mute small">입금 계좌: ${esc(bank || '연락처로 안내')}</p><button class="btn ghost sm" type="button" data-ce="${esc(e.id)}">신청 취소</button>` : ''}${e.status === 'refund_needed' ? '<p class="small">목표 인원이 모이지 않아 환불을 준비 중이에요. 적어 주신 환불 계좌로 보내 드립니다.</p>' : ''}</div>`; }).join('') : '<p class="mute">신청한 공제가 없어요. <a href="#/gb">진행 중인 공제 보기</a></p>';
    $('#cl').innerHTML = cs.length ? cs.map(r => `<div class="order"><div class="order-h"><b>${esc(makerName(r.maker_slug))}</b><span class="cond ${r.kind === 'collab' ? 'collab' : ''}">${KIND[r.kind] || '문의'}</span><span class="st">${CST[r.status] || ''}</span><span class="mute small">${esc(fmtTime(r.created_at))}</span></div><p class="pre">${esc(r.message)}</p></div>`).join('') : '<p class="mute">보낸 문의가 없어요.</p>';
    $$('[data-cancel]').forEach(b => b.addEventListener('click', async () => {
      try { await api.orders.cancel(+b.dataset.cancel); await loadShared(); toast('주문을 취소했습니다'); viewOrders(); } catch (e) { toast(errMsg(e), 'bad'); }
    }));
    $$('[data-ce]').forEach(b => b.addEventListener('click', async () => {
      try { await api.gb.cancelEntry(+b.dataset.ce); await loadShared(); toast('공제 신청을 취소했습니다'); viewOrders(); } catch (e) { toast(errMsg(e), 'bad'); }
    }));
    $$('[data-rcv]').forEach(b => b.addEventListener('click', async () => {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '정말 받으셨나요? 한 번 더 누르면 확정'; return; }
      const [o, pid] = b.dataset.rcv.split(':').map(Number);
      try { await api.sales.confirm(o, pid); api.push.poke(); toast('수령 확인했어요. 판매자에게 정산됩니다.'); viewOrders(); } catch (e) { toast(errMsg(e), 'bad'); }
    }));
  } catch (e) { $('#ol').textContent = errMsg(e); }
}

/* ===================== 알림함 ===================== */
async function viewAlerts() {
  if (!auth.user) { main.innerHTML = `<div class="empty pad"><b>로그인이 필요합니다</b></div>`; return openLogin('#/alerts'); }
  main.innerHTML = `<section class="sec"><div class="wrap narrow"><div class="sec-h"><div><h2>알림함</h2><p>수집한 작품·응원하는 작가의 새제품·중고 등록, 공제 소식, 주문 진행 상황이 여기에 모여요.</p></div>
    <div class="row"><button class="btn ghost sm" type="button" id="ra">모두 읽음</button><a class="btn ghost sm" href="#/account">알림 설정</a></div></div><div id="al"><div class="spinner"></div></div></div></section>`;
  const draw = async () => {
    const ns = await api.notifications.list();
    $('#al').innerHTML = ns.length ? `<ul class="alerts">${ns.map(n => `<li class="${n.read_at ? '' : 'unread'}"><a href="${esc(String(n.url || '').startsWith('#/') ? n.url : '#/alerts')}" data-n="${esc(n.id)}"><b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ''}<small class="mute">${esc(fmtTime(n.created_at))}</small></a><button class="icon-btn" type="button" data-del="${esc(n.id)}" aria-label="삭제">×</button></li>`).join('')}</ul>`
      : '<div class="empty"><b>새 알림이 없어요</b>작품을 <a href="#/collect">수집</a>하거나 작가를 응원하면 판매 소식을 알려 드려요.</div>';
  };
  const sync = async () => { await refreshUnread(); renderHeader(); };
  try { await draw(); } catch (e) { $('#al').textContent = errMsg(e); }
  $('#ra').addEventListener('click', async () => { try { await api.notifications.read(null); await draw(); await sync(); } catch (e) { toast(errMsg(e), 'bad'); } });
  $('#al').addEventListener('click', async e => {
    const d = e.target.closest('[data-del]');
    if (d) { try { await api.notifications.remove(+d.dataset.del); await draw(); await sync(); } catch (ex) { toast(errMsg(ex), 'bad'); } return; }
    const a = e.target.closest('[data-n]');
    if (a) { api.notifications.read([+a.dataset.n]).then(sync).catch(() => {}); }
  });
}

/* ===================== 수집 (즐겨찾기) ===================== */
function viewCollect() {
  main.innerHTML = `<section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>수집</h2><p>마음에 든 작품을 모아 두는 곳이에요. ${auth.user ? '계정에 저장돼 어느 기기에서든 볼 수 있어요.' : '로그인하면 계정에 저장됩니다.'}</p></div>${S.favs.length ? '<a class="btn ghost" href="#/discover">수집 기반 추천 보기</a>' : ''}</div>
    <div id="fv"></div></div></section>`;
  if (!S.favs.length) { $('#fv').innerHTML = `<div class="empty"><b>아직 수집한 작품이 없어요</b>작품 상세에서 ‘수집’을 누르면 여기에 모입니다. <a href="#/discover">발견하기</a></div>`; return; }
  pagedGrid($('#fv'), S.favs.slice(), subMakerSculpt);
}

/* ===================== 내 정보 ===================== */
function viewAccount() {
  if (!auth.user) { main.innerHTML = `<div class="empty pad"><b>로그인이 필요합니다</b></div>`; return openLogin('#/account'); }
  const p = auth.user.profile || {}, u = auth.user;
  const ROLE = { admin: '관리자', maker: '작가', customer: '회원' };
  main.innerHTML = `<section class="sec"><div class="wrap narrow">
    <div class="sec-h"><div><h2>내 정보 · 알림 설정</h2><p>${esc(ROLE[u.role] || '회원')}${u.maker_slug ? ` · ${esc(makerName(u.maker_slug))}` : ''}</p></div></div>
    <dl class="dl compact"><dt>로그인</dt><dd>${u.email ? `이메일 ${esc(u.email)}` : ''}${u.email && u.phone ? ' · ' : ''}${u.phone && !u.email ? `휴대폰 ${esc(auth.contact)} <span class="cond new">문자 인증됨</span>` : ''}</dd></dl>
    <div class="box" id="pushBox"><h3>웹 푸시 알림</h3><p class="mute small">수집한 작품·응원하는 작가의 <b>새제품·중고</b>가 올라오거나, 공제가 열리고 닫힐 때 이 기기로 알려 드려요.</p><div id="pushSt"><div class="spinner"></div></div></div>
    <form id="pf" class="co" novalidate>
      <label class="fld"><span>이름</span><input name="name" maxlength="40" autocomplete="name" value="${esc(p.name || '')}"></label>
      <label class="fld"><span>휴대폰 (알림톡 수신·배송 연락용)</span><input name="phone" inputmode="numeric" maxlength="13" autocomplete="tel" placeholder="01012345678" value="${esc(p.phone || '')}"></label>
      <fieldset class="consent"><legend>신규 아티산 런칭 소식</legend>
        <label class="chk"><input type="checkbox" name="mk" ${p.marketing_opt_in ? 'checked' : ''}> [선택] 신규 아티산 키캡 런칭·입고 등 광고성 정보를 카카오 알림톡으로 받겠습니다.</label>
        <label class="chk"><input type="checkbox" name="night" ${p.night_opt_in ? 'checked' : ''}> [선택] 야간(21시~다음 날 8시)에도 알림 받기 (알림톡·푸시)</label>
        <p class="fine">${p.marketing_opt_in && p.marketing_opt_in_at ? `수신 동의일: ${esc(fmtTime(p.marketing_opt_in_at))} · ` : ''}동의하지 않아도 모든 기능을 쓸 수 있고, 언제든 여기서 끌 수 있어요. 야간 동의가 없으면 밤에 생긴 알림은 알림함에만 쌓이고 아침 8시 이후에 보내 드려요.</p>
      </fieldset>
      <p class="err" role="alert" id="pErr"></p>
      <button class="btn" type="submit">저장</button>
    </form>
    <p class="mute small mt">${u.role === 'customer' ? '작가이신가요? <a href="#/sell/maker">작가 인증 신청</a>을 하면 새제품 판매·공제 개설·콜라보 신청함을 쓸 수 있어요.' : '<a href="#/sell">판매 관리</a>'}</p>
    </div></section>`;
  const drawPush = async () => {
    const st = await pushState().catch(() => 'unsupported');
    const M = {
      'ios-install': '아이폰·아이패드는 Safari 공유 버튼 → <b>홈 화면에 추가</b>로 앱처럼 설치한 뒤, 거기서 열어야 푸시를 받을 수 있어요(iOS 16.4 이상).',
      unsupported: '이 브라우저는 웹 푸시를 지원하지 않아요. 알림은 사이트의 알림함에 쌓입니다.',
      denied: '알림이 차단돼 있어요. 브라우저 주소창의 사이트 설정에서 알림을 ‘허용’으로 바꿔 주세요.',
      on: '<span class="cond new">켜짐</span> 이 기기로 푸시 알림을 받고 있어요.',
      off: '꺼져 있어요.'
    };
    $('#pushSt').innerHTML = `<p class="small">${M[st]}</p>${st === 'on' ? '<button class="btn ghost sm" type="button" id="pOff">이 기기 알림 끄기</button>' : st === 'off' ? '<button class="btn sm" type="button" id="pOn">이 기기에서 알림 받기</button>' : ''}`;
    $('#pOn')?.addEventListener('click', async e => { e.target.disabled = true; try { await enablePush(api); toast('푸시 알림을 켰어요'); } catch (ex) { toast(ex.message || errMsg(ex), 'bad'); } drawPush(); });
    $('#pOff')?.addEventListener('click', async () => { try { await disablePush(api); toast('푸시 알림을 껐어요'); } catch (ex) { toast(errMsg(ex), 'bad'); } drawPush(); });
  };
  drawPush();
  $('#pf').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, phone = f.phone.value.replace(/\D/g, '');
    if (phone && !PHONE.test(phone)) return $('#pErr').textContent = '휴대폰 번호를 확인해 주세요.';
    if (f.mk.checked && !phone) return $('#pErr').textContent = '알림톡을 받으려면 휴대폰 번호가 필요해요.';
    try { await api.profile.save({ name: f.name.value.trim(), phone: phone || null, marketing_opt_in: f.mk.checked, night_opt_in: f.night.checked }); toast('저장했습니다'); viewAccount(); }
    catch (ex) { $('#pErr').textContent = errMsg(ex); }
  });
}

/* ===================== 소개 ===================== */
function viewAbout() {
  const T = INDEX.totals;
  main.innerHTML = `<section class="sec"><div class="wrap prose">
    <h2 class="h1">Madekeycaps 소개</h2>
    <p>Madekeycaps 는 아티산 키캡을 백과사전처럼 찾아보고, 재고가 있으면 바로 구매하고, 좋아하는 작가를 응원하는 곳입니다. 지금 작가 ${num(T.makers)}명, 조각 ${num(T.sculpts)}개, 컬러웨이 ${num(T.colorways)}점이 정리돼 있어요.</p>
    <h2>이렇게 이용하세요</h2>
    <ul>
      <li><b>작가</b>: 작가별 조각과 컬러웨이를 보고, <b>응원하기</b>로 팬이 되거나 <b>커스텀 주문</b>을 문의하세요.</li>
      <li><b>발견</b>: 좋아하는 스타일을 고르면 취향 추천을 해 드려요.</li>
      <li><b>구매</b>: 장바구니 → 주문 신청 → 계좌이체. 상품마다 <span class="cond new">새제품</span>(작가가 직접 올린 것) / <span class="cond used">중고</span>(회원이 올린 것)가 표시돼요.</li>
      <li><b>판매</b>: 내 My Atlas 에 있는 작품이나 도감의 작품을 골라 중고로 올릴 수 있어요. 실물 사진과 상태 등급(새것 같음·사용감 적음·사용감 있음·하자 있음)이 필수입니다. 작가 인증을 받으면 새제품을 올리고 공제를 열 수 있어요.</li>
      <li><b>안전거래</b>: 구매자가 낸 돈은 Madekeycaps 가 보관하고, 판매자가 발송 → 구매자가 ‘수령 확인’을 누른 뒤 판매자에게 정산합니다(수수료는 판매 화면에 표시).</li>
      <li><b>공제</b>: 작가가 수량·기간을 정해 열면 오픈 전까지 ‘판매 예정’으로 뜨고, 미리 결제해 신청합니다. 오픈 시각에 목표 인원이 모이면 할인가로 확정, 모자라면 공제가 취소되고 전액 환불돼요. 블라인드 공제는 오픈 전까지 사진·이름을 가립니다.</li>
      <li><b>콜라보</b>: 작가 페이지의 ‘이 작가와 콜라보하기’로 브랜드·키보드·컬러웨이 콜라보를 제안할 수 있어요.</li>
      <li><b>알림</b>: 수집한 작품과 응원하는 작가에게 새제품·중고·공제가 올라오면 알림함과 웹 푸시로 알려 드려요(내 정보에서 켜기).</li>
      <li><b>수집</b>: 마음에 든 작품을 모아 두는 즐겨찾기입니다.</li>
      <li><b>My Atlas</b>: 내가 가진 아티산을 전시하는 나만의 전시실. 구매한 작품은 자동으로 전시되고, 그 작가는 ‘내 작가’에 추가돼 신작이 나오면 NEW 로 알려 드려요.</li>
    </ul>
    <h2>용어</h2>
    <ul><li><b>공제 vs 드롭</b>: <b>공제</b>(공동제작, Group Buy)는 기간 동안 주문을 모아 최소 인원이 넘으면 제작하는 방식이고, <b>드롭</b>은 정해진 시각에 이미 만든 한정 수량을 선착순·추첨으로 파는 방식이에요. Madekeycaps 의 ‘공제’는 앞의 방식입니다.</li><li><b>조각(sculpt)</b>: 작가가 만든 하나의 형태.</li><li><b>컬러웨이</b>: 같은 조각을 다른 색·재료로 캐스팅한 버전.</li><li><b>수량</b>: 해당 컬러웨이의 총 제작 개수(기록된 경우).</li><li><b>스템</b>: 키캡이 꽂히는 스위치 규격(MX, Topre 등).</li></ul>
    <h2>데이터 출처와 권리</h2>
    <p>작가 정보와 작품 메타데이터는 커뮤니티 아카이브 <a href="https://www.keycap-archivist.com" rel="noopener noreferrer">Keycap Archivist</a> 공개 데이터베이스(작가·수집가가 관리하는 keycap.info 카탈로그)에서 매일 가져옵니다. 작품 이미지와 디자인의 권리는 각 작가에게 있으며, 이미지는 Keycap Archivist 서버에서 직접 불러와 보여 줍니다. 판매 상품은 Madekeycaps·인증된 작가·회원이 직접 등록한 것만 표시합니다.</p>
    <h2>개인정보</h2>
    <p>로그인은 휴대폰 문자 인증 또는 이메일 링크로 하며 비밀번호를 저장하지 않습니다. 주문 시 받는 이름·연락처·주소는 주문 처리와 배송에만 쓰며, 런칭 알림은 따로 동의한 분께만 보냅니다.${(window.MK_CONFIG || {}).contact ? ` 문의: ${esc(window.MK_CONFIG.contact)}` : ''}</p>
  </div></section>`;
}

function viewNotFound() { main.innerHTML = `<div class="empty pad"><b>페이지를 찾을 수 없어요</b><a href="#/">처음으로</a></div>`; }
function viewError() {
  main.innerHTML = `<div class="empty pad"><b>데이터를 불러오지 못했어요</b><button class="btn ghost" type="button" id="rl">새로 고침</button></div>`;
  $('#rl').addEventListener('click', () => location.reload());
}

/* ===================== 라이트박스 ===================== */
const lb = { items: [], k: 0, last: null };
function openLB(items, k) {
  lb.items = items; lb.k = k; lb.last = document.activeElement;
  $('#lb').hidden = false; document.body.classList.add('locked'); showLB(); $('.lb-x').focus();
}
function closeLB() { $('#lb').hidden = true; document.body.classList.remove('locked'); $('#lbImg').removeAttribute('src'); lb.last?.focus?.(); }
function showLB() {
  const it = lb.items[lb.k], m = BY.get(it.m) || {};
  const im = $('#lbImg'); im.classList.add('wait'); $('.lb-spin').hidden = false;
  im.onload = () => { im.classList.remove('wait'); $('.lb-spin').hidden = true; };
  im.onerror = () => { if (im.dataset.fb !== it.i) { im.dataset.fb = it.i; im.src = thumb(it.i); } else { $('.lb-spin').hidden = true; im.classList.remove('wait'); } };
  im.src = full(it.i); im.alt = `${it.n} — ${it.sc}`;
  logView(it);
  $('#lbMaker').innerHTML = `<a href="#/maker/${esc(it.m)}">${esc(m.name || '')}</a>`;
  $('#lbTitle').textContent = it.n || '이름 미상';
  $('#lbSculpt').textContent = `조각: ${it.sc}`;
  const rows = [];
  if (it.d || it.t) rows.push(['출시', fmtDate(it.d, it.t)]);
  if (it.c) rows.push(['수량', `${it.c}개`]);
  if (it.s?.length) rows.push(['스템', it.s.map(x => STEMS[x] || x).join(', ')]);
  const ss = stockSummary(it.i), pr = S.prices[it.m];
  rows.push(['판매', ss ? `${won(ss.min)}부터 · ${[ss.nNew && `새제품 ${ss.nNew}`, ss.nUsed && `중고 ${ss.nUsed}`].filter(Boolean).join(' · ')}` : pr ? `참고 ${won(pr.min_price)} ~ ${won(pr.max_price)}` : '판매 중인 상품 없음']);
  $('#lbMeta').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('');
  $('#lbTags').innerHTML = [it.nw && '<span class="nw">NEW</span>', ...(it.st || []).map(g => `<span class="tag">${esc(styleName(g))}</span>`)].filter(Boolean).join('');
  $('#lbFav').dataset.fav = it.i;
  $('#lbDetail').href = `#/item/${it.m}/${it.i}`;
  $('#lbPrev').disabled = lb.k === 0; $('#lbNext').disabled = lb.k >= lb.items.length - 1;
  $('#lbPos').textContent = `${num(lb.k + 1)} / ${num(lb.items.length)}`;
  paintMarks();
  [lb.items[lb.k + 1], lb.items[lb.k - 1]].forEach(n => { if (n) new Image().src = full(n.i); });
}
const stepLB = d => { const k = lb.k + d; if (k >= 0 && k < lb.items.length) { lb.k = k; showLB(); } };
$('#lb').addEventListener('click', e => { if (e.target.closest('[data-close]') || e.target.closest('#lbMaker a, #lbDetail')) closeLB(); });
$('#lbPrev').addEventListener('click', () => stepLB(-1));
$('#lbNext').addEventListener('click', () => stepLB(1));
$('#lbFav').addEventListener('click', () => toggleFav(lb.items[lb.k]));
document.addEventListener('keydown', e => {
  if ($('#lb').hidden) return;
  if (e.key === 'Escape') closeLB(); else if (e.key === 'ArrowLeft') stepLB(-1); else if (e.key === 'ArrowRight') stepLB(1);
  else if (e.key === 'Tab') {
    const f = $$('#lb button:not([disabled]), #lb a[href]'); const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
});
let tx = null;
$('.lb-fig').addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
$('.lb-fig').addEventListener('touchend', e => { if (tx == null) return; const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 50) stepLB(d < 0 ? 1 : -1); tx = null; });

// 이미지 로딩
document.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
document.addEventListener('error', e => {
  const t = e.target; if (t.tagName !== 'IMG' || t.dataset.failed || t.id === 'lbImg') return;
  t.dataset.failed = 1; const b = document.createElement('div'); b.className = 'img-x'; b.textContent = '이미지 없음'; t.replaceWith(b);
}, true);

/* ===================== 라우터 ===================== */
const ctx = {
  get INDEX() { return INDEX; }, BY, S, api, auth, loadMaker, makerName, styleName, openLB, openLogin, needLogin, toast, errMsg,
  myMakersNew, cwCard, pagedGrid, loadShared, loadUserData, renderHeader, findItem, photoUrl, refreshUnread, refresh: () => route()
};
const NAV = { makers: 'makers', maker: 'makers', discover: 'discover', new: 'discover', shop: 'shop', product: 'shop', cart: 'shop', sell: 'sell', gb: 'gb', collect: 'collect', about: 'about' };
let prevPage = null;
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return ''; } });
  const [page = '', a = '', b = '', c = ''] = parts;
  if (!$('#lb').hidden) closeLB();
  $('#dlg').open && $('#dlg').close();
  $$('details.menu[open]').forEach(d => { d.open = false; });
  if (pager) { pager.disconnect(); pager = null; }
  $$('[data-nav]').forEach(n => n.classList.toggle('on', n.dataset.nav === NAV[page]));
  document.title = 'Madekeycaps — 아티산 키캡 도감 · 구매';
  const R = {
    '': viewHome, makers: viewMakers, new: viewNew, discover: viewDiscover, shop: viewShop, cart: viewCart, orders: viewOrders,
    collect: viewCollect, account: viewAccount, about: viewAbout, alerts: viewAlerts,
    sell: () => viewSell(ctx, a, b, c), gb: () => viewGB(ctx, a, b),
    atlas: () => viewAtlas(ctx), admin: () => viewAdmin(ctx)
  };
  if (page === 'maker') viewMaker(a, b);
  else if (page === 'item') viewItem(a, b);
  else if (page === 'product') viewProduct(a);
  else (R[page] || viewNotFound)();
  if (page !== 'maker' && page !== prevPage) window.scrollTo(0, 0);
  prevPage = page;
  main.focus({ preventScroll: true });
}
window.addEventListener('hashchange', route);
$('#cartBtn').addEventListener('click', () => { location.hash = '#/cart'; });
document.addEventListener('click', e => { if (!e.target.closest('details.menu')) $$('details.menu[open]').forEach(d => { d.open = false; }); });

(async () => {
  try {
    await loadIndex();
    let booted = false;
    auth.onChange(async () => { if (!booted) return; await loadUserData(); renderHeader(); route(); });
    await api.init(INDEX);
    booted = true;
    await loadShared();
    await loadUserData();
    renderHeader(); route();
    registerSW();
    // 예약 실행(pg_cron)이 없어도 쌓인 알림이 푸시되도록, 로그인한 방문자가 5분에 한 번 발송을 깨움
    const kick = () => { if (!auth.user || api.mode === 'demo') return; const t = +store.get('mk.pushKick', 0); if (Date.now() - t < 300000) return; store.set('mk.pushKick', Date.now()); api.push.poke(); };
    setTimeout(kick, 3000); setInterval(kick, 300000);
    document.addEventListener('mk:demo-notify', async e => { await refreshUnread(); renderHeader(); demoLocalNotify(e.detail || {}); });
    setInterval(async () => { if (!auth.user || document.hidden) return; const n = S.unread; await refreshUnread(); if (n !== S.unread) renderHeader(); }, 60000);
  } catch (e) { console.error(e); viewError(); }
})();
