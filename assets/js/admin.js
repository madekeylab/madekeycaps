// 관리자 화면 — 실제 권한 검사는 서버(RLS/Edge Function)가 하고, 이 화면은 관리자에게만 보입니다.
import { $, $$, esc, num, won, fmtTime, img, isId, SLUG, safeUrl, condBadge, sellerLabel, GRADES, bytesToB64u } from './util.js';
import { collabMeta } from './market.js';
import { ENTRY, PHASE } from './groupbuy.js';

const ST = { pending: '입금 대기', paid: '입금 확인', shipped: '배송 중', done: '완료', cancelled: '취소' };
const CR = { new: '접수', contacted: '연락함', accepted: '수락', declined: '거절', closed: '종료' };
const KIND = { custom: '커스텀', collab: '콜라보', buy: '구매 문의' };
const SHIP = { waiting: '발송 대기', shipped: '발송함', received: '수령 확인', settled: '정산 완료' };

export async function viewAdmin(ctx) {
  const { auth, api, INDEX, makerName, toast, errMsg } = ctx;
  const main = $('#main');
  if (!auth.isAdmin) { main.innerHTML = `<div class="empty pad"><b>관리자만 볼 수 있는 페이지입니다</b></div>`; return; }
  const tabs = [['products', '상품'], ['orders', '주문·정산'], ['gbs', '공제'], ['custom', '문의·콜라보'], ['claims', '작가 신청'], ['notify', '고객·런칭 알림'], ['prices', '참고 가격대'], ['settings', '설정']];
  let tab = sessionStorage.getItem('mk.adminTab') || 'products';
  main.innerHTML = `<section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>관리자</h2><p>${api.mode === 'demo' ? '데모 모드: 이 브라우저에만 저장되고 실제 발송·결제는 일어나지 않습니다.' : '실서버에 바로 반영됩니다.'}</p></div></div>
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button class="chip" type="button" role="tab" data-t="${k}">${l}</button>`).join('')}</div>
    <div id="adm"></div></div></section>`;
  $('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; sessionStorage.setItem('mk.adminTab', tab); draw(); } });
  const makerOpts = sel => INDEX.makers.map(m => `<option value="${esc(m.slug)}" ${m.slug === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('');

  async function draw() {
    $$('.tabs .chip').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.setAttribute('aria-selected', b.dataset.t === tab); });
    const old = $('#adm'), box = old.cloneNode(false); old.replaceWith(box); // 이전 탭의 이벤트 정리
    box.innerHTML = '<div class="spinner"></div>';
    try { await ({ products, orders, gbs, custom, claims, notify, prices, settings })[tab](box); }
    catch (e) { box.innerHTML = `<p class="err">${esc(errMsg(e))}</p>`; }
  }

  /* ---- 상품 ---- */
  async function products(box) {
    const list = await api.products.all();
    box.innerHTML = `<form id="pfm" class="co adm-form" novalidate>
      <h3>상품 등록 · 수정</h3>
      <input type="hidden" name="id">
      <label class="fld"><span>작품 링크 또는 ID (선택)</span><input name="ref" placeholder="작품 상세 주소(#/item/작가/ID)를 붙여 넣으면 자동 입력" maxlength="300"></label>
      <div class="two"><label class="fld"><span>작가</span><select name="maker_slug" required>${makerOpts('')}</select></label>
      <label class="fld"><span>작품 ID</span><input name="cw_id" maxlength="12" pattern="[0-9a-f]{6,12}"></label></div>
      <label class="fld"><span>상품명</span><input name="title" required maxlength="120"></label>
      <label class="fld"><span>조각 이름 (선택)</span><input name="sculpt" maxlength="120"></label>
      <div class="two"><label class="fld"><span>상태</span><select name="condition"><option value="new">새제품</option><option value="used">중고</option></select></label>
      <label class="fld"><span>중고 등급</span><select name="grade">${Object.entries(GRADES).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label></div>
      <div class="two"><label class="fld"><span>판매가 (원)</span><input name="price" type="number" min="0" max="100000000" step="100" required></label>
      <label class="fld"><span>재고</span><input name="stock" type="number" min="0" max="9999" required value="1"></label></div>
      <label class="fld"><span>안내 문구 (선택)</span><textarea name="note" maxlength="1000" rows="2"></textarea></label>
      <label class="chk"><input type="checkbox" name="active" checked> 판매 중으로 표시</label>
      <p class="err" id="pe" role="alert"></p>
      <div class="row"><button class="btn" type="submit">저장</button><button class="btn ghost" type="reset">새로 입력</button></div></form>
      <div class="tbl scroll"><table><thead><tr><th>상품</th><th>작가</th><th>판매자</th><th class="r">가격</th><th class="r">재고</th><th>상태</th><th></th></tr></thead><tbody>
      ${list.map(p => `<tr><td><span class="tcell">${p.cw_id ? img(p.cw_id, '') : ''}${condBadge(p)} ${esc(p.title)}</span></td><td>${esc(makerName(p.maker_slug))}</td><td>${esc(sellerLabel(p))}</td><td class="r">${won(p.price)}</td><td class="r">${num(p.stock)}</td><td>${p.active ? '판매 중' : '숨김'}</td>
        <td class="nowrap">${p.seller_id ? `<button class="btn ghost sm" type="button" data-vis="${esc(p.id)}">${p.active ? '숨기기' : '다시 보이기'}</button>` : `<button class="btn ghost sm" type="button" data-edit="${esc(p.id)}">수정</button>`} <button class="btn ghost sm" type="button" data-del="${esc(p.id)}">삭제</button></td></tr>`).join('') || '<tr><td colspan="7" class="mute">등록된 상품이 없습니다.</td></tr>'}
      </tbody></table></div>`;
    const f = $('#pfm');
    f.ref.addEventListener('change', async () => {
      const m = f.ref.value.match(/item\/([a-z0-9-]{1,60})\/([0-9a-f]{6,12})/) || [null, f.maker_slug.value, (f.ref.value.match(/^[0-9a-f]{6,12}$/) || [])[0]];
      if (!m[2]) return;
      try {
        const d = await ctx.loadMaker(m[1]);
        for (const s of d.sculpts) { const c = s.cw.find(x => x.i === m[2]); if (c) { f.maker_slug.value = m[1]; f.cw_id.value = c.i; f.title.value = c.n; f.sculpt.value = s.n; return; } }
        $('#pe').textContent = '작품을 찾지 못했습니다.';
      } catch { $('#pe').textContent = '작품을 찾지 못했습니다.'; }
    });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const p = { id: f.id.value ? +f.id.value : undefined, maker_slug: f.maker_slug.value, cw_id: f.cw_id.value.trim() || null, title: f.title.value.trim(), sculpt: f.sculpt.value.trim(), price: Math.round(+f.price.value), stock: Math.round(+f.stock.value), active: f.active.checked, note: f.note.value.trim(), condition: f.condition.value, grade: f.grade.value };
      if (!SLUG.test(p.maker_slug) || !p.title || !(p.price >= 0) || !(p.stock >= 0) || (p.cw_id && !isId(p.cw_id))) { $('#pe').textContent = '필수 항목과 형식을 확인해 주세요.'; return; }
      try { await api.products.save(p); await ctx.loadShared(); toast('저장했습니다'); draw(); } catch (er) { $('#pe').textContent = errMsg(er); }
    });
    box.addEventListener('click', async e => {
      const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]'), vis = e.target.closest('[data-vis]');
      if (ed) { const p = list.find(x => String(x.id) === ed.dataset.edit); for (const k of ['id', 'cw_id', 'title', 'sculpt', 'price', 'stock', 'note']) f[k].value = p[k] ?? ''; f.maker_slug.value = p.maker_slug; f.active.checked = p.active; f.condition.value = p.condition || 'new'; f.grade.value = p.grade || 'good'; f.scrollIntoView({ behavior: 'smooth' }); }
      if (vis) { const p = list.find(x => String(x.id) === vis.dataset.vis); try { await api.products.update(p.id, { active: !p.active }); await ctx.loadShared(); toast(p.active ? '숨겼습니다' : '다시 보이게 했습니다'); draw(); } catch (er) { toast(errMsg(er), 'bad'); } }
      if (del && confirmInline(del)) { try { await api.products.remove(+del.dataset.del); await ctx.loadShared(); toast('삭제했습니다'); draw(); } catch (er) { toast(errMsg(er), 'bad'); } }
    });
  }

  /* ---- 주문 · 안전거래 정산 ---- */
  async function orders(box) {
    const [list, pay] = await Promise.all([api.orders.all(), api.payout.all().catch(() => ({}))]);
    const fee = Number(await api.settings.get('sale_fee_pct').catch(() => 0)) || 0;
    const toSettle = list.flatMap(o => (o.order_items || []).filter(i => i.seller_id && i.ship_status === 'received'));
    const item = (o, i) => {
      if (!i.seller_id) return `<li>${condBadge(i)} ${esc(i.title)} × ${esc(i.qty)} <span class="mute">${won(i.price * i.qty)}</span> <span class="small mute">Madekeycaps 직접 판매</span></li>`;
      const a = pay[i.seller_id], amt = i.price * i.qty, net = Math.round(amt * (100 - fee) / 100);
      return `<li>${condBadge(i)} ${esc(i.title)} × ${esc(i.qty)} <span class="mute">${won(amt)}</span>
        <span class="st st-${esc(i.ship_status)}">${SHIP[i.ship_status] || ''}</span>${i.tracking ? ` <span class="small">송장 ${esc(i.tracking)}</span>` : ''}
        <span class="small mute">판매자 정산 ${won(net)}${fee ? ` (수수료 ${fee}%)` : ''} → ${a ? `${esc(a.bank)} ${esc(a.account)} ${esc(a.holder)}` : '정산 계좌 없음'}</span>
        ${i.ship_status === 'received' ? ` <button class="btn sm" type="button" data-settle="${esc(o.id)}:${esc(i.product_id)}">정산 완료로 표시</button>` : ''}</li>`;
    };
    box.innerHTML = `<p class="count">주문 ${num(list.length)}건 · 입금 대기 ${num(list.filter(o => o.status === 'pending').length)}건 · 정산 대기 ${num(toSettle.length)}건</p>
      <p class="fine">안전거래: 입금 확인(‘입금 확인’으로 바꾸기) → 판매자에게 알림·발송 → 구매자 수령 확인 → 여기서 판매자 계좌로 이체 후 ‘정산 완료’.</p>
      ${list.map(o => `<div class="order"><div class="order-h"><b>#${esc(o.id)}</b><span class="mute small">${esc(fmtTime(o.created_at))}</span>
        <select data-st="${esc(o.id)}" aria-label="주문 상태">${Object.entries(ST).map(([k, l]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <ul>${(o.order_items || []).map(i => item(o, i)).join('')}</ul>
        <p>합계 <b>${won(o.total)}</b> · ${esc(o.name)} · ${esc(o.phone)}</p><p class="mute small">${esc(o.address)}${o.memo ? ' · ' + esc(o.memo) : ''}</p></div>`).join('') || '<p class="mute">주문이 없습니다.</p>'}`;
    box.addEventListener('change', async e => {
      const s = e.target.closest('[data-st]'); if (!s) return;
      try { await api.orders.setStatus(+s.dataset.st, s.value); await ctx.loadShared(); api.push.poke(); toast(`#${s.dataset.st} → ${ST[s.value]}${s.value === 'paid' ? ' (구매자 My Atlas 전시 · 판매자에게 발송 요청 알림)' : ''}`); } catch (er) { toast(errMsg(er), 'bad'); draw(); }
    });
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-settle]'); if (!b || !confirmInline(b, '이체했나요? 한 번 더')) return;
      const [o, pid] = b.dataset.settle.split(':').map(Number);
      try { await api.sales.settle(o, pid); toast('정산 완료로 표시했습니다'); draw(); } catch (er) { toast(errMsg(er), 'bad'); }
    });
  }

  /* ---- 공제 ---- */
  async function gbs(box) {
    const list = await api.gb.list();
    box.innerHTML = `<div class="row"><a class="btn" href="#/gb/new">새 공제 등록</a></div>
      <div class="tbl scroll"><table><thead><tr><th>공제</th><th>작가</th><th>단계</th><th class="r">인원/목표</th><th class="r">수량</th><th>기간</th><th></th></tr></thead><tbody>
      ${list.map(g => `<tr><td><a href="#/gb/${esc(g.id)}">${esc(g.title)}</a>${g.blind ? ' <span class="small">블라인드</span>' : ''}</td><td>${esc(makerName(g.maker_slug))}</td><td>${esc(PHASE[g.phase] || g.phase)}</td><td class="r">${num(g.people)}/${num(g.min_people)}</td><td class="r">${num(g.taken)}/${num(g.max_qty)}</td><td class="nowrap small">${esc(fmtTime(g.opens_at))} ~ ${esc(fmtTime(g.closes_at))}</td>
        <td class="nowrap"><button class="btn ghost sm" type="button" data-ent="${esc(g.id)}">신청자</button></td></tr>`).join('') || '<tr><td colspan="7" class="mute">공제가 없습니다.</td></tr>'}</tbody></table></div><div id="ents"></div>`;
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-ent]'); if (!b) return;
      const g = list.find(x => String(x.id) === b.dataset.ent), es = await api.gb.entries(+b.dataset.ent);
      $('#ents').innerHTML = `<h3>${esc(g.title)} 신청자 ${num(es.length)}명</h3><p class="fine">입금을 확인하면 ‘입금 확인’, 공제가 취소되면 환불 계좌로 보낸 뒤 ‘환불 완료’로 바꿔 주세요. 발송하면 ‘발송’ → 구매자 My Atlas 에 전시됩니다.</p>
        <div class="tbl scroll"><table><thead><tr><th>신청</th><th class="r">수량</th><th class="r">금액</th><th>받는 분</th><th>환불 계좌</th><th>상태</th></tr></thead><tbody>
        ${es.map(x => `<tr><td class="nowrap small">${esc(fmtTime(x.created_at))}</td><td class="r">${num(x.qty)}</td><td class="r">${won(x.amount)}</td><td class="small">${esc(x.name || '')} ${esc(x.phone || '')}<br>${esc(x.address || '')}${x.memo ? ' · ' + esc(x.memo) : ''}</td><td class="small">${esc(x.refund_account || '')}</td>
          <td><select data-es="${esc(x.id)}" aria-label="신청 상태">${Object.entries(ENTRY).map(([k, l]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('') || '<tr><td colspan="6" class="mute">신청자가 없습니다.</td></tr>'}</tbody></table></div>`;
      $('#ents').scrollIntoView({ behavior: 'smooth' });
    });
    box.addEventListener('change', async e => {
      const s = e.target.closest('[data-es]'); if (!s) return;
      try { await api.gb.setEntry(+s.dataset.es, s.value); api.push.poke(); toast(`신청 상태 → ${ENTRY[s.value]}`); } catch (er) { toast(errMsg(er), 'bad'); }
    });
  }

  /* ---- 작가 인증 신청 ---- */
  async function claims(box) {
    const list = await api.claims.all();
    const CS = { pending: '검토 중', approved: '승인', rejected: '거절' };
    box.innerHTML = `<p class="fine">작가 본인인지 인스타그램 DM 등으로 확인한 뒤 승인하세요. 승인하면 그 계정이 해당 작가로 새제품 판매·공제 개설·콜라보 신청함을 쓸 수 있어요.</p>
      ${list.map(c => `<div class="order"><div class="order-h"><b>${esc(makerName(c.maker_slug))}</b><span class="st">${CS[c.status] || c.status}</span><span class="mute small">${esc(fmtTime(c.created_at))}${c.who ? ' · ' + esc(c.who) : ''}</span></div>
        <p class="pre">${esc(c.message || '')}</p>${c.status === 'pending' ? `<div class="row"><button class="btn sm" type="button" data-ok="${esc(c.id)}">승인</button><button class="btn ghost sm" type="button" data-no="${esc(c.id)}">거절</button></div>` : ''}</div>`).join('') || '<p class="mute">신청이 없습니다.</p>'}`;
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-ok],[data-no]'); if (!b || !confirmInline(b)) return;
      try { await api.claims.decide(+(b.dataset.ok || b.dataset.no), !!b.dataset.ok); api.push.poke(); toast('처리했습니다'); draw(); } catch (er) { toast(errMsg(er), 'bad'); }
    });
  }

  /* ---- 커스텀·구매 문의 ---- */
  async function custom(box) {
    const list = await api.custom.all();
    box.innerHTML = list.map(r => `<div class="order"><div class="order-h"><b>${esc(makerName(r.maker_slug))}</b><span class="cond ${r.kind === 'collab' ? 'collab' : ''}">${KIND[r.kind] || '문의'}</span><span class="mute small">${esc(fmtTime(r.created_at))}${r.email ? ' · ' + esc(r.email) : ''}${r.contact ? ' · ' + esc(r.contact) : ''}</span>
      <select data-cr="${esc(r.id)}" aria-label="상태">${Object.entries(CR).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${r.kind === 'collab' ? collabMeta(r) : ''}<p class="pre">${esc(r.message)}</p>${r.budget ? `<p class="mute small">예산: ${esc(r.budget)}</p>` : ''}</div>`).join('') || '<p class="mute">문의가 없습니다.</p>';
    box.addEventListener('change', async e => { const s = e.target.closest('[data-cr]'); if (!s) return; try { await api.custom.setStatus(+s.dataset.cr, s.value); toast('상태를 바꿨습니다'); } catch (er) { toast(errMsg(er), 'bad'); } });
  }

  /* ---- 고객 · 런칭 알림 ---- */
  async function notify(box) {
    const [cust, hist] = await Promise.all([api.customers.list(), api.notify.history()]);
    const opted = cust.filter(c => c.marketing_opt_in && c.phone);
    box.innerHTML = `<ul class="stats light"><li><b>${num(cust.length)}</b><span>가입 고객</span></li><li><b>${num(opted.length)}</b><span>알림톡 수신 동의</span></li><li><b>${num(cust.filter(c => c.night_opt_in).length)}</b><span>야간 수신 동의</span></li></ul>
      <div class="row"><button class="btn ghost" type="button" id="csvAll">전체 고객 CSV</button><button class="btn ghost" type="button" id="csvOpt">수신 동의 고객 CSV</button></div>
      <form id="nf" class="co adm-form" novalidate>
        <h3>신규 런칭 소식 보내기 (카카오 알림톡)</h3>
        <p class="fine">수신에 동의하고 휴대폰 번호가 있는 고객에게만 발송합니다. 21시~8시에는 야간 수신 동의 고객에게만 갑니다. 문구는 카카오에 승인된 템플릿 변수(#{제목}, #{내용}, #{링크})에 들어갑니다.</p>
        <label class="fld"><span>제목</span><input name="title" required maxlength="60" placeholder="예: Jelly Key 신작 입고"></label>
        <label class="fld"><span>내용</span><textarea name="body" required maxlength="600" rows="4"></textarea></label>
        <label class="fld"><span>링크 (https)</span><input name="link" maxlength="300" placeholder="https://madekeylab.github.io/madekeycaps/#/shop"></label>
        <p class="err" id="ne" role="alert"></p><p class="ok-msg" id="no" role="status"></p>
        <div class="row"><button class="btn ghost" type="button" id="dry">발송 대상 확인</button><button class="btn" type="submit" id="send" disabled>발송</button></div></form>
      <h3>발송 기록</h3>
      <div class="tbl scroll"><table><thead><tr><th>일시</th><th>제목</th><th class="r">대상</th><th class="r">성공</th><th>결과</th></tr></thead><tbody>
      ${hist.map(h => `<tr><td class="nowrap">${esc(fmtTime(h.created_at))}</td><td>${esc(h.title)}</td><td class="r">${num(h.target_count)}</td><td class="r">${num(h.sent_count)}</td><td>${esc(h.result || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="mute">기록 없음</td></tr>'}</tbody></table></div>`;
    $('#csvAll').addEventListener('click', () => csv('customers.csv', cust));
    $('#csvOpt').addEventListener('click', () => csv('optin-customers.csv', opted));
    const f = $('#nf');
    const read = () => ({ title: f.title.value.trim(), body: f.body.value.trim(), link: f.link.value.trim() });
    const valid = p => { if (!p.title || !p.body) return '제목과 내용을 적어 주세요.'; if (p.link && (!safeUrl(p.link) || !p.link.startsWith('https://'))) return '링크는 https 주소만 쓸 수 있어요.'; return ''; };
    $('#dry').addEventListener('click', async () => {
      const p = read(), v = valid(p); $('#ne').textContent = v; if (v) return;
      try { const r = await api.notify.send({ ...p, dryRun: true }); $('#no').textContent = `발송 대상 ${num(r.targets)}명${r.night ? ' (지금은 야간이라 야간 동의 고객만)' : ''}`; $('#send').disabled = !r.targets; } catch (e) { $('#ne').textContent = errMsg(e); }
    });
    f.addEventListener('input', () => { $('#send').disabled = true; $('#no').textContent = ''; });
    f.addEventListener('submit', async e => {
      e.preventDefault(); const p = read(), v = valid(p); $('#ne').textContent = v; if (v) return;
      if (!confirmInline($('#send'), '한 번 더 누르면 발송')) return;
      $('#send').disabled = true;
      try { const r = await api.notify.send(p); toast(r.demo ? `데모: ${r.targets}명 대상 (실제 발송 없음)` : `${num(r.sent)}/${num(r.targets)}명에게 발송했습니다`); draw(); } catch (er) { $('#ne').textContent = errMsg(er); $('#send').disabled = false; }
    });
  }

  /* ---- 참고 가격대 ---- */
  async function prices(box) {
    const all = await api.prices.all();
    box.innerHTML = `<form id="mpf" class="co adm-form" novalidate><h3>작가별 참고 가격대</h3><p class="fine">재고가 없는 작품 상세 페이지에 ‘참고 가격대’로 표시됩니다.</p>
      <label class="fld"><span>작가</span><select name="maker_slug">${makerOpts('')}</select></label>
      <div class="two"><label class="fld"><span>최저 (원)</span><input name="min" type="number" min="0" step="1000" required></label><label class="fld"><span>최고 (원)</span><input name="max" type="number" min="0" step="1000" required></label></div>
      <label class="fld"><span>설명 (선택)</span><input name="note" maxlength="200" placeholder="예: 래플 판매가 기준, 2025년"></label>
      <p class="err" id="me" role="alert"></p><button class="btn" type="submit">저장</button></form>
      <div class="tbl scroll"><table><thead><tr><th>작가</th><th class="r">가격대</th><th>설명</th><th></th></tr></thead><tbody>
      ${Object.values(all).map(r => `<tr><td>${esc(makerName(r.maker_slug))}</td><td class="r nowrap">${won(r.min_price)} ~ ${won(r.max_price)}</td><td>${esc(r.note || '')}</td><td><button class="btn ghost sm" type="button" data-del="${esc(r.maker_slug)}">삭제</button></td></tr>`).join('') || '<tr><td colspan="4" class="mute">없음</td></tr>'}</tbody></table></div>`;
    const f = $('#mpf');
    f.addEventListener('submit', async e => {
      e.preventDefault(); const r = { maker_slug: f.maker_slug.value, min_price: Math.round(+f.min.value), max_price: Math.round(+f.max.value), note: f.note.value.trim() };
      if (!(r.min_price >= 0) || !(r.max_price >= r.min_price)) { $('#me').textContent = '최고가는 최저가보다 같거나 커야 해요.'; return; }
      try { await api.prices.save(r); await ctx.loadShared(); toast('저장했습니다'); draw(); } catch (er) { $('#me').textContent = errMsg(er); }
    });
    box.addEventListener('click', async e => { const d = e.target.closest('[data-del]'); if (d && confirmInline(d)) { await api.prices.remove(d.dataset.del); await ctx.loadShared(); draw(); } });
  }

  /* ---- 설정 ---- */
  async function settings(box) {
    const [bank, fee, vapid] = await Promise.all(['bank_account', 'sale_fee_pct', 'vapid_public'].map(k => api.settings.get(k).catch(() => '')));
    box.innerHTML = `<form id="sf" class="co adm-form" novalidate><h3>입금 계좌</h3><p class="fine">주문 완료 화면과 주문 내역에 로그인한 고객에게만 보입니다. 안전거래·공제 결제도 이 계좌로 받습니다.</p>
      <label class="fld"><span>계좌 안내 문구</span><input name="bank" maxlength="200" value="${esc(bank)}" placeholder="○○은행 000-0000-0000 예금주 ○○○"></label>
      <label class="fld sm"><span>판매 수수료 (%) — 작가·회원 판매분 정산 때 뺍니다</span><input name="fee" type="number" min="0" max="30" step="0.5" value="${esc(fee || '0')}"></label>
      <button class="btn" type="submit">저장</button></form>
      <div class="co adm-form"><h3>웹 푸시 키</h3>
        <p class="fine">${vapid ? '<span class="cond new">설정됨</span> 키를 새로 만들면 기존 구독자는 알림을 다시 켜야 합니다.' : '아직 없습니다. 한 번만 만들면 됩니다.'}</p>
        <button class="btn ghost" type="button" id="mkVapid">${vapid ? '키 다시 만들기' : '웹 푸시 키 만들기'}</button>
        <div id="vOut"></div></div>`;
    $('#sf').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, pct = Math.max(0, Math.min(30, +f.fee.value || 0));
      try { await api.settings.set('bank_account', f.bank.value.trim()); await api.settings.set('sale_fee_pct', String(pct)); toast('저장했습니다'); } catch (er) { toast(errMsg(er), 'bad'); }
    });
    $('#mkVapid').addEventListener('click', async e => {
      if (vapid && !confirmInline(e.target)) return;
      try {
        // 키는 이 브라우저 안에서만 만들고, 개인 키는 화면에 한 번만 보여 줌(서버·저장소에 저장하지 않음)
        const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const pub = bytesToB64u(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
        const j = await crypto.subtle.exportKey('jwk', kp.privateKey);
        const priv = JSON.stringify({ kty: j.kty, crv: j.crv, d: j.d, x: j.x, y: j.y });
        await api.settings.set('vapid_public', pub);
        $('#vOut').innerHTML = `<p class="note small"><b>아래 개인 키를 지금 복사해 Supabase → Edge Functions → Secrets 에 <code>VAPID_PRIVATE_JWK</code> 이름으로 붙여 넣으세요.</b> 이 화면을 벗어나면 다시 볼 수 없고, 다른 곳(채팅·메일·저장소)에 올리면 안 됩니다.</p>
          <textarea class="inp" rows="4" readonly id="vPriv"></textarea><div class="row"><button class="btn sm" type="button" id="vCopy">복사</button></div>`;
        $('#vPriv').value = priv;
        $('#vCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(priv); toast('복사했습니다'); } catch { $('#vPriv').select(); } });
        toast('공개 키를 저장했습니다');
      } catch (er) { toast(errMsg(er), 'bad'); }
    });
  }

  // 위험한 버튼은 두 번 눌러야 실행 (alert/confirm 대신)
  function confirmInline(btn, label = '한 번 더 누르면 실행') {
    if (btn.dataset.armed) return true;
    const old = btn.textContent; btn.dataset.armed = 1; btn.textContent = label;
    setTimeout(() => { delete btn.dataset.armed; btn.textContent = old; }, 3000);
    return false;
  }
  // CSV 내보내기 — 수식 주입(=, +, -, @ 로 시작) 방지
  function csv(name, rows) {
    const cols = [['email', '이메일'], ['name', '이름'], ['phone', '휴대폰'], ['marketing_opt_in', '알림 동의'], ['marketing_opt_in_at', '동의 일시'], ['night_opt_in', '야간 동의'], ['created_at', '가입일']];
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const text = '\ufeff' + [cols.map(c => cell(c[1])).join(','), ...rows.map(r => cols.map(c => cell(r[c[0]])).join(','))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  draw();
}
