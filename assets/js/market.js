// 판매: 중고·새제품 등록, 내 판매 상품, 판매·발송 관리, 정산 계좌, 작가 계정(문의·콜라보함)
import { $, esc, num, won, img, isId, SLUG, IC, fmtTime, GRADES, condBadge, shrinkImage } from './util.js';

const TABS = [['new', '판매 등록'], ['items', '내 판매 상품'], ['sales', '판매·발송'], ['payout', '정산 계좌'], ['maker', '작가 계정']];
const SHIP = { waiting: '발송 대기', shipped: '발송 완료 · 수령 대기', received: '수령 확인 · 정산 대기', settled: '정산 완료' };
const REQ = { new: '새 요청', contacted: '연락함', accepted: '수락', declined: '거절', closed: '종료' };
const KIND = { custom: '커스텀 주문', collab: '콜라보 신청', buy: '구매 문의' };

export async function viewSell(ctx, a = '', b = '', c = '') {
  const { auth, api, S, makerName, toast, errMsg } = ctx;
  const main = $('#main');
  const flow = `<ol class="flow">
      <li><b>1</b><span>판매 등록</span><small>중고는 누구나, 새제품은 작가 계정</small></li>
      <li><b>2</b><span>구매자 입금</span><small>Madekeycaps 계좌에 보관</small></li>
      <li><b>3</b><span>판매자 발송</span><small>입금 확인 알림 후 송장 입력</small></li>
      <li><b>4</b><span>구매자 수령 확인</span><small>받은 뒤 확인 버튼</small></li>
      <li><b>5</b><span>정산</span><small>판매자 계좌로 지급</small></li></ol>`;
  if (!auth.user) {
    main.innerHTML = `<section class="sec"><div class="wrap narrow">
      <div class="sec-h"><div><h2>판매</h2><p>가지고 있는 아티산을 중고로 팔거나, 작가라면 새제품을 직접 올릴 수 있어요. 대금은 안전거래로 Madekeycaps 가 보관했다가 구매자가 받은 뒤 정산합니다.</p></div></div>
      ${flow}<button class="btn" type="button" id="sl">로그인하고 판매하기</button></div></section>`;
    $('#sl').addEventListener('click', () => ctx.openLogin(location.hash));
    return;
  }
  const tab = TABS.some(t => t[0] === a) ? a : 'new';
  main.innerHTML = `<section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>판매</h2><p>모든 거래는 안전거래입니다. 구매자가 낸 돈은 Madekeycaps 가 보관하고, 구매자가 수령을 확인하면 판매자에게 정산해요.</p></div>
    ${auth.makerSlug ? `<a class="btn ghost" href="#/gb/new">${IC.team}<span>공제 등록</span></a>` : ''}</div>
    <details class="flow-wrap"><summary>안전거래는 이렇게 진행돼요</summary>${flow}</details>
    <div class="tabs" role="tablist">${TABS.map(([k, l]) => `<a class="chip ${k === tab ? 'on' : ''}" role="tab" aria-selected="${k === tab}" href="#/sell/${k}">${l}</a>`).join('')}</div>
    <div id="sellBox"><div class="spinner"></div></div></div></section>`;
  const box = $('#sellBox');
  try { await ({ new: tabNew, items: tabItems, sales: tabSales, payout: tabPayout, maker: tabMaker })[tab](box); }
  catch (e) { box.innerHTML = `<p class="err">${esc(errMsg(e))}</p>`; }

  /* ---------- 판매 등록 ---------- */
  async function tabNew(box) {
    const [payout, fee] = await Promise.all([api.payout.get(), api.settings.get('sale_fee_pct').catch(() => '')]);
    if (!payout) {
      box.innerHTML = `<div class="note">판매 대금을 받을 <b>정산 계좌</b>를 먼저 등록해 주세요. 본인과 관리자만 볼 수 있어요.</div>`;
      const wrap = document.createElement('div'); box.append(wrap); payoutForm(wrap, null, () => viewSell(ctx, 'new', b, c)); return;
    }
    const pick = { slug: SLUG.test(b) ? b : '', cw: isId(c) ? c : '', it: null, custom: false };
    const isMakerFor = s => !!s && auth.makerSlug === s;
    box.innerHTML = `<form id="lf" class="co sell-form" novalidate>
      <h3>1. 어떤 작품인가요?</h3>
      <div id="pickBox"></div>
      <h3>2. 판매 정보</h3>
      <fieldset class="seg" id="condSeg"><legend class="sr">판매 구분</legend>
        <label><input type="radio" name="condition" value="used" checked><span>${'중고'}<small>회원이 가진 작품</small></span></label>
        <label><input type="radio" name="condition" value="new"><span>새제품<small>작가 계정만</small></span></label></fieldset>
      <fieldset class="grade" id="gradeSet"><legend>상태</legend>${Object.entries(GRADES).map(([k, l], i) => `<label class="chk"><input type="radio" name="grade" value="${k}" ${i === 1 ? 'checked' : ''}> ${l}</label>`).join('')}</fieldset>
      <div class="two"><label class="fld"><span>판매가 (원)</span><input name="price" type="number" min="1000" max="100000000" step="1000" required inputmode="numeric"></label>
      <label class="fld"><span>수량</span><input name="stock" type="number" min="1" max="5" value="1" required></label></div>
      <p class="fine" id="feeLine"></p>
      <label class="fld"><span>설명</span><textarea name="note" maxlength="1000" rows="4" placeholder="구성품(박스·카드), 사용 기간, 스템, 하자 여부를 적어 주세요"></textarea></label>
      <h3>3. 실물 사진 <small class="mute">(중고는 1장 이상, 최대 4장)</small></h3>
      <div class="photos" id="ph"></div>
      <label class="btn ghost sm file">${IC.camera}<span>사진 추가</span><input type="file" accept="image/*" multiple id="phIn" class="sr"></label>
      <p class="fine">사진은 1280px 로 줄이고 위치 정보(EXIF)를 지운 뒤 올립니다.</p>
      <label class="chk"><input type="checkbox" name="agree"> [필수] 실제 가지고 있는 작품만 올리며, 대금은 구매자 수령 확인 후 등록한 정산 계좌로 지급되는 데 동의합니다.${fee ? ` 판매 수수료 ${esc(fee)}%가 차감됩니다.` : ''}</label>
      <p class="err" id="le" role="alert"></p>
      <button class="btn wide" type="submit">판매 등록</button></form>`;
    const f = $('#lf'); const photos = [];
    const feeLine = () => { const p = +f.price.value; $('#feeLine').textContent = fee && p > 0 ? `정산 예정액: 1개당 ${won(Math.round(p * (1 - +fee / 100)))} (수수료 ${fee}%)` : ''; };
    f.price.addEventListener('input', feeLine);
    const sync = () => {
      if (pick.custom) f.condition.value = 'new';
      f.querySelector('[value=used]').disabled = pick.custom;
      const used = f.condition.value === 'used';
      $('#gradeSet').hidden = !used; f.stock.max = used ? 5 : 99;
      f.querySelector('[value=new]').disabled = !isMakerFor(pick.slug);
      if (!isMakerFor(pick.slug) && !used) { f.condition.value = 'used'; sync(); }
    };
    $('#condSeg').addEventListener('change', sync);
    const drawPhotos = () => { $('#ph').innerHTML = photos.map((p, k) => `<span class="ph-it"><img src="${p.url}" alt="판매 사진 ${k + 1}"><button type="button" class="x" data-rp="${k}" aria-label="사진 빼기">✕</button></span>`).join(''); };
    $('#ph').addEventListener('click', e => { const x = e.target.closest('[data-rp]'); if (x) { const [r] = photos.splice(+x.dataset.rp, 1); URL.revokeObjectURL(r.url); drawPhotos(); } });
    $('#phIn').addEventListener('change', async e => {
      for (const file of [...e.target.files].slice(0, 4 - photos.length)) {
        try { const blob = await shrinkImage(file); photos.push({ blob, url: URL.createObjectURL(blob) }); } catch (er) { toast(er.message || '사진을 올리지 못했어요', 'bad'); }
      }
      e.target.value = ''; drawPhotos();
    });
    await drawPick(); sync();

    async function drawPick() {
      const pb = $('#pickBox');
      if (pick.custom) {
        pick.slug = auth.makerSlug; pick.cw = '';
        pb.innerHTML = `<div class="note small">도감(Keycap Archivist)에 아직 없는 신작을 직접 올려요. 사진이 작품 이미지로 쓰입니다.</div>
          <div class="two"><label class="fld"><span>작품 이름</span><input id="cTitle" maxlength="120" required placeholder="예: Mochi Cat — Sakura"></label>
          <label class="fld"><span>조각 이름 (선택)</span><input id="cSculpt" maxlength="120"></label></div>
          <button class="btn ghost sm" type="button" id="toArchive">도감에서 고르기</button>`;
        $('#toArchive').addEventListener('click', () => { pick.custom = false; drawPick().then(sync); });
        return;
      }
      if (pick.slug && pick.cw) {
        pb.innerHTML = '<div class="spinner"></div>';
        try { pick.it = await ctx.findItem(pick.slug, pick.cw); } catch { pick.it = null; }
        if (!pick.it) { pick.cw = ''; return drawPick(); }
        pb.innerHTML = `<div class="picked"><span class="cart-img">${img(pick.cw, pick.it.n)}</span><span class="cart-t"><b>${esc(pick.it.n)}</b><span class="mute small">${esc(makerName(pick.slug))} · ${esc(pick.it.sc)}</span></span><button class="btn ghost sm" type="button" id="rePick">다른 작품</button></div>`;
        $('#rePick').addEventListener('click', () => { pick.cw = ''; pick.it = null; drawPick(); sync(); });
        return;
      }
      const owned = S.owned.filter(o => isId(o.i));
      pb.innerHTML = `${owned.length ? `<p class="mute small">My Atlas 소장품에서 고르기</p><div class="pick-row">${owned.map(o => `<button type="button" class="pick" data-m="${esc(o.m)}" data-i="${esc(o.i)}">${img(o.i, o.n)}<span>${esc(o.n || '')}</span></button>`).join('')}</div>` : ''}
        <div class="two"><label class="fld"><span>작가</span><select id="pm"><option value="">작가 선택</option>${ctx.INDEX.makers.map(m => `<option value="${esc(m.slug)}" ${m.slug === pick.slug ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
        <label class="fld"><span>조각</span><select id="ps" disabled><option>작가를 먼저 고르세요</option></select></label></div>
        <div class="pick-grid" id="pg"></div>
        ${auth.makerSlug ? `<button class="btn ghost sm" type="button" id="toCustom">${IC.plus}<span>도감에 없는 신작 직접 입력 (작가)</span></button>` : ''}`;
      $('#toCustom')?.addEventListener('click', () => { pick.custom = true; drawPick().then(sync); });
      pb.querySelectorAll('.pick').forEach(x => x.addEventListener('click', () => { pick.slug = x.dataset.m; pick.cw = x.dataset.i; drawPick().then(sync); }));
      const pm = $('#pm'), ps = $('#ps');
      let maker = null;
      const loadSculpts = async () => {
        pick.slug = pm.value; $('#pg').innerHTML = ''; sync();
        if (!pick.slug) { ps.disabled = true; return; }
        maker = await ctx.loadMaker(pick.slug);
        ps.disabled = false; ps.innerHTML = `<option value="">조각 선택 (${num(maker.sculpts.length)})</option>` + maker.sculpts.map(s => `<option value="${esc(s.i)}">${esc(s.n)} (${s.cw.length})</option>`).join('');
      };
      pm.addEventListener('change', loadSculpts);
      ps.addEventListener('change', () => {
        const s = maker?.sculpts.find(x => x.i === ps.value);
        $('#pg').innerHTML = s ? s.cw.map(c => `<button type="button" class="pick" data-i="${esc(c.i)}">${img(c.i, c.n)}<span>${esc(c.n)}</span></button>`).join('') : '';
      });
      $('#pg').addEventListener('click', e => { const x = e.target.closest('.pick'); if (x) { pick.cw = x.dataset.i; drawPick().then(sync); } });
      if (pick.slug) await loadSculpts();
    }

    f.addEventListener('submit', async e => {
      e.preventDefault();
      const err = $('#le'); err.textContent = '';
      const cond = f.condition.value, price = Math.round(+f.price.value), stock = Math.round(+f.stock.value);
      if (pick.custom) {
        const t = $('#cTitle').value.trim();
        if (!t) return err.textContent = '작품 이름을 적어 주세요.';
        if (!photos.length) return err.textContent = '도감에 없는 신작은 사진을 1장 이상 올려 주세요.';
        pick.it = { n: t, sc: $('#cSculpt').value.trim() };
      }
      if (!pick.it) return err.textContent = '판매할 작품을 골라 주세요.';
      if (cond === 'new' && !isMakerFor(pick.slug)) return err.textContent = '새제품은 그 작가의 작가 계정만 올릴 수 있어요.';
      if (!(price >= 1000)) return err.textContent = '판매가를 1,000원 이상으로 적어 주세요.';
      if (!(stock >= 1 && stock <= (cond === 'used' ? 5 : 99))) return err.textContent = '수량을 확인해 주세요.';
      if (cond === 'used' && !photos.length) return err.textContent = '중고는 실물 사진을 1장 이상 올려 주세요.';
      if (!f.agree.checked) return err.textContent = '판매 약관에 동의해 주세요.';
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = '사진 올리는 중…';
      try {
        const paths = [];
        for (const p of photos) paths.push(await api.photos.upload(p.blob));
        btn.textContent = '등록 중…';
        await api.products.create({ cw_id: pick.cw || null, maker_slug: pick.slug, title: pick.it.n, sculpt: pick.it.sc, price, stock, note: f.note.value.trim(), condition: cond, grade: cond === 'used' ? f.grade.value : null, photos: paths });
        api.push.poke();
        await ctx.loadShared();
        toast(`${cond === 'used' ? '중고' : '새제품'} 판매를 등록했어요. 수집·응원한 회원에게 알림이 갑니다`);
        location.hash = '#/sell/items';
      } catch (er) { err.textContent = er.message === 'limit' ? '데모 저장 공간이 가득 찼어요. 사진 수를 줄여 주세요.' : errMsg(er); btn.disabled = false; btn.textContent = '다시 시도'; }
    });
  }

  /* ---------- 내 판매 상품 ---------- */
  async function tabItems(box) {
    const list = await api.products.mine();
    box.innerHTML = list.length ? `<ul class="mylist">${list.map(p => `<li data-id="${esc(p.id)}">
        <a class="cart-img" href="${p.cw_id ? `#/item/${esc(p.maker_slug)}/${esc(p.cw_id)}` : `#/product/${esc(p.id)}`}">${p.photos?.[0] && api.photos.url(p.photos[0]) ? `<img src="${esc(api.photos.url(p.photos[0]))}" alt="">` : img(p.cw_id, p.title)}</a>
        <span class="cart-t">${condBadge(p)} <b>${esc(p.title)}</b><span class="mute small">${esc(makerName(p.maker_slug))}${p.grade ? ' · ' + esc(GRADES[p.grade] || '') : ''} · 등록 ${esc(fmtTime(p.created_at))}</span>
          <span class="small ${p.active && p.stock ? 'hot' : 'mute'}">${!p.active ? '판매 중지' : p.stock ? `판매 중 · 재고 ${num(p.stock)}` : '판매 완료(재고 0)'}</span></span>
        <label class="fld sm"><span>가격</span><input type="number" name="price" min="1000" step="1000" value="${esc(p.price)}"></label>
        <label class="fld sm"><span>재고</span><input type="number" name="stock" min="0" max="${p.condition === 'used' ? 5 : 99}" value="${esc(p.stock)}"></label>
        <span class="row nowrap"><button class="btn sm" type="button" data-save>저장</button><button class="btn ghost sm" type="button" data-toggle>${p.active ? '판매 중지' : '다시 판매'}</button></span></li>`).join('')}</ul>`
      : `<div class="empty"><b>올린 판매 상품이 없어요</b><a href="#/sell/new">판매 등록</a>에서 시작해 보세요.</div>`;
    box.addEventListener('click', async e => {
      const li = e.target.closest('li[data-id]'); if (!li) return;
      const id = +li.dataset.id, p = list.find(x => x.id === id);
      try {
        if (e.target.closest('[data-save]')) {
          const price = Math.round(+li.querySelector('[name=price]').value), stock = Math.round(+li.querySelector('[name=stock]').value);
          if (!(price >= 1000) || !(stock >= 0)) return toast('가격·재고를 확인해 주세요', 'bad');
          await api.products.update(id, { price, stock }); toast('저장했습니다');
        } else if (e.target.closest('[data-toggle]')) { await api.products.update(id, { active: !p.active }); toast(p.active ? '판매를 중지했어요' : '다시 판매합니다'); }
        else return;
        await ctx.loadShared(); viewSell(ctx, 'items');
      } catch (er) { toast(errMsg(er), 'bad'); }
    });
  }

  /* ---------- 판매·발송 관리 ---------- */
  async function tabSales(box) {
    const [rows, fee] = await Promise.all([api.sales.mine(), api.settings.get('sale_fee_pct').catch(() => '')]);
    const stage = r => r.order_status === 'cancelled' ? ['주문 취소', 'mute'] : r.order_status === 'pending' ? ['구매자 입금 대기', 'mute'] : r.ship_status === 'waiting' ? ['입금 확인 · 발송해 주세요', 'hot'] : [SHIP[r.ship_status] || '', ''];
    box.innerHTML = rows.length ? rows.map(r => {
      const [st, cls] = stage(r), amt = r.price * r.qty;
      const canShip = ['paid', 'shipped'].includes(r.order_status) && ['waiting', 'shipped'].includes(r.ship_status);
      return `<div class="order" data-o="${esc(r.order_id)}" data-p="${esc(r.product_id)}"><div class="order-h"><b>주문 #${esc(r.order_id)}</b>${condBadge(r)}<span class="st ${cls}">${esc(st)}</span><span class="mute small">${esc(fmtTime(r.created_at))}</span></div>
        <p><b>${esc(r.title)}</b> × ${esc(r.qty)} · ${won(amt)}${fee ? ` <span class="mute small">(정산 예정 ${won(Math.round(amt * (1 - +fee / 100)))})</span>` : ''}</p>
        ${r.buyer_address ? `<div class="ship-to"><p class="small"><b>받는 분</b> ${esc(r.buyer_name)} · ${esc(r.buyer_phone)}</p><p class="small">${esc(r.buyer_address)}${r.buyer_memo ? ' · ' + esc(r.buyer_memo) : ''}</p><p class="fine">배송 정보는 발송 확인 전까지만 보이고, 배송 외 용도로 쓰면 안 됩니다.</p></div>` : ''}
        ${r.tracking ? `<p class="small">송장: ${esc(r.tracking)}</p>` : ''}
        ${canShip ? `<div class="row"><input class="inp" name="tr" maxlength="60" placeholder="택배사와 송장 번호 (예: CJ 123456789012)" value="${esc(r.tracking || '')}" aria-label="송장 번호"><button class="btn sm" type="button" data-ship>${r.ship_status === 'shipped' ? '송장 수정' : '발송 완료'}</button></div>` : ''}</div>`;
    }).join('') : `<div class="empty"><b>아직 판매 내역이 없어요</b>상품이 팔리면 입금 확인 후 여기에서 배송지를 보고 발송 처리해요.</div>`;
    box.addEventListener('click', async e => {
      const btn = e.target.closest('[data-ship]'); if (!btn) return;
      const card = btn.closest('[data-o]');
      try { await api.sales.ship(+card.dataset.o, +card.dataset.p, card.querySelector('[name=tr]').value); api.push.poke(); toast('발송 처리했어요. 구매자에게 알림이 갑니다'); viewSell(ctx, 'sales'); }
      catch (er) { toast(errMsg(er), 'bad'); }
    });
  }

  /* ---------- 정산 계좌 ---------- */
  async function tabPayout(box) {
    const cur = await api.payout.get();
    payoutForm(box, cur, () => viewSell(ctx, 'payout'));
  }
  function payoutForm(box, cur, done) {
    box.insertAdjacentHTML('beforeend', `<form id="pyf" class="co" novalidate><h3>정산 계좌</h3>
      <div class="two"><label class="fld"><span>은행</span><input name="bank" required maxlength="40" value="${esc(cur?.bank || '')}" placeholder="예: 국민은행"></label>
      <label class="fld"><span>예금주</span><input name="holder" required maxlength="30" value="${esc(cur?.holder || '')}"></label></div>
      <label class="fld"><span>계좌번호</span><input name="account" required maxlength="30" inputmode="numeric" value="${esc(cur?.account || '')}" placeholder="숫자와 - 만"></label>
      <p class="fine">본인 명의 계좌를 적어 주세요. 이 정보는 본인과 정산 담당 관리자만 볼 수 있어요.</p>
      <p class="err" id="pye" role="alert"></p><button class="btn" type="submit">저장</button></form>`);
    $('#pyf').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      const p = { bank: f.bank.value.trim(), holder: f.holder.value.trim(), account: f.account.value.trim() };
      if (p.bank.length < 2 || !p.holder || !/^[0-9-]{6,30}$/.test(p.account)) return $('#pye').textContent = '은행·예금주·계좌번호(숫자와 -)를 확인해 주세요.';
      try { await api.payout.save(p); toast('정산 계좌를 저장했어요'); done(); } catch (er) { $('#pye').textContent = errMsg(er); }
    });
  }

  /* ---------- 작가 계정 ---------- */
  async function tabMaker(box) {
    const slug = auth.makerSlug;
    if (slug) {
      const list = await api.custom.inbox(slug);
      box.innerHTML = `<div class="maker-card"><div><p class="mute small">연결된 작가</p><h3>${esc(makerName(slug))}</h3><p class="small">새제품 판매와 공제를 직접 올릴 수 있어요.</p></div>
        <div class="row"><a class="btn" href="#/sell/new/${esc(slug)}">새제품 등록</a><a class="btn ghost" href="#/gb/new">공제 등록</a><a class="btn ghost" href="#/maker/${esc(slug)}">작가 페이지</a></div></div>
        <h3>받은 문의 · 콜라보 신청</h3>
        ${list.length ? list.map(r => `<div class="order"><div class="order-h"><span class="cond ${r.kind === 'collab' ? 'collab' : 'new'}">${KIND[r.kind] || '문의'}</span><span class="mute small">${esc(fmtTime(r.created_at))}</span>
          <select data-rs="${esc(r.id)}" aria-label="상태">${Object.entries(REQ).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''} ${k === 'new' ? 'disabled' : ''}>${l}</option>`).join('')}</select></div>
          ${collabMeta(r)}<p class="pre">${esc(r.message)}</p>${r.budget ? `<p class="mute small">예산: ${esc(r.budget)}</p>` : ''}${r.contact ? `<p class="small">연락처: ${esc(r.contact)}</p>` : ''}</div>`).join('') : '<p class="mute">아직 받은 요청이 없어요.</p>'}`;
      box.addEventListener('change', async e => { const s = e.target.closest('[data-rs]'); if (!s) return; try { await api.custom.makerStatus(+s.dataset.rs, s.value); toast('상태를 바꿨어요'); } catch (er) { toast(errMsg(er), 'bad'); } });
      return;
    }
    const mine = await api.claims.mine();
    box.innerHTML = `<div class="note">작가 본인이라면 작가 계정을 신청하세요. 승인되면 <b>새제품 판매</b>와 <b>공제 등록</b>, 팬들이 보낸 <b>커스텀·콜라보 요청 확인</b>을 할 수 있어요.</div>
      <form id="cf" class="co" novalidate><h3>작가 계정 신청</h3>
      <label class="fld"><span>작가</span><select name="slug" required><option value="">작가 선택</option>${ctx.INDEX.makers.map(m => `<option value="${esc(m.slug)}">${esc(m.name)}${m.igh ? ' (@' + esc(m.igh) + ')' : ''}</option>`).join('')}</select></label>
      <label class="fld"><span>본인 확인 방법</span><textarea name="msg" required minlength="5" maxlength="1000" rows="3" placeholder="예: 작가 공식 인스타그램 계정으로 Madekeycaps 에 DM 을 보냈습니다 (보낸 시각 ○○:○○)"></textarea></label>
      <p class="fine">관리자가 작가의 공식 인스타그램 등으로 본인임을 확인한 뒤 승인해요.</p>
      <p class="err" id="ce" role="alert"></p><button class="btn" type="submit">신청</button></form>
      ${mine.length ? `<h3>신청 내역</h3><ul class="plain">${mine.map(m => `<li>${esc(makerName(m.maker_slug))} · ${({ pending: '검토 중', approved: '승인', rejected: '반려' })[m.status] || ''} <span class="mute small">${esc(fmtTime(m.created_at))}</span></li>`).join('')}</ul>` : ''}`;
    $('#cf').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      if (!SLUG.test(f.slug.value) || f.msg.value.trim().length < 5) return $('#ce').textContent = '작가와 확인 방법을 적어 주세요.';
      try { await api.claims.create(f.slug.value, f.msg.value.trim()); toast('신청했어요. 확인 후 알림으로 알려 드릴게요'); viewSell(ctx, 'maker'); } catch (er) { $('#ce').textContent = errMsg(er); }
    });
  }
}

export function collabMeta(r) {
  const m = r.meta || {}; if (r.kind !== 'collab') return '';
  const rows = [['제안자', m.who], ['유형', m.type], ['희망 일정', m.when], ['예상 수량', m.qty]].filter(x => x[1]);
  return rows.length ? `<dl class="dl compact">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '';
}
