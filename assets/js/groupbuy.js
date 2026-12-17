// 공제(공동제작 · Group Buy): 목록, 상세·신청, 등록·수정
import { $, esc, num, won, img, full, isId, SLUG, IC, PHONE, fmtTime, fmtShort, untilText, toLocalInput, fromLocalInput, shrinkImage } from './util.js';

export const PHASE = { upcoming: '판매 예정', deciding: '집계 중', open: '오픈 · 할인 판매 중', closed: '판매 종료', failed: '공제 취소 (목표 미달)', cancelled: '공제 취소' };
export const ENTRY = { pending: '입금 대기', paid: '입금 확인', refund_needed: '환불 예정', refunded: '환불 완료', cancelled: '취소', shipped: '발송', done: '완료' };
const pct = g => g.regular_price > 0 ? Math.round((1 - g.gb_price / g.regular_price) * 100) : 0;
const live = g => ['upcoming', 'open', 'deciding'].includes(g.phase);

function gbImage(api, g, large) {
  if (g.cw_id) return large ? `<img src="${full(g.cw_id)}" alt="${esc(g.title)}" decoding="async">` : img(g.cw_id, g.title);
  const ph = g.photos?.[0] && api.photos.url(g.photos[0]);
  if (ph) return `<img src="${esc(ph)}" alt="${esc(g.title)}" ${large ? '' : 'loading="lazy"'}>`;
  return `<div class="blind-ph" aria-label="블라인드 공제"><b>?</b><span>${g.blind && g.phase === 'upcoming' ? `${esc(fmtShort(g.opens_at))} 공개` : '이미지 준비 중'}</span></div>`;
}
function progress(g) {
  return `<div class="gb-prog">
    <progress class="bar" max="${Math.max(1, g.min_people)}" value="${Math.min(g.people, g.min_people)}" aria-label="입금 확인 ${g.people}명, 목표 ${g.min_people}명"></progress>
    <p><b>${num(g.people)}</b>/${num(g.min_people)}명 <span class="mute">${g.people >= g.min_people ? '목표 달성!' : `${num(g.min_people - g.people)}명 더 모이면 성사`}</span><span class="mute right">남은 수량 ${num(Math.max(0, g.max_qty - g.taken))}</span></p></div>`;
}
function when(g) {
  if (g.phase === 'upcoming') return `오픈까지 ${untilText(g.opens_at)} · ${fmtShort(g.opens_at)}`;
  if (g.phase === 'open') return `판매 종료까지 ${untilText(g.closes_at)}`;
  if (g.phase === 'deciding') return '결과를 집계하고 있어요';
  return fmtShort(g.closes_at) + ' 종료';
}
export function gbCard(api, makerName, g) {
  return `<a class="gb" href="#/gb/${esc(g.id)}">
    <div class="ph">${gbImage(api, g)}<span class="gb-ph ph-${esc(g.phase)}">${PHASE[g.phase] || ''}</span>${g.blind && g.phase === 'upcoming' ? '<span class="gb-bl">블라인드</span>' : ''}</div>
    <div class="gb-b"><span class="pc-m">${esc(makerName(g.maker_slug))}</span><b>${esc(g.title)}</b>
      <span class="gb-price"><s>${won(g.regular_price)}</s> <em>${pct(g)}%</em> <strong>${won(g.gb_price)}</strong></span>
      ${progress(g)}<span class="small mute">${esc(when(g))}</span></div></a>`;
}

export async function viewGB(ctx, a = '', b = '') {
  const { api, auth, makerName, toast, errMsg } = ctx;
  const main = $('#main');
  if (a === 'new' || a === 'edit') return editGB(ctx, a === 'edit' ? +b : 0);
  if (/^\d+$/.test(a)) return detail(+a);
  main.innerHTML = `<section class="gb-hero"><div class="wrap">
    <p class="eyebrow">공제 · 공동제작 · Group Buy</p>
    <h1>모이면 싸지는 아티산</h1>
    <p>작가가 수량과 기간을 정해 <b>사전 신청</b>을 받아요. 오픈 시각에 입금한 인원이 목표만큼 모이면 <b>할인가로 제작이 확정</b>되고, 모이지 않으면 공제가 취소되고 <b>전액 환불</b>돼요.</p>
    <details class="term"><summary>공제와 드롭은 어떻게 달라요?</summary>
      <p><b>공제(공동제작, Group Buy)</b>는 미리 주문과 돈을 모아 최소 수량이 채워지면 제작하는 방식입니다. 목표에 못 미치면 취소·환불돼요. Madekeycaps 의 이 메뉴가 공제입니다.</p>
      <p><b>드롭(Drop)</b>은 이미 만든 작품을 정해진 시각에 한정 수량으로 선착순(FCFS)이나 추첨(래플)으로 파는 방식이에요. 최소 인원 조건이 없습니다.</p></details>
    ${auth.makerSlug || auth.isAdmin ? `<a class="btn" href="#/gb/new">${IC.plus}<span>공제 등록</span></a>` : ''}
  </div></section>
  <section class="sec"><div class="wrap">
    <div class="tabs" id="gbt"><button class="chip on" type="button" data-f="live">진행 중 · 예정</button><button class="chip" type="button" data-f="past">지난 공제</button>${auth.user ? '<button class="chip" type="button" data-f="mine">내 신청</button>' : ''}</div>
    <div id="gbl"><div class="spinner"></div></div></div></section>`;
  let list = [], mineE = [];
  try { [list, mineE] = await Promise.all([api.gb.list(), auth.user ? api.gb.myEntries() : []]); } catch (e) { $('#gbl').innerHTML = `<p class="err">${esc(errMsg(e))}</p>`; return; }
  const draw = f => {
    const ids = new Set(mineE.map(e => e.gb_id));
    const l = list.filter(g => f === 'live' ? live(g) : f === 'past' ? !live(g) : ids.has(g.id));
    $('#gbl').innerHTML = l.length ? `<div class="gb-grid">${l.map(g => gbCard(api, makerName, g)).join('')}</div>`
      : `<div class="empty"><b>${f === 'live' ? '진행 중인 공제가 없어요' : f === 'past' ? '지난 공제가 없어요' : '신청한 공제가 없어요'}</b>${f === 'live' ? '좋아하는 작가를 응원해 두면 공제가 열릴 때 알림을 받아요.' : ''}</div>`;
  };
  $('#gbt').addEventListener('click', e => { const c = e.target.closest('[data-f]'); if (!c) return; $('#gbt').querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === c)); draw(c.dataset.f); });
  draw('live');

  async function detail(id) {
    main.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
    let g, entries = [], bank = '';
    try {
      g = await api.gb.get(id);
      if (auth.user) [entries, bank] = await Promise.all([api.gb.myEntries(), api.settings.get('bank_account').catch(() => '')]);
    } catch (e) { main.innerHTML = `<div class="empty pad"><b>${esc(errMsg(e))}</b></div>`; return; }
    if (!g) { main.innerHTML = `<div class="empty pad"><b>공제를 찾을 수 없어요</b><a href="#/gb">공제 목록</a></div>`; return; }
    document.title = `${g.title} — 공제 — Madekeycaps`;
    const my = entries.filter(e => e.gb_id === id);
    const canApply = ['upcoming', 'open'].includes(g.phase);
    const left = Math.max(0, g.max_qty - g.taken), myLeft = Math.max(0, g.per_user_max - g.my_qty), maxQ = Math.min(left, myLeft);
    const prof = auth.user?.profile || {};
    const canManage = auth.isAdmin || g.mine;
    main.innerHTML = `<section class="sec"><div class="wrap">
      <a class="crumb dark" href="#/gb">${IC.back}공제 목록</a>
      <div class="item">
        <figure class="item-fig gb-fig">${gbImage(api, g, true)}</figure>
        <div class="item-info">
          <span class="gb-ph ph-${esc(g.phase)}">${PHASE[g.phase] || ''}</span>${g.blind ? ' <span class="tag">블라인드 공제</span>' : ''}
          <h1>${esc(g.title)}</h1>
          <p class="mute"><a href="#/maker/${esc(g.maker_slug)}">${esc(makerName(g.maker_slug))}</a>${g.cw_id ? ` · <a href="#/item/${esc(g.maker_slug)}/${esc(g.cw_id)}">도감에서 보기</a>` : ''}</p>
          <div class="buy">
            <p class="buy-l">공제가 <span class="mute">(정가 <s>${won(g.regular_price)}</s>)</span></p>
            <p class="buy-p">${won(g.gb_price)} <em class="off">${pct(g)}% 할인</em></p>
            ${progress(g)}
            <p class="small"><b>${esc(when(g))}</b></p>
          </div>
          <ol class="gb-steps">
            <li class="${g.phase === 'upcoming' ? 'on' : 'done'}"><b>사전 신청 · 선입금</b><span>~ ${esc(fmtShort(g.opens_at))}</span></li>
            <li class="${g.phase === 'deciding' ? 'on' : g.phase === 'upcoming' ? '' : 'done'}"><b>오픈 시각에 판정</b><span>입금 확인 ${num(g.min_people)}명 이상이면 성사</span></li>
            <li class="${g.phase === 'open' ? 'on' : ['closed'].includes(g.phase) ? 'done' : ''}"><b>할인가 오픈 판매</b><span>${esc(fmtShort(g.opens_at))} ~ ${esc(fmtShort(g.closes_at))} · 남은 수량까지</span></li>
            <li class="${['closed'].includes(g.phase) ? 'on' : ''}"><b>제작 · 발송</b><span>${esc(g.ship_eta || '작가 일정에 따라 안내')}</span></li>
          </ol>
          ${['failed', 'cancelled'].includes(g.phase) ? '<p class="note">이 공제는 취소됐어요. 입금하신 분께는 등록한 환불 계좌로 전액 돌려드립니다.</p>' : ''}
          <dl class="dl"><dt>목표 인원</dt><dd>${num(g.min_people)}명 (입금 확인 기준)</dd><dt>총 수량</dt><dd>${num(g.max_qty)}개</dd><dt>1인 최대</dt><dd>${num(g.per_user_max)}개</dd>${g.ship_eta ? `<dt>발송 예정</dt><dd>${esc(g.ship_eta)}</dd>` : ''}</dl>
          ${g.description ? `<p class="pre">${esc(g.description)}</p>` : ''}
          ${canManage ? `<div class="row">${g.phase === 'upcoming' ? `<a class="btn ghost sm" href="#/gb/edit/${esc(g.id)}">수정</a><button class="btn ghost sm" type="button" id="gbCancel">공제 취소</button>` : ''}${auth.isAdmin ? '<a class="btn ghost sm" href="#/admin" id="toAdm">신청자 관리</a>' : ''}</div>` : ''}
        </div>
      </div>
      <div class="gb-apply" id="ap"></div>
    </div></section>`;
    $('#toAdm')?.addEventListener('click', () => sessionStorage.setItem('mk.adminTab', 'gb'));
    $('#gbCancel')?.addEventListener('click', async e => {
      const b2 = e.currentTarget; if (!b2.dataset.armed) { b2.dataset.armed = 1; b2.textContent = '한 번 더 누르면 취소'; return; }
      try { await api.gb.setStatus(id, 'cancelled'); api.push.poke(); toast('공제를 취소했어요. 신청자에게 알림이 갑니다'); detail(id); } catch (er) { toast(errMsg(er), 'bad'); }
    });
    const ap = $('#ap');
    const myHtml = my.length ? `<h3>내 신청</h3><ul class="plain">${my.map(e => `<li><b>${num(e.qty)}개 · ${won(e.amount)}</b> <span class="st st-${esc(e.status)}">${ENTRY[e.status] || ''}</span> <span class="mute small">${esc(fmtTime(e.created_at))}</span>${e.status === 'pending' ? ` <button class="btn ghost sm" type="button" data-ce="${esc(e.id)}">신청 취소</button>` : ''}</li>`).join('')}</ul>
      ${my.some(e => e.status === 'pending') ? `<p class="note">입금 계좌: <b>${esc(bank || '연락처로 안내')}</b> · 입금자명을 신청자 이름과 같게 해 주세요. 입금이 확인돼야 인원에 들어가요.</p>` : ''}` : '';
    if (!canApply) { ap.innerHTML = myHtml; bindCancel(); return; }
    if (!auth.user) { ap.innerHTML = `<div class="buy"><p>로그인하면 신청할 수 있어요.</p><button class="btn" type="button" id="gbl2">로그인하고 신청하기</button></div>`; $('#gbl2').addEventListener('click', () => ctx.openLogin(location.hash)); return; }
    ap.innerHTML = myHtml + (maxQ < 1 ? `<p class="note">${left < 1 ? '수량이 모두 찼어요.' : '1인 신청 한도를 모두 채웠어요.'}</p>` : `<form id="gf" class="co" novalidate>
      <h3>${g.phase === 'upcoming' ? '사전 신청 (선입금)' : '할인가로 구매'}</h3>
      <div class="two"><label class="fld"><span>수량</span><select name="qty">${Array.from({ length: maxQ }, (_, k) => `<option>${k + 1}</option>`).join('')}</select></label>
      <p class="total" id="gt">${won(g.gb_price)}</p></div>
      <div class="two"><label class="fld"><span>이름</span><input name="name" required maxlength="40" autocomplete="name" value="${esc(prof.name || '')}"></label>
      <label class="fld"><span>휴대폰</span><input name="phone" required inputmode="numeric" maxlength="13" autocomplete="tel" value="${esc(prof.phone || '')}"></label></div>
      <label class="fld"><span>주소</span><input name="address" required minlength="5" maxlength="200" autocomplete="street-address"></label>
      <label class="fld"><span>요청 사항 (선택)</span><input name="memo" maxlength="300"></label>
      ${g.phase === 'upcoming' ? `<label class="fld"><span>환불 계좌 (목표 미달로 취소될 때)</span><input name="refund" required maxlength="80" placeholder="은행 계좌번호 예금주 (예: 국민 123-45-6789 홍길동)"></label>` : ''}
      <label class="chk"><input type="checkbox" name="a1"> [필수] ${g.phase === 'upcoming' ? '오픈 시각까지 입금 확인된 인원이 목표에 못 미치면 공제가 취소되고 환불된다는 데 동의합니다.' : '주문 제작 상품으로 제작이 시작된 뒤에는 단순 변심 취소가 어려울 수 있음을 확인했습니다.'}</label>
      <label class="chk"><input type="checkbox" name="a2"> [필수] 신청·배송·환불을 위해 이름, 연락처, 주소${g.phase === 'upcoming' ? ', 환불 계좌' : ''}를 수집·이용하는 데 동의합니다. (거래 완료 후 5년 보관, 전자상거래법)</label>
      <p class="err" id="ge" role="alert"></p>
      <button class="btn wide" type="submit">${g.phase === 'upcoming' ? '사전 신청하기' : '구매 신청하기'}</button></form>`);
    bindCancel();
    const f = $('#gf'); if (!f) return;
    f.qty.addEventListener('change', () => { $('#gt').textContent = won(g.gb_price * +f.qty.value); });
    f.addEventListener('submit', async e => {
      e.preventDefault(); const err = $('#ge');
      const v = { qty: +f.qty.value, name: f.name.value.trim(), phone: f.phone.value.replace(/\D/g, ''), address: f.address.value.trim(), memo: f.memo.value.trim(), refund: f.refund?.value.trim() || '' };
      if (!v.name) return err.textContent = '이름을 적어 주세요.';
      if (!PHONE.test(v.phone)) return err.textContent = '휴대폰 번호를 확인해 주세요.';
      if (v.address.length < 5) return err.textContent = '주소를 정확히 적어 주세요.';
      if (f.refund && v.refund.length < 8) return err.textContent = '환불 계좌를 적어 주세요.';
      if (!f.a1.checked || !f.a2.checked) return err.textContent = '필수 항목에 동의해 주세요.';
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try { await api.gb.apply(id, v); await ctx.loadUserData(); toast('신청했어요. 안내된 계좌로 입금해 주세요'); detail(id); }
      catch (er) { err.textContent = errMsg(er); btn.disabled = false; }
    });
    function bindCancel() {
      ap.querySelectorAll('[data-ce]').forEach(x => x.addEventListener('click', async () => {
        try { await api.gb.cancelEntry(+x.dataset.ce); toast('신청을 취소했어요'); detail(id); } catch (er) { toast(errMsg(er), 'bad'); }
      }));
    }
  }
}

/* ---------- 공제 등록·수정 (작가 계정·관리자) ---------- */
async function editGB(ctx, id) {
  const { api, auth, INDEX, makerName, toast, errMsg } = ctx;
  const main = $('#main');
  if (!auth.user) { main.innerHTML = '<div class="empty pad"><b>로그인이 필요합니다</b></div>'; return ctx.openLogin(location.hash); }
  if (!auth.makerSlug && !auth.isAdmin) {
    main.innerHTML = `<div class="empty pad"><b>공제는 작가 계정만 등록할 수 있어요</b><a href="#/sell/maker">작가 계정 신청하기</a></div>`; return;
  }
  let g = null;
  if (id) { try { g = await api.gb.raw(id); } catch {} if (!g) { main.innerHTML = '<div class="empty pad"><b>수정할 수 없는 공제예요</b></div>'; return; } }
  const t0 = new Date(Date.now() + 3 * 864e5); t0.setHours(20, 0, 0, 0);
  const d = g || { maker_slug: auth.makerSlug, regular_price: '', gb_price: '', min_people: 10, max_qty: 30, per_user_max: 2, opens_at: t0.toISOString(), closes_at: new Date(+t0 + 7 * 864e5).toISOString(), blind: false, photos: [] };
  const photos = (d.photos || []).map(p => ({ path: p, url: api.photos.url(p) }));
  main.innerHTML = `<section class="sec"><div class="wrap narrow">
    <a class="crumb dark" href="#/gb${id ? '/' + id : ''}">${IC.back}${id ? '공제로 돌아가기' : '공제 목록'}</a>
    <div class="sec-h"><div><h2>${id ? '공제 수정' : '공제 등록'}</h2><p>오픈 일시 전날까지 ‘판매 예정’으로 보이고 사전 신청(선입금)을 받아요. 오픈 시각에 입금 확인된 인원이 목표 이상이면 할인가로 성사, 아니면 자동 취소·환불 처리됩니다.</p></div></div>
    <form id="ef" class="co" novalidate>
      ${auth.isAdmin ? `<label class="fld"><span>작가</span><select name="maker">${INDEX.makers.map(m => `<option value="${esc(m.slug)}" ${m.slug === d.maker_slug ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>` : `<p><b>${esc(makerName(auth.makerSlug))}</b> 작가 공제</p>`}
      <label class="fld"><span>작품 이름</span><input name="title" required maxlength="120" value="${esc(d.title || '')}"></label>
      <label class="fld"><span>도감 작품 링크 (선택)</span><input name="ref" maxlength="300" placeholder="작품 상세 주소(#/item/작가/ID)를 붙여 넣으면 이미지가 연결돼요" value="${d.cw_id ? esc(`#/item/${d.maker_slug}/${d.cw_id}`) : ''}"></label>
      <div class="photos" id="ph"></div>
      <label class="btn ghost sm file">${IC.camera}<span>사진 추가 (최대 4장)</span><input type="file" accept="image/*" multiple id="phIn" class="sr"></label>
      <label class="fld"><span>설명</span><textarea name="desc" maxlength="3000" rows="5" placeholder="소재, 크기, 스템, 컬러, 제작 방식 등">${esc(d.description || '')}</textarea></label>
      <div class="two"><label class="fld"><span>정가 (원)</span><input name="rp" type="number" min="0" step="1000" required value="${esc(d.regular_price)}"></label>
      <label class="fld"><span>공제가 (할인가, 원)</span><input name="gp" type="number" min="0" step="1000" required value="${esc(d.gb_price)}"></label></div>
      <div class="three"><label class="fld"><span>목표 인원</span><input name="minp" type="number" min="1" max="9999" required value="${esc(d.min_people)}"></label>
      <label class="fld"><span>총 수량</span><input name="maxq" type="number" min="1" max="9999" required value="${esc(d.max_qty)}"></label>
      <label class="fld"><span>1인 최대</span><input name="per" type="number" min="1" max="5" required value="${esc(d.per_user_max)}"></label></div>
      <div class="two"><label class="fld"><span>오픈 일시 (판정 시각)</span><input name="open" type="datetime-local" required value="${esc(toLocalInput(d.opens_at))}"></label>
      <label class="fld"><span>판매 종료 일시</span><input name="close" type="datetime-local" required value="${esc(toLocalInput(d.closes_at))}"></label></div>
      <label class="fld"><span>발송 예정 (선택)</span><input name="eta" maxlength="60" value="${esc(d.ship_eta || '')}" placeholder="예: 오픈 후 6주 이내"></label>
      <label class="chk"><input type="checkbox" name="blind" ${d.blind ? 'checked' : ''}> 블라인드 공제: 오픈 전까지 작품 이름·사진을 가리고 작가와 가격만 공개</label>
      <p class="err" id="ee" role="alert"></p>
      <button class="btn wide" type="submit">${id ? '저장' : '공제 등록'}</button></form></div></section>`;
  const f = $('#ef');
  const drawPh = () => { $('#ph').innerHTML = photos.map((p, k) => `<span class="ph-it"><img src="${esc(p.url)}" alt="사진 ${k + 1}"><button type="button" class="x" data-rp="${k}" aria-label="사진 빼기">✕</button></span>`).join(''); };
  drawPh();
  $('#ph').addEventListener('click', e => { const x = e.target.closest('[data-rp]'); if (x) { photos.splice(+x.dataset.rp, 1); drawPh(); } });
  $('#phIn').addEventListener('change', async e => {
    for (const file of [...e.target.files].slice(0, 4 - photos.length)) {
      try { const blob = await shrinkImage(file); photos.push({ blob, url: URL.createObjectURL(blob) }); } catch (er) { toast(er.message || '사진을 올리지 못했어요', 'bad'); }
    }
    e.target.value = ''; drawPh();
  });
  f.ref.addEventListener('change', async () => {
    const m = f.ref.value.match(/item\/([a-z0-9-]{1,60})\/([0-9a-f]{6,12})/);
    if (!m) return;
    try { const it = await ctx.findItem(m[1], m[2]); if (it && !f.title.value) f.title.value = it.n; if (it && f.maker && f.maker.value !== m[1]) f.maker.value = m[1]; } catch {}
  });
  f.addEventListener('submit', async e => {
    e.preventDefault(); const err = $('#ee');
    const slug = f.maker ? f.maker.value : auth.makerSlug;
    const m = f.ref.value.match(/item\/([a-z0-9-]{1,60})\/([0-9a-f]{6,12})/);
    const v = { id: id || undefined, maker_slug: slug, title: f.title.value.trim(), cw_id: m && m[1] === slug ? m[2] : null, description: f.desc.value.trim() || null,
      regular_price: Math.round(+f.rp.value), gb_price: Math.round(+f.gp.value), min_people: Math.round(+f.minp.value), max_qty: Math.round(+f.maxq.value), per_user_max: Math.round(+f.per.value),
      opens_at: fromLocalInput(f.open.value), closes_at: fromLocalInput(f.close.value), ship_eta: f.eta.value.trim() || null, blind: f.blind.checked };
    if (!SLUG.test(slug) || !v.title) return err.textContent = '작품 이름을 적어 주세요.';
    if (m && m[1] !== slug) return err.textContent = '다른 작가의 작품 링크예요.';
    if (!(v.regular_price > 0) || !(v.gb_price > 0) || v.gb_price > v.regular_price) return err.textContent = '공제가는 정가보다 같거나 낮아야 해요.';
    if (!(v.min_people >= 1) || !(v.max_qty >= v.min_people)) return err.textContent = '총 수량은 목표 인원 이상이어야 해요.';
    if (!(v.per_user_max >= 1 && v.per_user_max <= 5)) return err.textContent = '1인 최대는 1~5개예요.';
    if (!v.opens_at || !v.closes_at || Date.parse(v.closes_at) <= Date.parse(v.opens_at)) return err.textContent = '판매 종료는 오픈 이후여야 해요.';
    if (!auth.isAdmin && Date.parse(v.opens_at) < Date.now() + 12 * 36e5) return err.textContent = '오픈 일시는 지금부터 12시간 이후로 정해 주세요.';
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const paths = [];
      for (const p of photos) paths.push(p.path || await api.photos.upload(p.blob));
      v.photos = paths;
      const saved = await api.gb.save(v);
      api.push.poke();
      toast(id ? '저장했어요' : '공제를 등록했어요. 응원하는 팬들에게 알림이 갑니다');
      location.hash = `#/gb/${saved?.id || id}`;
    } catch (er) { err.textContent = errMsg(er); btn.disabled = false; }
  });
}
