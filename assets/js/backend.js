// 데이터 계층: Supabase(실서버) 또는 데모(이 브라우저 localStorage) 중 하나로 동작
// 화면 코드는 이 파일의 api 만 사용하므로, config.js 에 키를 넣으면 코드 수정 없이 실서버로 전환됩니다.
import { store, uid6 } from './util.js';

const CFG = window.MK_CONFIG || {};
const LIVE = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(CFG.supabaseUrl || '') && !!CFG.supabaseAnonKey;
const listeners = new Set();
let user = null; // {id, email, phone, role, maker_slug, profile}
const PHOTO = /^[0-9a-f-]{36}\/[0-9a-f]{12}\.(jpg|webp)$|^demo\/[0-9a-f]{12}$/;

function emit() { listeners.forEach(f => { try { f(user); } catch (e) { console.error(e); } }); }
const intlPhone = p => '+82' + String(p).replace(/\D/g, '').replace(/^0/, '');

/* ===================== 실서버 (Supabase) ===================== */
function liveApi() {
  let sb = null;
  const ready = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'assets/vendor/supabase-2.119.2.js';
    s.onload = () => {
      sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
      });
      res();
    };
    s.onerror = () => rej(new Error('supabase load failed'));
    document.head.appendChild(s);
  });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const me = () => { if (!user) throw new Error('로그인이 필요합니다'); return user.id; };
  const fn = async (name, body) => {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${CFG.supabaseUrl}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}`, apikey: CFG.supabaseAnonKey },
      body: JSON.stringify(body || {})
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || '요청 실패');
    return out;
  };

  async function loadUser(session) {
    if (!session?.user) { user = null; return emit(); }
    const { data: profile } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    const p = profile || {};
    user = { id: session.user.id, email: session.user.email || '', phone: p.phone || '', role: p.role || 'customer', maker_slug: p.role === 'maker' || p.role === 'admin' ? p.maker_slug || '' : '', profile: p };
    emit();
  }

  return {
    mode: 'live',
    async init() {
      await ready;
      const { data } = await sb.auth.getSession();
      await loadUser(data.session);
      sb.auth.onAuthStateChange((_e, session) => { setTimeout(() => loadUser(session), 0); });
    },
    auth: {
      async signIn(email) {
        await ready;
        const redirect = location.origin + location.pathname;
        ok(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: true } }));
        return { sent: true };
      },
      async phoneSend(phone) { await ready; ok(await sb.auth.signInWithOtp({ phone: intlPhone(phone), options: { shouldCreateUser: true, channel: 'sms' } })); return { sent: true }; },
      async phoneVerify(phone, token) { await ready; ok(await sb.auth.verifyOtp({ phone: intlPhone(phone), token, type: 'sms' })); },
      async signOut() { await sb.auth.signOut(); user = null; emit(); }
    },
    profile: {
      async save(p) {
        const row = { name: p.name || null, phone: p.phone || null, marketing_opt_in: !!p.marketing_opt_in, night_opt_in: !!p.night_opt_in };
        const data = ok(await sb.from('profiles').update(row).eq('id', me()).select().single());
        user.profile = data; user.phone = data.phone || ''; emit(); return data;
      }
    },
    favorites: {
      async list() { return ok(await sb.from('favorites').select('cw_id,data,created_at').eq('user_id', me()).order('created_at', { ascending: false })).map(r => ({ ...r.data, i: r.cw_id })); },
      async add(it) { ok(await sb.from('favorites').upsert({ user_id: me(), cw_id: it.i, data: it })); },
      async remove(id) { ok(await sb.from('favorites').delete().eq('user_id', me()).eq('cw_id', id)); }
    },
    collection: {
      async list() { return ok(await sb.from('collection').select('cw_id,maker_slug,data,source,created_at').eq('user_id', me()).order('created_at')).map(r => ({ ...r.data, i: r.cw_id, m: r.maker_slug, src: r.source, at: r.created_at })); },
      async add(it) { ok(await sb.from('collection').upsert({ user_id: me(), cw_id: it.i, maker_slug: it.m, data: it, source: 'manual' })); },
      async remove(id) { ok(await sb.from('collection').delete().eq('user_id', me()).eq('cw_id', id)); }
    },
    follows: {
      async list() { return ok(await sb.from('follows').select('*').eq('user_id', me())); },
      async add(slug) { ok(await sb.from('follows').upsert({ user_id: me(), maker_slug: slug })); },
      async remove(slug) { ok(await sb.from('follows').delete().eq('user_id', me()).eq('maker_slug', slug)); },
      async touch(slug) { await sb.from('follows').update({ last_seen_at: new Date().toISOString() }).eq('user_id', me()).eq('maker_slug', slug); },
      async counts() { const d = ok(await sb.rpc('follow_counts')); return Object.fromEntries(d.map(r => [r.maker_slug, Number(r.n)])); }
    },
    // 판매 상품: Madekeycaps 직접 판매 + 작가 새제품 + 회원 중고
    products: {
      async list() { await ready; return ok(await sb.from('products').select('*').eq('active', true).order('created_at', { ascending: false }).limit(2000)); },
      async all() { return ok(await sb.from('products').select('*').order('created_at', { ascending: false }).limit(2000)); },
      async mine() { return ok(await sb.from('products').select('*').eq('seller_id', me()).order('created_at', { ascending: false })); },
      async save(p) { // 관리자
        const row = { cw_id: p.cw_id || null, maker_slug: p.maker_slug, title: p.title, sculpt: p.sculpt || null, price: p.price, stock: p.stock, active: !!p.active, note: p.note || null, condition: p.condition || 'new', grade: p.condition === 'used' ? p.grade || 'good' : null };
        return p.id ? ok(await sb.from('products').update(row).eq('id', p.id)) : ok(await sb.from('products').insert(row));
      },
      async create(p) { // 판매자(작가·회원)
        const row = { seller_id: me(), cw_id: p.cw_id, maker_slug: p.maker_slug, title: p.title, sculpt: p.sculpt || null, price: p.price, stock: p.stock, note: p.note || null, condition: p.condition, grade: p.condition === 'used' ? p.grade : null, photos: p.photos || [], active: true };
        return ok(await sb.from('products').insert(row).select().single());
      },
      async update(id, patch) {
        const row = {}; for (const k of ['price', 'stock', 'note', 'active', 'photos', 'grade', 'title']) if (k in patch) row[k] = patch[k];
        ok(await sb.from('products').update(row).eq('id', id));
      },
      async remove(id) { ok(await sb.from('products').delete().eq('id', id)); }
    },
    photos: {
      async upload(blob) {
        const path = `${me()}/${uid6()}.jpg`;
        ok(await sb.storage.from('listing-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' }));
        return path;
      },
      url(path) { return PHOTO.test(path || '') && !path.startsWith('demo/') ? `${CFG.supabaseUrl}/storage/v1/object/public/listing-photos/${path}` : ''; }
    },
    payout: {
      async get() { return ok(await sb.from('payout_accounts').select('*').eq('user_id', me()).maybeSingle()); },
      async save(p) { ok(await sb.from('payout_accounts').upsert({ user_id: me(), bank: p.bank, account: p.account, holder: p.holder, updated_at: new Date().toISOString() })); },
      async all() { const d = ok(await sb.from('payout_accounts').select('*')); return Object.fromEntries(d.map(r => [r.user_id, r])); }
    },
    sales: {
      async mine() { return ok(await sb.rpc('my_sales')); },
      async ship(o, p, tracking) { ok(await sb.rpc('seller_ship', { p_order: o, p_product: p, p_tracking: tracking })); },
      async confirm(o, p) { ok(await sb.rpc('buyer_confirm', { p_order: o, p_product: p })); },
      async settle(o, p) { ok(await sb.from('order_items').update({ ship_status: 'settled', settled_at: new Date().toISOString() }).eq('order_id', o).eq('product_id', p).eq('ship_status', 'received')); }
    },
    prices: {
      async all() { await ready; const d = ok(await sb.from('maker_prices').select('*')); return Object.fromEntries(d.map(r => [r.maker_slug, r])); },
      async save(r) { ok(await sb.from('maker_prices').upsert({ ...r, updated_at: new Date().toISOString() })); },
      async remove(slug) { ok(await sb.from('maker_prices').delete().eq('maker_slug', slug)); }
    },
    orders: {
      async place(items, c) { return ok(await sb.rpc('place_order', { items, p_name: c.name, p_phone: c.phone, p_address: c.address, p_memo: c.memo || '' })); },
      async mine() { return ok(await sb.from('orders').select('*, order_items(*)').eq('user_id', me()).order('created_at', { ascending: false })); },
      async cancel(id) { ok(await sb.rpc('cancel_my_order', { p_id: id })); },
      async all() { return ok(await sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(500)); },
      async setStatus(id, status) { ok(await sb.from('orders').update({ status }).eq('id', id)); }
    },
    custom: {
      async create(r) { ok(await sb.from('custom_requests').insert({ user_id: me(), maker_slug: r.maker_slug, kind: r.kind || 'custom', message: r.message, budget: r.budget || null, contact: r.contact || null, meta: r.meta || {} })); },
      async mine() { return ok(await sb.from('custom_requests').select('*').eq('user_id', me()).order('created_at', { ascending: false })); },
      async inbox(slug) { return ok(await sb.from('custom_requests').select('*').eq('maker_slug', slug).order('created_at', { ascending: false }).limit(300)); },
      async makerStatus(id, status) { ok(await sb.rpc('maker_request_status', { p_id: id, p_status: status })); },
      async all() { return ok(await sb.from('custom_requests').select('*').order('created_at', { ascending: false }).limit(500)); },
      async setStatus(id, status) { ok(await sb.from('custom_requests').update({ status }).eq('id', id)); }
    },
    claims: {
      async create(slug, message) { ok(await sb.from('maker_claims').insert({ user_id: me(), maker_slug: slug, message })); },
      async mine() { return ok(await sb.from('maker_claims').select('*').eq('user_id', me()).order('created_at', { ascending: false })); },
      async all() { return ok(await sb.from('maker_claims').select('*').order('created_at', { ascending: false }).limit(300)); },
      async decide(id, okay) { ok(await sb.rpc('decide_maker_claim', { p_id: id, p_ok: okay })); }
    },
    gb: {
      async list() { await ready; return ok(await sb.rpc('gb_list', { p_id: null })); },
      async get(id) { await ready; return ok(await sb.rpc('gb_list', { p_id: id }))[0] || null; },
      async raw(id) { return ok(await sb.from('group_buys').select('*').eq('id', id).maybeSingle()); },
      async save(g) {
        const row = {}; for (const k of ['maker_slug', 'title', 'cw_id', 'photos', 'description', 'regular_price', 'gb_price', 'min_people', 'max_qty', 'per_user_max', 'opens_at', 'closes_at', 'ship_eta', 'blind']) if (k in g) row[k] = g[k];
        return g.id ? ok(await sb.from('group_buys').update(row).eq('id', g.id).select().single()) : ok(await sb.from('group_buys').insert(row).select().single());
      },
      async setStatus(id, status) { ok(await sb.from('group_buys').update({ status }).eq('id', id)); },
      async apply(id, f) { return ok(await sb.rpc('gb_apply', { p_gb: id, p_qty: f.qty, p_name: f.name, p_phone: f.phone, p_address: f.address, p_memo: f.memo || '', p_refund: f.refund || '' })); },
      async myEntries() { return ok(await sb.from('gb_entries').select('*').eq('user_id', me()).order('created_at', { ascending: false })); },
      async cancelEntry(id) { ok(await sb.rpc('gb_cancel_mine', { p_id: id })); },
      async entries(id) { return ok(await sb.from('gb_entries').select('*').eq('gb_id', id).order('created_at')); },
      async setEntry(id, status) { ok(await sb.from('gb_entries').update({ status }).eq('id', id)); }
    },
    notifications: {
      async list() { return ok(await sb.from('notifications').select('id,kind,title,body,url,read_at,created_at').eq('user_id', me()).order('created_at', { ascending: false }).limit(100)); },
      async unread() { const { count } = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', me()).is('read_at', null); return count || 0; },
      async read(ids) { ok(await sb.rpc('notif_read', { p_ids: ids || null })); },
      async remove(id) { ok(await sb.from('notifications').delete().eq('id', id)); }
    },
    push: {
      async key() { return this._k ??= (await sb.from('settings').select('value').eq('key', 'vapid_public').maybeSingle()).data?.value || ''; },
      async register(s) { ok(await sb.rpc('push_register', { p_endpoint: s.endpoint, p_p256dh: s.keys.p256dh, p_auth: s.keys.auth, p_ua: navigator.userAgent.slice(0, 200) })); },
      async unregister(endpoint) { await sb.from('push_subscriptions').delete().eq('endpoint', endpoint); },
      async poke() { try { return await fn('push-dispatch'); } catch { return null; } }
    },
    settings: {
      async get(key) { const d = ok(await sb.from('settings').select('value').eq('key', key).maybeSingle()); return d?.value || ''; },
      async set(key, value) { ok(await sb.from('settings').upsert({ key, value })); }
    },
    customers: {
      async list() { return ok(await sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(5000)); }
    },
    notify: {
      async send(payload) { return fn('notify-launch', payload); },
      async history() { return ok(await sb.from('launch_notices').select('*').order('created_at', { ascending: false }).limit(50)); }
    }
  };
}

/* ===================== 데모 (이 브라우저에만 저장) ===================== */
function demoApi() {
  const K = k => 'mk.demo.' + k;
  const get = (k, d) => store.get(K(k), d);
  const set = (k, v) => store.set(K(k), v);
  const me = () => { if (!user) throw new Error('로그인이 필요합니다'); return user.id; };
  const mine = (k) => get(k, {})[me()] || [];
  const putMine = (k, v) => { const all = get(k, {}); all[me()] = v; set(k, all); };
  const wait = () => new Promise(r => setTimeout(r, 120));
  const now = () => new Date().toISOString();
  const isAdmin = () => user?.role === 'admin';
  const nextId = (arr, base = 0) => Math.max(base, ...arr.map(x => x.id)) + 1;
  const profiles = () => get('profiles', {});

  function notifyUsers(ids, n) {
    const all = get('ntf', []);
    let id = nextId(all);
    [...new Set(ids)].filter(Boolean).forEach(u => all.unshift({ id: id++, user_id: u, read_at: null, created_at: now(), ...n }));
    set('ntf', all.slice(0, 2000));
    if (user && ids.includes(user.id)) document.dispatchEvent(new CustomEvent('mk:demo-notify', { detail: n }));
  }
  const fans = (slug, cw) => {
    const out = new Set();
    Object.entries(get('fol', {})).forEach(([u, l]) => { if (l.some(f => f.maker_slug === slug)) out.add(u); });
    if (cw) Object.entries(get('favs', {})).forEach(([u, l]) => { if (l.some(f => f.i === cw)) out.add(u); });
    return out;
  };

  function seed(index) {
    if (get('seeded3', false)) return;
    const picks = (index?.newest || []).slice(0, 10);
    const prices = [189000, 145000, 220000, 98000, 165000, 132000];
    const prods = picks.slice(0, 6).map((p, k) => ({
      id: k + 1, cw_id: p.i, maker_slug: p.m, title: p.n, sculpt: p.sc, condition: 'new', seller_id: null, grade: null, photos: [],
      price: prices[k], stock: [2, 1, 3, 0, 1, 2][k], active: true,
      note: '데모 샘플 상품입니다. 실제 판매 상품이 아닙니다.', created_at: now()
    }));
    // 다른 회원이 올린 중고 2점 (같은 작품에 새제품·중고가 함께 있는 경우 포함)
    [[0, 150000, 'good'], [6, 88000, 'mint']].forEach(([k, price, grade], j) => {
      const p = picks[k]; if (!p) return;
      prods.push({ id: 7 + j, cw_id: p.i, maker_slug: p.m, title: p.n, sculpt: p.sc, condition: 'used', seller_id: 'demo-seller', grade, photos: [], price, stock: 1, active: true, note: '데모 중고 샘플. 박스·스티커 포함, 장착 3회.', created_at: now() });
    });
    set('products', prods);
    set('prices', {});
    set('settings', { bank_account: '데모은행 000-0000-0000 (예금주 Madekeycaps)', sale_fee_pct: '5' });
    const day = 864e5, t = Date.now();
    const g = (id, k, o) => { const p = picks[k] || picks[0]; return p && { id, maker_slug: p.m, title: p.n, cw_id: p.i, photos: [], description: '데모 공제입니다. 목표 인원이 모이면 할인가로 제작이 확정됩니다.', regular_price: 180000, gb_price: 135000, min_people: 5, max_qty: 30, per_user_max: 2, ship_eta: '오픈 후 약 6주', blind: false, status: 'recruiting', created_by: 'demo-maker', created_at: now(), ...o }; };
    set('gbs', [
      g(1, 7, { opens_at: new Date(t + 3 * day).toISOString(), closes_at: new Date(t + 10 * day).toISOString() }),
      g(2, 8, { blind: true, opens_at: new Date(t + 5 * day).toISOString(), closes_at: new Date(t + 12 * day).toISOString(), regular_price: 240000, gb_price: 190000, min_people: 3 }),
      g(3, 9, { status: 'success', opens_at: new Date(t - day).toISOString(), closes_at: new Date(t + 4 * day).toISOString(), regular_price: 160000, gb_price: 120000, min_people: 2 })
    ].filter(Boolean));
    set('gbe', [
      { id: 1, gb_id: 1, user_id: 'demo-fan1', qty: 1, amount: 135000, status: 'paid', created_at: now() },
      { id: 2, gb_id: 1, user_id: 'demo-fan2', qty: 2, amount: 270000, status: 'paid', created_at: now() },
      { id: 3, gb_id: 3, user_id: 'demo-fan1', qty: 1, amount: 120000, status: 'paid', created_at: now() },
      { id: 4, gb_id: 3, user_id: 'demo-fan2', qty: 1, amount: 120000, status: 'paid', created_at: now() },
      { id: 5, gb_id: 3, user_id: 'demo-fan3', qty: 1, amount: 120000, status: 'paid', created_at: now() }
    ]);
    set('seeded3', true);
  }

  // 공제 판정 (서버의 gb_tick 과 같은 규칙)
  function tick() {
    const gbs = get('gbs', []), es = get('gbe', []); const t = Date.now(); let changed = false;
    for (const g of gbs) {
      if (g.status === 'recruiting' && Date.parse(g.opens_at) <= t) {
        const ppl = new Set(es.filter(e => e.gb_id === g.id && ['paid', 'shipped', 'done'].includes(e.status)).map(e => e.user_id)).size;
        g.status = ppl >= g.min_people ? 'success' : 'failed'; changed = true;
        const ent = es.filter(e => e.gb_id === g.id && ['pending', 'paid'].includes(e.status));
        if (g.status === 'failed') { ent.forEach(e => { e.status = e.status === 'paid' ? 'refund_needed' : 'cancelled'; }); notifyUsers(ent.map(e => e.user_id), { kind: 'gb_result', title: '공제가 취소됐어요: ' + g.title, body: '입금하신 금액은 환불 계좌로 돌려드립니다.', url: '#/gb/' + g.id }); }
        else notifyUsers(ent.map(e => e.user_id), { kind: 'gb_result', title: '공제가 성사됐어요: ' + g.title, body: '목표 인원이 모여 제작이 확정됐어요.', url: '#/gb/' + g.id });
      } else if (g.status === 'success' && Date.parse(g.closes_at) <= t) { g.status = 'closed'; changed = true; }
    }
    if (changed) { set('gbs', gbs); set('gbe', es); }
  }
  function gbView(g) {
    const es = get('gbe', []).filter(e => e.gb_id === g.id); const t = Date.now();
    const hide = g.blind && t < Date.parse(g.opens_at) && !isAdmin() && g.created_by !== user?.id;
    const live = ['pending', 'paid', 'shipped', 'done'];
    return {
      ...g, title: hide ? '블라인드 공제' : g.title, cw_id: hide ? null : g.cw_id, photos: hide ? [] : g.photos,
      phase: g.status === 'recruiting' ? (t < Date.parse(g.opens_at) ? 'upcoming' : 'deciding') : g.status === 'success' ? (t < Date.parse(g.closes_at) ? 'open' : 'closed') : g.status,
      people: new Set(es.filter(e => ['paid', 'shipped', 'done'].includes(e.status)).map(e => e.user_id)).size,
      taken: es.filter(e => live.includes(e.status)).reduce((a, e) => a + e.qty, 0),
      my_qty: user ? es.filter(e => e.user_id === user.id && live.includes(e.status)).reduce((a, e) => a + e.qty, 0) : 0,
      mine: !!user && g.created_by === user.id
    };
  }

  return {
    mode: 'demo',
    async init(index) {
      seed(index);
      const s = get('session', null);
      if (s) { const p = profiles()[s.id] || {}; user = { ...s, profile: p, role: p.role || 'customer', maker_slug: p.maker_slug || '', phone: p.phone || '' }; }
      emit();
    },
    auth: {
      async _login(key, base, opts = {}) {
        await wait();
        const users = get('users', {});
        const id = users[key] || (users[key] = 'demo-' + uid6());
        set('users', users);
        const all = profiles();
        const cur = all[id] || { ...base, created_at: now(), marketing_opt_in: false, night_opt_in: false };
        if (opts.admin) cur.role = 'admin';
        if (opts.maker) { cur.role = cur.role === 'admin' ? 'admin' : 'maker'; cur.maker_slug = opts.maker; }
        cur.role ||= 'customer';
        all[id] = cur; set('profiles', all);
        set('session', { id, email: cur.email || '' });
        user = { id, email: cur.email || '', phone: cur.phone || '', role: cur.role, maker_slug: cur.maker_slug || '', profile: cur };
        emit();
      },
      async signIn(email, opts = {}) { await this._login(email, { email }, opts); return { sent: false }; },
      async phoneSend() { await wait(); return { sent: true, demo: '000000' }; },
      async phoneVerify(phone, token, opts = {}) {
        if (token !== '000000') throw new Error('Token has expired or is invalid');
        await this._login('p:' + phone, { email: '', phone }, opts);
      },
      async signOut() { set('session', null); user = null; emit(); }
    },
    profile: {
      async save(p) {
        const all = profiles();
        const cur = all[me()] || {};
        const opt = !!p.marketing_opt_in;
        all[me()] = { ...cur, name: p.name, phone: p.phone, marketing_opt_in: opt,
          marketing_opt_in_at: opt ? (cur.marketing_opt_in ? cur.marketing_opt_in_at : now()) : null,
          night_opt_in: !!p.night_opt_in };
        set('profiles', all); user.profile = all[me()]; user.phone = p.phone || ''; emit(); return user.profile;
      }
    },
    favorites: {
      async list() { return mine('favs'); },
      async add(it) { putMine('favs', [it, ...mine('favs').filter(f => f.i !== it.i)]); },
      async remove(id) { putMine('favs', mine('favs').filter(f => f.i !== id)); }
    },
    collection: {
      async list() { return mine('col'); },
      async add(it) { putMine('col', [...mine('col').filter(f => f.i !== it.i), { ...it, src: 'manual', at: now() }]); },
      async remove(id) { putMine('col', mine('col').filter(f => f.i !== id)); }
    },
    follows: {
      async list() { return mine('fol'); },
      async add(slug) { if (!mine('fol').some(f => f.maker_slug === slug)) putMine('fol', [...mine('fol'), { maker_slug: slug, last_seen_at: now(), auto: false }]); },
      async remove(slug) { putMine('fol', mine('fol').filter(f => f.maker_slug !== slug)); },
      async touch(slug) { putMine('fol', mine('fol').map(f => f.maker_slug === slug ? { ...f, last_seen_at: now() } : f)); },
      async counts() {
        const c = {}; Object.values(get('fol', {})).flat().forEach(f => { c[f.maker_slug] = (c[f.maker_slug] || 0) + 1; }); return c;
      }
    },
    products: {
      async list() { return get('products', []).filter(p => p.active); },
      async all() { return get('products', []); },
      async mine() { return get('products', []).filter(p => p.seller_id === me()); },
      async save(p) {
        const all = get('products', []);
        const row = { ...p, grade: p.condition === 'used' ? p.grade || 'good' : null };
        if (p.id) set('products', all.map(x => x.id === p.id ? { ...x, ...row } : x));
        else { const n = { ...row, id: nextId(all), seller_id: null, photos: [], created_at: now() }; set('products', [n, ...all]); this._notify(n); }
      },
      async create(p) {
        await wait();
        if (p.condition === 'new' && !(user.role === 'maker' && user.maker_slug === p.maker_slug) && !isAdmin()) throw new Error('maker only');
        if (!get('payout', {})[me()]) throw new Error('payout account required');
        const all = get('products', []);
        const n = { ...p, id: nextId(all), seller_id: me(), active: true, created_at: now(), grade: p.condition === 'used' ? p.grade : null };
        set('products', [n, ...all]); this._notify(n); return n;
      },
      _notify(n) {
        const ids = [...fans(n.maker_slug, n.cw_id)].filter(u => u !== n.seller_id);
        const fav = u => (get('favs', {})[u] || []).some(f => f.i === n.cw_id);
        ids.forEach(u => notifyUsers([u], { kind: 'listing', title: `[${n.condition === 'used' ? '중고' : '새제품'}] ${n.title}`, body: `${fav(u) ? '수집한 작품이 판매 등록됐어요' : '응원하는 작가의 새 판매'} · ${Number(n.price).toLocaleString('ko-KR')}원`, url: n.cw_id ? `#/item/${n.maker_slug}/${n.cw_id}` : `#/product/${n.id}` }));
      },
      async update(id, patch) {
        const all = get('products', []); const p = all.find(x => x.id === id);
        if (!p || (p.seller_id !== me() && !isAdmin())) throw new Error('permission');
        Object.assign(p, patch); set('products', all);
      },
      async remove(id) { set('products', get('products', []).filter(p => p.id !== id)); }
    },
    photos: {
      async upload(blob) {
        const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
        const key = 'demo/' + uid6(); const ph = get('photos', {}); ph[key] = data;
        try { localStorage.setItem(K('photos'), JSON.stringify(ph)); } catch { throw new Error('limit'); }
        return key;
      },
      url(path) { return PHOTO.test(path || '') ? (get('photos', {})[path] || '') : ''; }
    },
    payout: {
      async get() { return get('payout', {})[me()] || null; },
      async save(p) { const a = get('payout', {}); a[me()] = { ...p, user_id: me() }; set('payout', a); },
      async all() { return get('payout', {}); }
    },
    sales: {
      async mine() {
        const out = [];
        get('orders', []).forEach(o => (o.order_items || []).filter(i => i.seller_id === me()).forEach(i => {
          const show = ['paid', 'shipped', 'done'].includes(o.status) && ['waiting', 'shipped'].includes(i.ship_status);
          out.push({ order_id: o.id, product_id: i.product_id, cw_id: i.cw_id, maker_slug: i.maker_slug, title: i.title, price: i.price, qty: i.qty, condition: i.condition, order_status: o.status, ship_status: i.ship_status, tracking: i.tracking, created_at: o.created_at, buyer_name: show ? o.name : null, buyer_phone: show ? o.phone : null, buyer_address: show ? o.address : null, buyer_memo: show ? o.memo : null });
        }));
        return out;
      },
      _item(o, p, check) {
        const orders = get('orders', []); const ord = orders.find(x => x.id === o); const it = ord?.order_items.find(x => x.product_id === p);
        if (!it || !check(ord, it)) throw new Error('cannot update');
        return { orders, ord, it };
      },
      async ship(o, p, tracking) {
        if (String(tracking || '').trim().length < 4) throw new Error('tracking required');
        const { orders, ord, it } = this._item(o, p, (ord, it) => it.seller_id === me() && ['paid', 'shipped'].includes(ord.status) && ['waiting', 'shipped'].includes(it.ship_status));
        it.ship_status = 'shipped'; it.tracking = tracking.trim(); set('orders', orders);
        notifyUsers([ord.user_id], { kind: 'sale', title: '주문하신 상품이 발송됐어요', body: `송장 ${it.tracking} · 받으면 주문 내역에서 수령 확인을 눌러 주세요.`, url: '#/orders' });
      },
      async confirm(o, p) {
        const { orders, it } = this._item(o, p, (ord, it) => ord.user_id === me() && it.ship_status === 'shipped');
        it.ship_status = 'received'; set('orders', orders);
      },
      async settle(o, p) {
        const { orders, it } = this._item(o, p, (_o, it) => isAdmin() && it.ship_status === 'received');
        it.ship_status = 'settled'; set('orders', orders);
      }
    },
    prices: {
      async all() { return get('prices', {}); },
      async save(r) { const a = get('prices', {}); a[r.maker_slug] = r; set('prices', a); },
      async remove(slug) { const a = get('prices', {}); delete a[slug]; set('prices', a); }
    },
    orders: {
      async place(items, c) {
        await wait();
        const prods = get('products', []);
        const lines = items.map(it => {
          const p = prods.find(x => x.id === it.id);
          if (!p || !p.active) throw new Error('판매하지 않는 상품이 있습니다');
          if (p.seller_id && p.seller_id === me()) throw new Error('own listing');
          if (p.stock < it.qty) throw new Error(`재고가 부족합니다: ${p.title}`);
          return { p, qty: it.qty };
        });
        lines.forEach(l => { l.p.stock -= l.qty; });
        set('products', prods);
        const orders = get('orders', []);
        const id = nextId(orders, 1000);
        orders.unshift({ id, user_id: me(), status: 'pending', created_at: now(), ...c,
          total: lines.reduce((s, l) => s + l.p.price * l.qty, 0),
          order_items: lines.map(l => ({ product_id: l.p.id, cw_id: l.p.cw_id, maker_slug: l.p.maker_slug, title: l.p.title, price: l.p.price, qty: l.qty, seller_id: l.p.seller_id || null, condition: l.p.condition || 'new', ship_status: 'waiting', tracking: null })) });
        set('orders', orders);
        for (const l of lines) await this._follow(l.p.maker_slug);
        return id;
      },
      async _follow(slug) {
        const all = get('fol', {}); const f = all[me()] || [];
        if (!f.some(x => x.maker_slug === slug)) f.push({ maker_slug: slug, last_seen_at: now(), auto: true });
        all[me()] = f; set('fol', all);
      },
      async mine() { return get('orders', []).filter(o => o.user_id === me()); },
      async cancel(id) { await this._status(id, 'cancelled', true); },
      async all() { return get('orders', []); },
      async setStatus(id, status) { await this._status(id, status, false); },
      async _status(id, status, own) {
        const orders = get('orders', []); const o = orders.find(x => x.id === id);
        if (!o || (own && (o.user_id !== me() || o.status !== 'pending'))) throw new Error('변경할 수 없습니다');
        const prev = o.status; o.status = status; set('orders', orders);
        if (['paid', 'shipped', 'done'].includes(status) && ['pending', 'cancelled'].includes(prev)) {
          const all = get('col', {}); const col = all[o.user_id] || [];
          o.order_items.forEach(it => { if (it.cw_id && !col.some(c => c.i === it.cw_id)) col.push({ i: it.cw_id, m: it.maker_slug, n: it.title, src: 'purchase', at: now() }); });
          all[o.user_id] = col; set('col', all);
          o.order_items.filter(i => i.seller_id).forEach(i => notifyUsers([i.seller_id], { kind: 'sale', title: '판매한 상품의 입금이 확인됐어요', body: `${i.title} · 판매 관리에서 배송지를 확인하고 발송해 주세요.`, url: '#/sell' }));
        }
        if (status === 'cancelled' && prev !== 'cancelled') {
          const prods = get('products', []);
          o.order_items.forEach(it => { const p = prods.find(x => x.id === it.product_id); if (p) p.stock += it.qty; });
          set('products', prods);
        }
      }
    },
    custom: {
      async create(r) { const a = get('custom', []); a.unshift({ id: nextId(a), user_id: me(), email: user.email || user.phone, status: 'new', kind: 'custom', created_at: now(), ...r }); set('custom', a); },
      async mine() { return get('custom', []).filter(r => r.user_id === me()); },
      async inbox(slug) { return get('custom', []).filter(r => r.maker_slug === slug); },
      async makerStatus(id, status) { const a = get('custom', []); const r = a.find(x => x.id === id && x.maker_slug === user.maker_slug); if (!r) throw new Error('cannot update'); r.status = status; set('custom', a); },
      async all() { return get('custom', []); },
      async setStatus(id, status) { set('custom', get('custom', []).map(r => r.id === id ? { ...r, status } : r)); }
    },
    claims: {
      async create(slug, message) { const a = get('claims', []); if (a.filter(c => c.user_id === me() && c.status === 'pending').length >= 3) throw new Error('daily limit reached'); a.unshift({ id: nextId(a), user_id: me(), who: user.email || user.phone, maker_slug: slug, message, status: 'pending', created_at: now() }); set('claims', a); },
      async mine() { return get('claims', []).filter(c => c.user_id === me()); },
      async all() { return get('claims', []); },
      async decide(id, okay) {
        const a = get('claims', []); const c = a.find(x => x.id === id && x.status === 'pending'); if (!c || !isAdmin()) throw new Error('cannot update');
        c.status = okay ? 'approved' : 'rejected'; set('claims', a);
        if (okay) { const all = profiles(); const p = all[c.user_id] || {}; p.role = p.role === 'admin' ? 'admin' : 'maker'; p.maker_slug = c.maker_slug; all[c.user_id] = p; set('profiles', all); notifyUsers([c.user_id], { kind: 'system', title: '작가 계정이 승인됐어요', body: '이제 새제품 판매와 공제를 직접 등록할 수 있어요.', url: '#/sell' }); }
      }
    },
    gb: {
      async list() { tick(); return get('gbs', []).map(gbView); },
      async get(id) { tick(); const g = get('gbs', []).find(x => x.id === id); return g ? gbView(g) : null; },
      async raw(id) { const g = get('gbs', []).find(x => x.id === id); return g && (isAdmin() || g.created_by === user?.id) ? g : null; },
      async save(g) {
        await wait();
        const all = get('gbs', []);
        if (!isAdmin() && g.maker_slug !== user?.maker_slug) throw new Error('maker only');
        if (!isAdmin() && Date.parse(g.opens_at) < Date.now() + 12 * 36e5) throw new Error('opens too soon');
        if (g.id) {
          const cur = all.find(x => x.id === g.id);
          if (!cur || (!isAdmin() && cur.created_by !== me())) throw new Error('permission');
          if (!isAdmin() && get('gbe', []).some(e => e.gb_id === g.id && e.status !== 'cancelled')) throw new Error('has entries');
          Object.assign(cur, g); set('gbs', all); return cur;
        }
        const n = { ...g, id: nextId(all), status: 'recruiting', created_by: me(), created_at: now() };
        set('gbs', [...all, n]);
        notifyUsers([...fans(n.maker_slug, n.cw_id)].filter(u => u !== me()), { kind: 'groupbuy', title: '[공제 예정] ' + (n.blind ? '블라인드 공제' : n.title), body: `공제가 ${Number(n.gb_price).toLocaleString('ko-KR')}원 · 지금 사전 신청할 수 있어요`, url: '#/gb/' + n.id });
        return n;
      },
      async setStatus(id, status) {
        const all = get('gbs', []); const g = all.find(x => x.id === id); if (!g) throw new Error('cannot update');
        g.status = status; set('gbs', all);
        if (['failed', 'cancelled'].includes(status)) {
          const es = get('gbe', []); const ent = es.filter(e => e.gb_id === id && ['pending', 'paid'].includes(e.status));
          ent.forEach(e => { e.status = e.status === 'paid' ? 'refund_needed' : 'cancelled'; }); set('gbe', es);
          notifyUsers(ent.map(e => e.user_id), { kind: 'gb_result', title: '공제가 취소됐어요: ' + g.title, body: '입금하신 금액은 환불 계좌로 돌려드립니다.', url: '#/gb/' + id });
        }
      },
      async apply(id, f) {
        await wait(); tick();
        const g = get('gbs', []).find(x => x.id === id); const v = g && gbView(g);
        if (!v || !['upcoming', 'open'].includes(v.phase)) throw new Error('unavailable');
        if (f.qty < 1 || f.qty > g.per_user_max || v.my_qty + f.qty > g.per_user_max) throw new Error('per user limit');
        if (v.taken + f.qty > g.max_qty) throw new Error('out of stock');
        if (v.phase === 'upcoming' && String(f.refund || '').trim().length < 8) throw new Error('refund account required');
        const es = get('gbe', []); const e = { id: nextId(es), gb_id: id, user_id: me(), qty: f.qty, amount: g.gb_price * f.qty, status: 'pending', name: f.name, phone: f.phone, address: f.address, memo: f.memo, refund_account: f.refund, created_at: now() };
        set('gbe', [...es, e]); await this._follow(g.maker_slug); return e.id;
      },
      async _follow(slug) { const all = get('fol', {}); const f = all[me()] || []; if (!f.some(x => x.maker_slug === slug)) f.push({ maker_slug: slug, last_seen_at: now(), auto: true }); all[me()] = f; set('fol', all); },
      async myEntries() { return get('gbe', []).filter(e => e.user_id === me()).reverse(); },
      async cancelEntry(id) { const es = get('gbe', []); const e = es.find(x => x.id === id && x.user_id === me() && x.status === 'pending'); if (!e) throw new Error('cannot cancel'); e.status = 'cancelled'; set('gbe', es); },
      async entries(id) { return get('gbe', []).filter(e => e.gb_id === id); },
      async setEntry(id, status) {
        const es = get('gbe', []); const e = es.find(x => x.id === id); if (!e || !isAdmin()) throw new Error('permission');
        const prev = e.status; e.status = status; set('gbe', es);
        if (['shipped', 'done'].includes(status) && !['shipped', 'done'].includes(prev)) {
          const g = get('gbs', []).find(x => x.id === e.gb_id);
          if (g?.cw_id) { const all = get('col', {}); const col = all[e.user_id] || []; if (!col.some(c => c.i === g.cw_id)) col.push({ i: g.cw_id, m: g.maker_slug, n: g.title, src: 'purchase', at: now() }); all[e.user_id] = col; set('col', all); }
        }
      }
    },
    notifications: {
      async list() { return get('ntf', []).filter(n => n.user_id === me()).slice(0, 100); },
      async unread() { return get('ntf', []).filter(n => n.user_id === me() && !n.read_at).length; },
      async read(ids) { set('ntf', get('ntf', []).map(n => n.user_id === me() && !n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: now() } : n)); },
      async remove(id) { set('ntf', get('ntf', []).filter(n => !(n.id === id && n.user_id === me()))); }
    },
    push: {
      async key() { return ''; },
      async register() {},
      async unregister() {},
      async poke() { return null; }
    },
    settings: {
      async get(key) { return get('settings', {})[key] || ''; },
      async set(key, value) { const s = get('settings', {}); s[key] = value; set('settings', s); }
    },
    customers: {
      async list() { return Object.values(profiles()); }
    },
    notify: {
      async send(p) {
        await wait();
        const h = (new Date().getUTCHours() + 9) % 24, night = h >= 21 || h < 8;
        const t = Object.values(profiles()).filter(x => x.marketing_opt_in && x.phone && (!night || x.night_opt_in));
        if (p.dryRun) return { targets: t.length, night };
        const hist = get('notices', []);
        hist.unshift({ title: p.title, body: p.body, target_count: t.length, sent_count: 0, result: '데모 모드: 실제 발송하지 않음', created_at: now() });
        set('notices', hist);
        return { targets: t.length, sent: 0, night, demo: true };
      },
      async history() { return get('notices', []); }
    }
  };
}

export const api = LIVE ? liveApi() : demoApi();
const mask = p => String(p || '').replace(/^(\d{3})\d+(\d{4})$/, '$1-****-$2');
export const auth = {
  get user() { return user; },
  get isAdmin() { return user?.role === 'admin'; },
  get makerSlug() { return user?.maker_slug || ''; },
  get label() {
    if (!user) return '';
    return user.profile?.name || (user.email ? user.email.split('@')[0] : user.phone ? mask(user.phone) : '회원');
  },
  get contact() { return user?.email || mask(user?.phone); },
  onChange(f) { listeners.add(f); return () => listeners.delete(f); }
};
