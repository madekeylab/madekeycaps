// 관리자 화면 — 실제 권한 검사는 서버(RLS/Edge Function)가 하고, 이 화면은 관리자에게만 보입니다.
import { $, $$, esc, num, won, fmtTime, img, isId, SLUG, safeUrl } from './util.js';

const ST = { pending: '입금 대기', paid: '입금 확인', shipped: '배송 중', done: '완료', cancelled: '취소' };
const CR = { new: '접수', contacted: '연락함', closed: '종료' };

export async function viewAdmin(ctx) {
  const { auth, api, INDEX, makerName, toast, errMsg } = ctx;
  const main = $('#main');
  if (!auth.isAdmin) { main.innerHTML = `<div class="empty pad"><b>관리자만 볼 수 있는 페이지입니다</b></div>`; return; }
  const tabs = [['products', '상품'], ['orders', '주문'], ['custom', '문의'], ['notify', '고객·런칭 알림'], ['prices', '참고 가격대'], ['settings', '설정']];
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
    try { await ({ products, orders, custom, notify, prices, settings })[tab](box); }
    catch (e) { box.innerHTML = `<p class="err">${esc(errMsg(e))}</p>`; }
  }

  /* ---- 상품 ---- */
  async function products(box) {
    const list = await api.products.list();
    box.innerHTML = `<form id="pfm" class="co adm-form" novalidate>
      <h3>상품 등록 · 수정</h3>
      <input type="hidden" name="id">
      <label class="fld"><span>작품 링크 또는 ID (선택)</span><input name="ref" placeholder="작품 상세 주소(#/item/작가/ID)를 붙여 넣으면 자동 입력" maxlength="300"></label>
      <div class="two"><label class="fld"><span>작가</span><select name="maker_slug" required>${makerOpts('')}</select></label>
      <label class="fld"><span>작품 ID</span><input name="cw_id" maxlength="12" pattern="[0-9a-f]{6,12}"></label></div>
      <label class="fld"><span>상품명</span><input name="title" required maxlength="120"></label>
      <label class="fld"><span>조각 이름 (선택)</span><input name="sculpt" maxlength="120"></label>
      <div class="two"><label class="fld"><span>판매가 (원)</span><input name="price" type="number" min="0" max="100000000" step="100" required></label>
      <label class="fld"><span>재고</span><input name="stock" type="number" min="0" max="9999" required value="1"></label></div>
      <label class="fld"><span>안내 문구 (선택)</span><textarea name="note" maxlength="1000" rows="2"></textarea></label>
      <label class="chk"><input type="checkbox" name="active" checked> 판매 중으로 표시</label>
      <p class="err" id="pe" role="alert"></p>
      <div class="row"><button class="btn" type="submit">저장</button><button class="btn ghost" type="reset">새로 입력</button></div></form>
      <div class="tbl scroll"><table><thead><tr><th>상품</th><th>작가</th><th class="r">가격</th><th class="r">재고</th><th>상태</th><th></th></tr></thead><tbody>
      ${list.map(p => `<tr><td><span class="tcell">${p.cw_id ? img(p.cw_id, '') : ''}${esc(p.title)}</span></td><td>${esc(makerName(p.maker_slug))}</td><td class="r">${won(p.price)}</td><td class="r">${num(p.stock)}</td><td>${p.active ? '판매 중' : '숨김'}</td>
        <td class="nowrap"><button class="btn ghost sm" type="button" data-edit="${esc(p.id)}">수정</button> <button class="btn ghost sm" type="button" data-del="${esc(p.id)}">삭제</button></td></tr>`).join('') || '<tr><td colspan="6" class="mute">등록된 상품이 없습니다.</td></tr>'}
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
      const p = { id: f.id.value ? +f.id.value : undefined, maker_slug: f.maker_slug.value, cw_id: f.cw_id.value.trim() || null, title: f.title.value.trim(), sculpt: f.sculpt.value.trim(), price: Math.round(+f.price.value), stock: Math.round(+f.stock.value), active: f.active.checked, note: f.note.value.trim() };
      if (!SLUG.test(p.maker_slug) || !p.title || !(p.price >= 0) || !(p.stock >= 0) || (p.cw_id && !isId(p.cw_id))) { $('#pe').textContent = '필수 항목과 형식을 확인해 주세요.'; return; }
      try { await api.products.save(p); await ctx.loadShared(); toast('저장했습니다'); draw(); } catch (er) { $('#pe').textContent = errMsg(er); }
    });
    box.addEventListener('click', async e => {
      const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
      if (ed) { const p = list.find(x => String(x.id) === ed.dataset.edit); for (const k of ['id', 'cw_id', 'title', 'sculpt', 'price', 'stock', 'note']) f[k].value = p[k] ?? ''; f.maker_slug.value = p.maker_slug; f.active.checked = p.active; f.scrollIntoView({ behavior: 'smooth' }); }
      if (del && confirmInline(del)) { try { await api.products.remove(+del.dataset.del); await ctx.loadShared(); toast('삭제했습니다'); draw(); } catch (er) { toast(errMsg(er), 'bad'); } }
    });
  }

  /* ---- 주문 ---- */
  async function orders(box) {
    const list = await api.orders.all();
    box.innerHTML = `<p class="count">주문 ${num(list.length)}건 · 입금 대기 ${num(list.filter(o => o.status === 'pending').length)}건</p>
      ${list.map(o => `<div class="order"><div class="order-h"><b>#${esc(o.id)}</b><span class="mute small">${esc(fmtTime(o.created_at))}</span>
        <select data-st="${esc(o.id)}" aria-label="주문 상태">${Object.entries(ST).map(([k, l]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <ul>${(o.order_items || []).map(i => `<li>${esc(i.title)} × ${esc(i.qty)} <span class="mute">${won(i.price * i.qty)}</span></li>`).join('')}</ul>
        <p>합계 <b>${won(o.total)}</b> · ${esc(o.name)} · ${esc(o.phone)}</p><p class="mute small">${esc(o.address)}${o.memo ? ' · ' + esc(o.memo) : ''}</p></div>`).join('') || '<p class="mute">주문이 없습니다.</p>'}`;
    box.addEventListener('change', async e => {
      const s = e.target.closest('[data-st]'); if (!s) return;
      try { await api.orders.setStatus(+s.dataset.st, s.value); await ctx.loadShared(); toast(`#${s.dataset.st} → ${ST[s.value]}${s.value === 'paid' ? ' (구매자 My Atlas 에 자동 전시)' : ''}`); } catch (er) { toast(errMsg(er), 'bad'); draw(); }
    });
  }

  /* ---- 커스텀·구매 문의 ---- */
  async function custom(box) {
    const list = await api.custom.all();
    box.innerHTML = list.map(r => `<div class="order"><div class="order-h"><b>${esc(makerName(r.maker_slug))}</b><span class="mute small">${esc(fmtTime(r.created_at))}${r.email ? ' · ' + esc(r.email) : ''}</span>
      <select data-cr="${esc(r.id)}" aria-label="상태">${Object.entries(CR).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="pre">${esc(r.message)}</p>${r.budget ? `<p class="mute small">예산: ${esc(r.budget)}</p>` : ''}</div>`).join('') || '<p class="mute">문의가 없습니다.</p>';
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
    const bank = await api.settings.get('bank_account');
    box.innerHTML = `<form id="sf" class="co adm-form" novalidate><h3>입금 계좌</h3><p class="fine">주문 완료 화면과 주문 내역에 로그인한 고객에게만 보입니다.</p>
      <label class="fld"><span>계좌 안내 문구</span><input name="bank" maxlength="200" value="${esc(bank)}" placeholder="○○은행 000-0000-0000 예금주 ○○○"></label>
      <button class="btn" type="submit">저장</button></form>`;
    $('#sf').addEventListener('submit', async e => { e.preventDefault(); try { await api.settings.set('bank_account', e.target.bank.value.trim()); toast('저장했습니다'); } catch (er) { toast(errMsg(er), 'bad'); } });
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
