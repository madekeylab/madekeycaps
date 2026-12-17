{
'use strict';

/* ---------- 설정 ---------- */
const CDN = 'https://cdn.keycap-archivist.com/keycaps/';
const thumb = id => CDN + '250/' + id + '.jpg';
const full = id => CDN + id + '.jpg';
const PAGE = 96;
const COUNTRIES = {kr:'대한민국',us:'미국',vn:'베트남',id:'인도네시아',ca:'캐나다',br:'브라질',fr:'프랑스',th:'태국',sg:'싱가포르',cn:'중국',ph:'필리핀',jp:'일본',tw:'대만',gb:'영국',de:'독일',au:'호주',my:'말레이시아',hk:'홍콩',it:'이탈리아',es:'스페인',mx:'멕시코',nl:'네덜란드',se:'스웨덴',pl:'폴란드',ru:'러시아'};
const STEMS = {mx:'MX',topre:'Topre',alps:'Alps',choc:'Choc',tmx:'Topre+MX',bs:'BS'};
const MONTH = ['','1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];

/* ---------- 유틸 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = n => Number(n).toLocaleString('ko-KR');
const main = $('#main');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const fmtDate = (d, t) => {
  if (t) { const y = Math.floor(t / 100), m = t % 100; return m ? `${y}년 ${MONTH[m]}` : `${y}년`; }
  return d || '';
};
const years = m => m.y0 ? (m.y0 === m.y1 ? `${m.y0}` : `${m.y0}–${m.y1}`) : '';
const IC = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  ig: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6"/></svg>',
  web: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h4l10 12h4M3 18h4l3-3.6M14 9.6L17 6h4M18 3l3 3-3 3M18 15l3 3-3 3"/></svg>'
};

/* 이미지 로딩: 성공 시 페이드인, 실패 시 대체 문구 */
document.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
document.addEventListener('error', e => {
  const t = e.target;
  if (t.tagName !== 'IMG' || t.dataset.failed || t.id === 'lbImg') return;
  t.dataset.failed = 1;
  const box = document.createElement('div');
  box.className = 'img-x'; box.textContent = '이미지 없음';
  t.replaceWith(box);
}, true);
const img = (id, alt, lazy = true) => `<img src="${thumb(esc(id))}" alt="${esc(alt)}" ${lazy ? 'loading="lazy"' : ''} decoding="async">`;

/* ---------- 상태 ---------- */
let INDEX = null;              // {totals, makers, pool}
const BY = new Map();          // slug -> maker(index)
const CACHE = new Map();       // slug -> detail
const home = { q: '', cc: '', sort: 'name', az: '', scroll: 0 };
let favs = store.get('aa.favs', []);
const favSet = () => new Set(favs.map(f => f.i));
let FS = favSet();

function updateFavBadge() {
  const b = $('#favCount');
  b.hidden = !favs.length; b.textContent = favs.length;
}
function toggleFav(it) {
  if (FS.has(it.i)) favs = favs.filter(f => f.i !== it.i);
  else favs.unshift({ i: it.i, n: it.n, sc: it.sc, m: it.m, d: it.d, t: it.t, c: it.c, s: it.s, cm: it.cm, g: it.g, pc: it.pc });
  store.set('aa.favs', favs); FS = favSet(); updateFavBadge();
  document.querySelectorAll(`.cw[data-i="${CSS.escape(it.i)}"]`).forEach(el => {
    const h = el.querySelector('.heart');
    if (FS.has(it.i) && !h) el.querySelector('.ph').insertAdjacentHTML('afterend', `<span class="heart" aria-label="즐겨찾기됨">${IC.heart}</span>`);
    if (!FS.has(it.i) && h) h.remove();
  });
}

async function loadIndex() {
  const r = await fetch('data/makers.json');
  if (!r.ok) throw new Error('index ' + r.status);
  INDEX = await r.json();
  INDEX.makers.forEach(m => BY.set(m.slug, m));
}
async function loadMaker(slug) {
  if (CACHE.has(slug)) return CACHE.get(slug);
  const r = await fetch('data/makers/' + encodeURIComponent(slug) + '.json');
  if (!r.ok) throw new Error('maker ' + r.status);
  const d = await r.json();
  CACHE.set(slug, d);
  return d;
}

/* ---------- 공통 조각 ---------- */
function linkBtns(m, light) {
  const b = [];
  if (m.ig) b.push(`<a class="btn ig" href="${esc(m.ig)}" target="_blank" rel="noopener">${IC.ig}<span>@${esc(m.igh || '인스타그램')}</span></a>`);
  if (m.web) b.push(`<a class="btn ghost" href="${esc(m.web)}" target="_blank" rel="noopener">${IC.web}<span>웹사이트</span></a>`);
  if (m.dc) b.push(`<a class="btn ghost" href="${esc(m.dc)}" target="_blank" rel="noopener">${IC.chat}<span>디스코드</span></a>`);
  if (m.src) b.push(`<a class="btn ghost" href="${esc(m.src)}" target="_blank" rel="noopener">${IC.doc}<span>카탈로그 원본</span></a>`);
  return b.join('');
}
function cwCard(it, idx, sub) {
  return `<button class="cw" data-i="${esc(it.i)}" data-k="${idx}">
    <div class="ph">${img(it.i, it.n || it.sc)}</div>
    ${FS.has(it.i) ? `<span class="heart" aria-label="즐겨찾기됨">${IC.heart}</span>` : ''}
    ${it.c ? `<span class="lim">${esc(it.c)}개</span>` : ''}
    <span><span class="t">${esc(it.n || '이름 미상')}</span><span class="s">${esc(sub(it))}</span></span>
  </button>`;
}

/* 큰 목록을 조금씩 그리기 */
let pager = null;
function pagedGrid(box, items, sub) {
  if (pager) pager.disconnect();
  let shown = 0;
  const more = document.createElement('div'); more.className = 'more';
  const grid = document.createElement('div'); grid.className = 'grid';
  box.replaceChildren(grid, more);
  const step = () => {
    const next = items.slice(shown, shown + PAGE);
    grid.insertAdjacentHTML('beforeend', next.map((it, j) => cwCard(it, shown + j, sub)).join(''));
    shown += next.length;
    more.innerHTML = shown < items.length ? `<button class="btn ghost">더 보기 (${num(items.length - shown)}점 남음)</button>` : '';
  };
  more.addEventListener('click', e => { if (e.target.closest('button')) step(); });
  grid.addEventListener('click', e => {
    const c = e.target.closest('.cw'); if (c) openLB(items, +c.dataset.k);
  });
  step();
  pager = new IntersectionObserver(es => { if (es[0].isIntersecting && shown < items.length) step(); }, { rootMargin: '800px' });
  pager.observe(more);
}

/* ---------- 홈: 작가 목록 ---------- */
function viewHome() {
  const T = INDEX.totals;
  const picks = shuffle(INDEX.pool.slice()).slice(0, 12);
  const ccs = [...new Set(INDEX.makers.map(m => m.cc).filter(Boolean))].sort((a, b) => (COUNTRIES[a] || a).localeCompare(COUNTRIES[b] || b, 'ko'));
  main.innerHTML = `
  <section class="hero">
    <div class="hero-in">
      <div class="fade-in">
        <h1>손으로 빚은 키캡,<br><em>작가</em>별로 모아 보기</h1>
        <p>레진을 붓고, 조각하고, 칠해서 한 점씩 만드는 아티산 키캡. 전 세계 아티산 작가들의 조각(sculpt)과 컬러웨이를 작가별로 정리했습니다. 작가를 누르면 작품 전체와 인스타그램을 볼 수 있어요.</p>
        <ul class="stats">
          <li><b>${num(T.makers)}</b><span>작가</span></li>
          <li><b>${num(T.sculpts)}</b><span>조각(sculpt)</span></li>
          <li><b>${num(T.colorways)}</b><span>컬러웨이</span></li>
        </ul>
        <div class="row">
          <a class="btn" href="#/" data-jump>작가 둘러보기</a>
          <a class="btn ghost" href="#/discover">${IC.shuffle}<span>무작위로 발견하기</span></a>
        </div>
      </div>
      <div>
        <div class="tray" id="tray">${picks.map((p, k) => `<button class="slot" data-k="${k}" aria-label="${esc(p.n)} — ${esc(BY.get(p.m)?.name)}">${img(p.i, p.n, false)}<span>${esc(p.n)} · ${esc(BY.get(p.m)?.name)}</span></button>`).join('')}</div>
        <p class="tray-cap">아카이브에서 무작위로 고른 12점 — 눌러서 크게 보기</p>
      </div>
    </div>
  </section>
  <section class="sec" id="dir">
    <div class="wrap">
      <div class="sec-h"><div><h2>작가 디렉터리</h2><p>이름 또는 인스타그램 계정으로 찾아보세요.</p></div></div>
      <div class="bar">
        <label class="search">${IC.search}<input id="q" type="search" placeholder="작가 이름, @인스타그램 검색" value="${esc(home.q)}" aria-label="작가 검색" autocomplete="off"></label>
        <select class="sel" id="cc" aria-label="국가">
          <option value="">모든 국가</option>
          ${ccs.map(c => `<option value="${esc(c)}"${home.cc === c ? ' selected' : ''}>${esc(COUNTRIES[c] || c.toUpperCase())}</option>`).join('')}
        </select>
        <select class="sel" id="sort" aria-label="정렬">
          ${[['name','이름순'],['cw','컬러웨이 많은 순'],['sc','조각 많은 순'],['recent','최근 활동 순'],['old','활동 시작이 이른 순']].map(([v,l]) => `<option value="${v}"${home.sort === v ? ' selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="az" id="az" role="group" aria-label="첫 글자"></div>
      <p class="count" id="cnt" aria-live="polite"></p>
      <div class="makers" id="makers"></div>
    </div>
  </section>`;

  $('#tray').addEventListener('click', e => {
    const s = e.target.closest('.slot'); if (s) openLB(picks.map(poolItem), +s.dataset.k);
  });
  $('[data-jump]').addEventListener('click', e => { e.preventDefault(); $('#dir').scrollIntoView({ behavior: 'smooth' }); });
  const q = $('#q');
  q.addEventListener('input', () => { home.q = q.value; renderMakers(); });
  $('#cc').addEventListener('change', e => { home.cc = e.target.value; renderMakers(); });
  $('#sort').addEventListener('change', e => { home.sort = e.target.value; renderMakers(); });
  $('#az').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    home.az = home.az === b.dataset.l ? '' : b.dataset.l; renderMakers();
  });
  renderMakers();
  if (home.scroll) requestAnimationFrame(() => window.scrollTo(0, home.scroll));
}
const firstL = n => { const c = n.trim()[0].toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
function renderMakers() {
  const q = home.q.trim().toLowerCase().replace(/^@/, '');
  let list = INDEX.makers.filter(m =>
    (!q || m.name.toLowerCase().includes(q) || (m.igh || '').toLowerCase().includes(q)) &&
    (!home.cc || m.cc === home.cc));
  const letters = new Set(list.map(m => firstL(m.name)));
  if (home.az) list = list.filter(m => firstL(m.name) === home.az);
  const S = {
    name: (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
    cw: (a, b) => b.nc - a.nc, sc: (a, b) => b.ns - a.ns,
    recent: (a, b) => (b.y1 || 0) - (a.y1 || 0) || b.nc - a.nc,
    old: (a, b) => (a.y0 || 9999) - (b.y0 || 9999) || b.nc - a.nc
  };
  list.sort(S[home.sort]);
  $('#az').innerHTML = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(l =>
    `<button data-l="${l}" class="${home.az === l ? 'on' : ''}" ${letters.has(l) ? '' : 'disabled'} aria-pressed="${home.az === l}">${l}</button>`).join('');
  $('#cnt').textContent = `작가 ${num(list.length)}명`;
  $('#makers').innerHTML = list.length ? list.map(m => `
    <a class="mk" href="#/maker/${esc(m.slug)}">
      <div class="mk-tray n${m.cov.length}">${m.cov.map(i => `<div class="c">${img(i, m.name)}</div>`).join('')}</div>
      <div class="mk-b">
        <h3>${esc(m.name)}</h3>
        <span class="ig">${m.igh ? '@' + esc(m.igh) : '&nbsp;'}</span>
        <span class="meta"><span>조각 ${num(m.ns)}</span><span>컬러웨이 ${num(m.nc)}</span>${m.cc ? `<span>${esc(COUNTRIES[m.cc] || m.cc.toUpperCase())}</span>` : ''}${years(m) ? `<span>${years(m)}</span>` : ''}</span>
      </div>
    </a>`).join('') : `<div class="empty" style="grid-column:1/-1"><b>찾는 작가가 없어요</b>검색어나 필터를 바꿔 보세요.</div>`;
}

/* ---------- 작가 상세 ---------- */
async function viewMaker(slug, sculptId) {
  const m0 = BY.get(slug);
  if (!m0) return viewNotFound();
  document.title = `${m0.name} — 아티산 아틀라스`;
  main.innerHTML = `<div class="loading"><div class="spinner"></div><p>${esc(m0.name)}의 작품을 불러오는 중…</p></div>`;
  let m;
  try { m = await loadMaker(slug); } catch { return viewError(); }
  if (location.hash.split('/')[2] !== slug) return; // 그새 다른 페이지로 이동

  const all = [];
  m.sculpts.forEach(s => s.cw.forEach((c, k) => all.push({ ...c, sc: s.n, sid: s.i, m: slug, o: all.length })));
  const st = { sid: m.sculpts.some(s => s.i === sculptId) ? sculptId : '', q: '', sort: 'cat' };

  main.innerHTML = `
  <section class="mhead">
    <div class="mhead-in">
      <div class="fade-in">
        <a class="crumb" href="#/">${IC.back}작가 목록</a>
        <h1>${esc(m.name)}</h1>
        ${m.igh ? `<p class="handle">@${esc(m.igh)}</p>` : '<p class="handle">&nbsp;</p>'}
        <ul class="stats">
          <li><b>${num(m.ns)}</b><span>조각</span></li>
          <li><b>${num(m.nc)}</b><span>컬러웨이</span></li>
          ${years(m) ? `<li><b>${years(m)}</b><span>기록된 활동 연도</span></li>` : ''}
          ${m.cc ? `<li><b>${esc(COUNTRIES[m.cc] || m.cc.toUpperCase())}</b><span>국가</span></li>` : ''}
        </ul>
        <div class="row">${linkBtns(m)}</div>
      </div>
      <div class="mcover" aria-hidden="true">${m.cov.map(i => `<div>${img(i, '', false)}</div>`).join('')}</div>
    </div>
  </section>
  <div class="rail-wrap"><div class="rail" id="rail" role="tablist" aria-label="조각(sculpt) 선택"></div></div>
  <section class="sec">
    <div class="wrap">
      <div class="bar">
        <label class="search">${IC.search}<input id="cq" type="search" placeholder="컬러웨이 이름 검색" aria-label="컬러웨이 검색" autocomplete="off"></label>
        <select class="sel" id="csort" aria-label="정렬">
          <option value="cat">카탈로그 순</option><option value="new">최신 출시 순</option><option value="old">오래된 출시 순</option><option value="name">이름순</option>
        </select>
      </div>
      <div class="sculpt-info" id="sinfo"></div>
      <p class="count" id="ccnt" aria-live="polite"></p>
      <div id="cws"></div>
    </div>
  </section>`;

  const rail = $('#rail');
  rail.innerHTML = `<button class="chip all" role="tab" data-s="">전체 <small>${num(all.length)}</small></button>` +
    m.sculpts.map(s => `<button class="chip" role="tab" data-s="${esc(s.i)}">${img(s.cw[0].i, s.n)}${esc(s.n)} <small>${num(s.cw.length)}</small></button>`).join('');
  rail.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    st.sid = b.dataset.s;
    history.replaceState(null, '', `#/maker/${slug}${st.sid ? '/' + st.sid : ''}`);
    draw(true);
  });
  $('#cq').addEventListener('input', e => { st.q = e.target.value.trim().toLowerCase(); draw(); });
  $('#csort').addEventListener('change', e => { st.sort = e.target.value; draw(); });

  function draw(fromRail) {
    rail.querySelectorAll('.chip').forEach(c => {
      const on = c.dataset.s === st.sid; c.classList.toggle('on', on); c.setAttribute('aria-selected', on);
      if (on && st.sid && !fromRail) rail.scrollLeft = c.offsetLeft - rail.clientWidth / 2 + c.offsetWidth / 2;
    });
    let list = all.filter(c => (!st.sid || c.sid === st.sid) && (!st.q || c.n.toLowerCase().includes(st.q)));
    const S = { cat: (a, b) => a.o - b.o, new: (a, b) => (b.t || 0) - (a.t || 0) || a.o - b.o, old: (a, b) => (a.t || 999999) - (b.t || 999999) || a.o - b.o, name: (a, b) => a.n.localeCompare(b.n, 'en') };
    list = list.slice().sort(S[st.sort]);
    const s = m.sculpts.find(x => x.i === st.sid);
    const info = [];
    if (s) {
      info.push(`<span>조각 <b>${esc(s.n)}</b></span>`);
      if (s.d) info.push(`<span>출시 <b>${esc(s.d)}</b></span>`);
      if (s.p) info.push(`<span>형태 <b>${s.p === 'blank' ? '블랭크' : /^sculpt/.test(s.p) ? '조형' : esc(s.p)}</b></span>`);
      if (s.ds) info.push(`<span>디자인 <b>${({physical:'수작업 원형',digital:'디지털 모델링',hybrid:'하이브리드'})[s.ds] || esc(s.ds)}</b></span>`);
      if (s.ca) info.push(`<span>캐스팅 <b>${({resin:'레진',mixed:'혼합 소재'})[s.ca] || esc(s.ca)}</b></span>`);
    }
    $('#sinfo').innerHTML = info.join('');
    $('#sinfo').hidden = !info.length;
    $('#ccnt').textContent = `컬러웨이 ${num(list.length)}점`;
    if (!list.length) { $('#cws').innerHTML = `<div class="empty"><b>일치하는 컬러웨이가 없어요</b>다른 이름으로 검색해 보세요.</div>`; return; }
    pagedGrid($('#cws'), list, it => [st.sid ? '' : it.sc, fmtDate(it.d, it.t)].filter(Boolean).join(' · '));
  }
  draw();
  window.scrollTo(0, 0);
}

/* ---------- 발견 ---------- */
const poolItem = p => ({ i: p.i, n: p.n, sc: p.sc, m: p.m });
function viewDiscover() {
  main.innerHTML = `
  <section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>무작위로 발견하기</h2><p>${num(INDEX.makers.length)}명의 작가에게서 고른 작품을 섞어 보여 드려요. 마음에 드는 작품에서 작가 페이지로 이동할 수 있습니다.</p></div>
      <button class="btn" id="shuf">${IC.shuffle}<span>다시 섞기</span></button></div>
    <div id="disc"></div>
  </div></section>`;
  const run = () => {
    const items = shuffle(INDEX.pool.slice()).slice(0, 48).map(poolItem);
    pagedGrid($('#disc'), items, it => `${BY.get(it.m)?.name || ''} · ${it.sc}`);
    $('#disc .grid').classList.add('disc');
  };
  $('#shuf').addEventListener('click', run);
  run();
}

/* ---------- 즐겨찾기 ---------- */
function viewFavs() {
  main.innerHTML = `
  <section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>즐겨찾기</h2><p>작품을 크게 본 뒤 ‘즐겨찾기’를 누르면 여기에 모입니다. 이 브라우저에만 저장돼요.</p></div></div>
    <div id="fv"></div>
  </div></section>`;
  if (!favs.length) { $('#fv').innerHTML = `<div class="empty"><b>아직 즐겨찾기한 작품이 없어요</b><a href="#/discover">발견하기</a>에서 마음에 드는 키캡을 찾아보세요.</div>`; return; }
  pagedGrid($('#fv'), favs.slice(), it => `${BY.get(it.m)?.name || ''} · ${it.sc}`);
}

/* ---------- 소개 ---------- */
function viewAbout() {
  const T = INDEX.totals;
  main.innerHTML = `
  <section class="sec"><div class="wrap prose">
    <div class="sec-h"><div><h2 style="margin:0">아티산 아틀라스 소개</h2></div></div>
    <p>아티산 키캡(artisan keycap)은 작가가 직접 원형을 조각하고 실리콘 몰드를 떠서 레진을 부어 한 점씩 만드는 키캡입니다. 같은 조형(sculpt)도 색과 안료, 내부 장식을 바꿔 수많은 ‘컬러웨이’로 출시되고, 대부분 소량 판매·추첨(raffle)·커미션으로 거래됩니다.</p>
    <p>이 사이트는 작가 ${num(T.makers)}명, 조각 ${num(T.sculpts)}개, 컬러웨이 ${num(T.colorways)}점을 작가별로 묶어 보여 줍니다.</p>
    <h2>용어</h2>
    <ul>
      <li><b>조각(sculpt)</b> — 작가가 만든 하나의 형태(캐릭터, 오브젝트 등).</li>
      <li><b>컬러웨이(colorway)</b> — 같은 조각을 다른 색·재료 조합으로 캐스팅한 버전.</li>
      <li><b>수량</b> — 해당 컬러웨이가 만들어진 총 개수(작가가 기록한 경우).</li>
      <li><b>커미션</b> — 특정 구매자의 의뢰로 만든 작품. <b>기브어웨이</b>는 이벤트 증정용.</li>
      <li><b>스템</b> — 키캡이 꽂히는 스위치 규격(MX, Topre, Alps 등).</li>
    </ul>
    <h2>데이터 출처와 권리</h2>
    <p>작가 정보, 인스타그램 링크, 작품 이미지와 메타데이터는 커뮤니티 아카이브 <a href="https://www.keycap-archivist.com" rel="noopener">Keycap Archivist</a>의 공개 데이터베이스(<a href="https://github.com/keycap-archivist/database" rel="noopener">keycap-archivist/database</a>)에서 가져왔습니다. 이 데이터베이스는 작가와 수집가들이 직접 관리하는 <a href="https://keycap.info" rel="noopener">keycap.info</a> 카탈로그를 매일 동기화한 것입니다.</p>
    <p>작품 이미지와 디자인의 저작권은 각 작가(및 표기된 사진가)에게 있으며, 이 사이트는 이미지를 Keycap Archivist CDN에서 직접 불러와 보여 줄 뿐 복제·재배포하지 않습니다. 구매와 최신 판매 소식은 각 작가의 인스타그램과 웹사이트를 확인하세요.</p>
    <h2>데이터 새로 고치기</h2>
    <p>저장소에서 다음 명령을 실행하면 최신 카탈로그를 받아 <code>data/</code>를 다시 만듭니다.</p>
    <pre><code>python3 scripts/build_data.py</code></pre>
  </div></section>`;
}

function viewNotFound() {
  main.innerHTML = `<div class="empty" style="padding:120px 16px"><b>페이지를 찾을 수 없어요</b><a href="#/">작가 목록으로 돌아가기</a></div>`;
}
function viewError() {
  main.innerHTML = `<div class="empty" style="padding:120px 16px"><b>데이터를 불러오지 못했어요</b>네트워크 상태를 확인한 뒤 <a href="javascript:location.reload()">새로 고침</a>해 주세요.</div>`;
}

/* ---------- 라이트박스 ---------- */
const lb = { items: [], k: 0, last: null };
function openLB(items, k) {
  lb.items = items; lb.k = k; lb.last = document.activeElement;
  $('#lb').hidden = false; document.body.style.overflow = 'hidden';
  showLB(); $('.lb-x').focus();
}
function closeLB() {
  $('#lb').hidden = true; document.body.style.overflow = '';
  $('#lbImg').removeAttribute('src');
  lb.last?.focus?.();
}
function showLB() {
  const it = lb.items[lb.k], m = BY.get(it.m) || {};
  const im = $('#lbImg');
  im.classList.add('wait'); $('.lb-spin').hidden = false;
  im.onload = () => { im.classList.remove('wait'); $('.lb-spin').hidden = true; };
  im.onerror = () => { if (im.dataset.fb !== it.i) { im.dataset.fb = it.i; im.src = thumb(it.i); } else { $('.lb-spin').hidden = true; im.classList.remove('wait'); } };
  im.src = full(it.i); im.alt = `${it.n} — ${it.sc} (${m.name || ''})`;
  $('#lbMaker').innerHTML = `<a href="#/maker/${esc(it.m)}/${esc(it.sid || '')}" data-close>${esc(m.name || '')}</a>`;
  $('#lbTitle').textContent = it.n || '이름 미상';
  $('#lbSculpt').textContent = `조각: ${it.sc}`;
  const rows = [];
  if (it.d || it.t) rows.push(['출시', fmtDate(it.d, it.t)]);
  if (it.c) rows.push(['수량', `${it.c}개`]);
  if (it.s?.length) rows.push(['스템', it.s.map(x => STEMS[x] || x).join(', ')]);
  if (it.pc) rows.push(['사진', it.pc]);
  if (it.no) rows.push(['메모', it.no]);
  if (m.cc) rows.push(['국가', COUNTRIES[m.cc] || m.cc.toUpperCase()]);
  $('#lbMeta').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('');
  $('#lbTags').innerHTML = [it.cm && '<span class="tag p">커미션</span>', it.g && '<span class="tag p">기브어웨이</span>', it.c && +it.c === 1 && '<span class="tag">1 of 1</span>'].filter(Boolean).join('');
  const fav = $('#lbFav'); fav.setAttribute('aria-pressed', FS.has(it.i)); fav.querySelector('span').textContent = FS.has(it.i) ? '즐겨찾기됨' : '즐겨찾기';
  $('#lbOrig').href = full(it.i);
  const ig = $('#lbIg'); ig.hidden = !m.ig; if (m.ig) { ig.href = m.ig; ig.textContent = '@' + (m.igh || 'instagram'); }
  $('#lbPrev').disabled = lb.k === 0; $('#lbNext').disabled = lb.k >= lb.items.length - 1;
  $('#lbPos').textContent = `${num(lb.k + 1)} / ${num(lb.items.length)} · ← → 키 또는 스와이프로 넘기기`;
  [lb.items[lb.k + 1], lb.items[lb.k - 1]].forEach(n => { if (n) new Image().src = full(n.i); });
}
const stepLB = d => { const k = lb.k + d; if (k >= 0 && k < lb.items.length) { lb.k = k; showLB(); } };
$('#lb').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeLB(); });
$('#lbPrev').addEventListener('click', () => stepLB(-1));
$('#lbNext').addEventListener('click', () => stepLB(1));
$('#lbFav').addEventListener('click', () => { toggleFav(lb.items[lb.k]); showLB(); });
document.addEventListener('keydown', e => {
  if ($('#lb').hidden) return;
  if (e.key === 'Escape') closeLB();
  else if (e.key === 'ArrowLeft') stepLB(-1);
  else if (e.key === 'ArrowRight') stepLB(1);
  else if (e.key === 'Tab') { // 포커스 가두기
    const f = [...$('#lb').querySelectorAll('button:not([disabled]),a[href]:not([hidden])')];
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
});
let tx = null; // 모바일 스와이프
$('.lb-fig').addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
$('.lb-fig').addEventListener('touchend', e => { if (tx == null) return; const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 50) stepLB(d < 0 ? 1 : -1); tx = null; });

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------- 라우터 ---------- */
let prevRoute = '';
function route() {
  const [, page = '', a, b] = location.hash.split('/');
  if (!$('#lb').hidden) closeLB();
  if (prevRoute === '' && page !== '') home.scroll = window.scrollY;
  document.querySelectorAll('[data-nav]').forEach(n => n.classList.toggle('on',
    n.dataset.nav === (page === '' || page === 'maker' ? 'home' : page)));
  if (pager) { pager.disconnect(); pager = null; }
  document.title = '아티산 아틀라스 — 아티산 키캡 작가 도감';
  if (page === 'maker') viewMaker(decodeURIComponent(a || ''), b ? decodeURIComponent(b) : '');
  else {
    if (page === '') viewHome();
    else if (page === 'discover') viewDiscover();
    else if (page === 'favorites') viewFavs();
    else if (page === 'about') viewAbout();
    else viewNotFound();
    if (page !== '') window.scrollTo(0, 0);
  }
  prevRoute = page;
}
window.addEventListener('hashchange', route);

updateFavBadge();
loadIndex().then(route).catch(viewError);
}
