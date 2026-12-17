// My Atlas — 내가 보유한 아티산 키캡을 전시하는 가상 전시실 + 내 작가(신작 NEW)
import { $, esc, img, num, fmtDate, IC, years } from './util.js';

export async function viewAtlas(ctx) {
  const { S, auth, api, BY, makerName, toast, errMsg } = ctx;
  const main = $('#main');
  if (!auth.user) {
    main.innerHTML = `<section class="atlas-hero"><div class="wrap"><h1>My Atlas</h1><p>내가 가진 아티산 키캡을 전시하는 나만의 전시실입니다. 로그인하면 구매한 작품이 자동으로 전시돼요.</p><button class="btn" type="button" id="al">로그인하고 전시실 열기</button></div></section>`;
    $('#al').addEventListener('click', () => ctx.openLogin('#/atlas'));
    return;
  }
  main.innerHTML = `<div class="loading"><div class="spinner"></div><p>전시실 조명을 켜는 중…</p></div>`;
  await ctx.loadUserData(); ctx.renderHeader(); // 입금 확인으로 새로 전시된 작품 반영
  if (location.hash !== '#/atlas') return;

  // 구매로 들어온 항목은 이름만 있으므로 작가 데이터에서 조각·출시일을 채움
  const items = [];
  for (const o of S.owned) {
    let it = { ...o };
    if (!it.sc && it.m) {
      try {
        const m = await ctx.loadMaker(it.m);
        for (const s of m.sculpts) { const c = s.cw.find(x => x.i === it.i); if (c) { it = { ...c, ...it, n: c.n || it.n, sc: s.n, sid: s.i }; break; } }
      } catch {}
    }
    items.push(it);
  }
  const makers = [...new Set(items.map(i => i.m))];
  const newSet = new Set(ctx.myMakersNew());
  const name = auth.label;
  let room = '';

  main.innerHTML = `
  <section class="atlas-hero"><div class="wrap">
    <p class="eyebrow">My Atlas</p>
    <h1>${esc(name)}의 아티산 전시실</h1>
    <ul class="stats"><li><b>${num(items.length)}</b><span>전시 작품</span></li><li><b>${num(makers.length)}</b><span>작가</span></li><li><b>${num(items.filter(i => i.src === 'purchase').length)}</b><span>Madekeycaps 구매</span></li></ul>
  </div></section>
  <section class="gallery">
    <div class="rooms" id="rooms" role="tablist" aria-label="전시관"></div>
    <div class="room" id="room">
      <div class="wall"></div><div class="floor"></div>
      <div class="track" id="track" tabindex="0" aria-label="전시 작품. 좌우 화살표로 이동"></div>
      <button class="room-nav prev" id="rp" type="button" aria-label="이전 작품">${IC.back}</button>
      <button class="room-nav next" id="rn" type="button" aria-label="다음 작품">${IC.back}</button>
      <button class="btn sm room-fs" id="fs" type="button">전체 화면 관람</button>
    </div>
  </section>
  <section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>내 작가</h2><p>구매하거나 응원한 작가입니다. 마지막 방문 뒤 신작이 나오면 <span class="nw">NEW</span> 로 알려 드려요.</p></div><a class="btn ghost" href="#/makers">작가 더 찾기</a></div>
    <div class="mymakers" id="mm"></div>
  </div></section>
  <section class="sec tight"><div class="wrap">
    <div class="sec-h"><div><h2>소장 목록</h2><p>작품 상세에서 ‘보유 작품 등록’을 누르면 다른 곳에서 산 작품도 전시할 수 있어요.</p></div></div>
    <div id="ownList"></div>
  </div></section>`;

  function drawRooms() {
    $('#rooms').innerHTML = `<button class="chip ${room ? '' : 'on'}" type="button" data-r="">전체 전시관 <small>${items.length}</small></button>` +
      makers.map(s => `<button class="chip ${room === s ? 'on' : ''}" type="button" data-r="${esc(s)}">${esc(makerName(s))}관 <small>${items.filter(i => i.m === s).length}</small></button>`).join('');
  }
  function drawTrack() {
    const list = items.filter(i => !room || i.m === room).sort((a, b) => (a.m > b.m ? 1 : -1) || (a.t || 0) - (b.t || 0));
    $('#track').innerHTML = list.length ? list.map((it, k) => `
      <figure class="exhibit" data-k="${k}">
        <div class="spot" aria-hidden="true"></div>
        <a class="case" href="#/item/${esc(it.m)}/${esc(it.i)}" aria-label="${esc(it.n)} 상세 보기">
          <span class="cap">${img(it.i, it.n || '')}</span>
          <span class="glass" aria-hidden="true"></span>
        </a>
        <div class="plinth" aria-hidden="true"><i></i></div>
        <figcaption class="plate">
          <b>${esc(it.n || '이름 미상')}</b>
          <span>${esc(makerName(it.m))}${it.sc ? ' · ' + esc(it.sc) : ''}</span>
          <span class="mute">${esc(fmtDate(it.d, it.t) || '')}${it.src === 'purchase' ? ' · Madekeycaps 구매' : ''}</span>
        </figcaption>
      </figure>`).join('')
      : `<div class="room-empty"><b>아직 전시할 작품이 없어요</b><p>구매한 작품은 입금 확인 뒤 자동으로 전시됩니다.<br>다른 곳에서 산 작품은 작품 상세에서 ‘보유 작품 등록’을 눌러 주세요.</p><a class="btn" href="#/discover">작품 찾아보기</a></div>`;
    $('#rp').hidden = $('#rn').hidden = list.length < 2;
  }
  function drawMakers() {
    const fol = S.follows.slice().sort((a, b) => (newSet.has(b.maker_slug) - newSet.has(a.maker_slug)) || makerName(a.maker_slug).localeCompare(makerName(b.maker_slug)));
    $('#mm').innerHTML = fol.length ? fol.map(f => {
      const m = BY.get(f.maker_slug); if (!m) return '';
      return `<a class="mm" href="#/maker/${esc(m.slug)}">
        <span class="mm-img">${img(m.cov[0], m.name)}</span>
        <span class="mm-b"><b>${esc(m.name)} ${newSet.has(m.slug) ? '<span class="nw">NEW</span>' : ''}</b>
        <span class="mute small">${m.igh ? '@' + esc(m.igh) + ' · ' : ''}${f.auto ? '구매한 작가' : '응원 중'}${years(m) ? ' · ' + years(m) : ''}</span>
        ${newSet.has(m.slug) ? `<span class="small hot">신작 ${num(m.nn)}점</span>` : ''}</span></a>`;
    }).join('') : '<p class="mute">아직 내 작가가 없어요. 작가 페이지에서 ‘응원하기’를 누르거나 작품을 구매하면 자동으로 추가돼요.</p>';
  }
  function drawList() {
    $('#ownList').innerHTML = items.length ? `<ul class="ownlist">${items.map(it => `<li><span class="cart-img">${img(it.i, it.n)}</span><span class="cart-t"><b>${esc(it.n || '')}</b><span class="mute small">${esc(makerName(it.m))}${it.src === 'purchase' ? ' · 구매' : ''}</span></span><span class="row nowrap"><a class="btn ghost sm" href="#/sell/new/${esc(it.m)}/${esc(it.i)}">중고 판매</a>${it.src === 'purchase' ? '' : `<button class="btn ghost sm" type="button" data-rm="${esc(it.i)}">전시 내리기</button>`}</span></li>`).join('')}</ul>` : '';
  }
  drawRooms(); drawTrack(); drawMakers(); drawList();

  const track = $('#track');
  const go = d => { const w = track.querySelector('.exhibit')?.offsetWidth || 300; track.scrollBy({ left: d * w, behavior: 'smooth' }); };
  $('#rp').addEventListener('click', () => go(-1));
  $('#rn').addEventListener('click', () => go(1));
  track.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } });
  $('#rooms').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; room = b.dataset.r; drawRooms(); drawTrack(); track.scrollLeft = 0; });
  $('#fs').addEventListener('click', async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await $('#room').requestFullscreen(); } catch { toast('이 브라우저에서는 전체 화면을 쓸 수 없어요'); } });
  $('#ownList').addEventListener('click', async e => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    try { await api.collection.remove(b.dataset.rm); S.owned = S.owned.filter(o => o.i !== b.dataset.rm); toast('전시에서 내렸습니다'); viewAtlas(ctx); } catch (er) { toast(errMsg(er), 'bad'); }
  });
}
