// 데이터 계층: Supabase(실서버) 또는 데모(이 브라우저 localStorage) 중 하나로 동작
// 화면 코드는 이 파일의 api 만 사용하므로, config.js 에 키를 넣으면 코드 수정 없이 실서버로 전환됩니다.
import { store, uid6 } from './util.js';

const CFG = window.MK_CONFIG || {};
const LIVE = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(CFG.supabaseUrl || '') && !!CFG.supabaseAnonKey;
const listeners = new Set();
let user = null; // {id, email, role, profile}

function emit() { listeners.forEach(f => { try { f(user); } catch (e) { console.error(e); } }); }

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

  async function loadUser(session) {
    if (!session?.user) { user = null; return emit(); }
    const { data: profile } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    user = { id: session.user.id, email: session.user.email, role: profile?.role || 'customer', profile: profile || {} };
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
      async signOut() { await sb.auth.signOut(); user = null; emit(); }
    },
    profile: {
      async save(p) {
        const row = { name: p.name || null, phone: p.phone || null, marketing_opt_in: !!p.marketing_opt_in, night_opt_in: !!p.night_opt_in };
        const data = ok(await sb.from('profiles').update(row).eq('id', me()).select().single());
        user.profile = data; emit(); return data;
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
    products: {
      async list() { await ready; return ok(await sb.from('products').select('*').order('created_at', { ascending: false })); },
      async save(p) {
        const row = { cw_id: p.cw_id || null, maker_slug: p.maker_slug, title: p.title, sculpt: p.sculpt || null, price: p.price, stock: p.stock, active: !!p.active, note: p.note || null };
        return p.id ? ok(await sb.from('products').update(row).eq('id', p.id)) : ok(await sb.from('products').insert(row));
      },
      async remove(id) { ok(await sb.from('products').delete().eq('id', id)); }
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
      async create(r) { ok(await sb.from('custom_requests').insert({ user_id: me(), maker_slug: r.maker_slug, message: r.message, budget: r.budget || null })); },
      async mine() { return ok(await sb.from('custom_requests').select('*').eq('user_id', me()).order('created_at', { ascending: false })); },
      async all() { return ok(await sb.from('custom_requests').select('*').order('created_at', { ascending: false }).limit(500)); },
      async setStatus(id, status) { ok(await sb.from('custom_requests').update({ status }).eq('id', id)); }
    },
    settings: {
      async get(key) { const d = ok(await sb.from('settings').select('value').eq('key', key).maybeSingle()); return d?.value || ''; },
      async set(key, value) { ok(await sb.from('settings').upsert({ key, value })); }
    },
    customers: {
      async list() { return ok(await sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(5000)); }
    },
    notify: {
      async send(payload) {
        const { data: { session } } = await sb.auth.getSession();
        const r = await fetch(`${CFG.supabaseUrl}/functions/v1/notify-launch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}`, apikey: CFG.supabaseAnonKey },
          body: JSON.stringify(payload)
        });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || '발송 실패');
        return out;
      },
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

  function seedProducts(index) {
    if (get('seeded', false)) return;
    const picks = (index?.newest || []).slice(0, 6);
    const prices = [189000, 145000, 220000, 98000, 165000, 132000];
    set('products', picks.map((p, k) => ({
      id: k + 1, cw_id: p.i, maker_slug: p.m, title: p.n, sculpt: p.sc,
      price: prices[k], stock: [2, 1, 3, 0, 1, 2][k], active: true,
      note: '데모 샘플 상품입니다. 실제 판매 상품이 아닙니다.', created_at: new Date().toISOString()
    })));
    set('prices', {});
    set('settings', { bank_account: '데모은행 000-0000-0000 (예금주 Madekeycaps)' });
    set('seeded', true);
  }

  return {
    mode: 'demo',
    async init(index) {
      seedProducts(index);
      const s = get('session', null);
      if (s) { const p = (get('profiles', {}))[s.id] || {}; user = { ...s, profile: p, role: p.role || 'customer' }; }
      emit();
    },
    auth: {
      async signIn(email, opts = {}) {
        await wait();
        const users = get('users', {});
        const id = users[email] || (users[email] = 'demo-' + uid6());
        set('users', users);
        const profiles = get('profiles', {});
        profiles[id] = { ...(profiles[id] || { email, created_at: new Date().toISOString(), marketing_opt_in: false, night_opt_in: false }), role: opts.admin ? 'admin' : (profiles[id]?.role || 'customer') };
        set('profiles', profiles);
        set('session', { id, email });
        user = { id, email, role: profiles[id].role, profile: profiles[id] };
        emit();
        return { sent: false };
      },
      async signOut() { set('session', null); user = null; emit(); }
    },
    profile: {
      async save(p) {
        const profiles = get('profiles', {});
        const cur = profiles[me()] || {};
        const opt = !!p.marketing_opt_in;
        profiles[me()] = { ...cur, name: p.name, phone: p.phone, marketing_opt_in: opt,
          marketing_opt_in_at: opt ? (cur.marketing_opt_in ? cur.marketing_opt_in_at : new Date().toISOString()) : null,
          night_opt_in: opt && !!p.night_opt_in };
        set('profiles', profiles); user.profile = profiles[me()]; emit(); return user.profile;
      }
    },
    favorites: {
      async list() { return mine('favs'); },
      async add(it) { putMine('favs', [it, ...mine('favs').filter(f => f.i !== it.i)]); },
      async remove(id) { putMine('favs', mine('favs').filter(f => f.i !== id)); }
    },
    collection: {
      async list() { return mine('col'); },
      async add(it) { putMine('col', [...mine('col').filter(f => f.i !== it.i), { ...it, src: 'manual', at: new Date().toISOString() }]); },
      async remove(id) { putMine('col', mine('col').filter(f => f.i !== id)); }
    },
    follows: {
      async list() { return mine('fol'); },
      async add(slug) { if (!mine('fol').some(f => f.maker_slug === slug)) putMine('fol', [...mine('fol'), { maker_slug: slug, last_seen_at: new Date().toISOString(), auto: false }]); },
      async remove(slug) { putMine('fol', mine('fol').filter(f => f.maker_slug !== slug)); },
      async touch(slug) { putMine('fol', mine('fol').map(f => f.maker_slug === slug ? { ...f, last_seen_at: new Date().toISOString() } : f)); },
      async counts() {
        const c = {}; Object.values(get('fol', {})).flat().forEach(f => { c[f.maker_slug] = (c[f.maker_slug] || 0) + 1; }); return c;
      }
    },
    products: {
      async list() { return get('products', []).filter(p => p.active || user?.role === 'admin'); },
      async save(p) {
        const all = get('products', []);
        if (p.id) set('products', all.map(x => x.id === p.id ? { ...x, ...p } : x));
        else set('products', [{ ...p, id: Math.max(0, ...all.map(x => x.id)) + 1, created_at: new Date().toISOString() }, ...all]);
      },
      async remove(id) { set('products', get('products', []).filter(p => p.id !== id)); }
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
          if (p.stock < it.qty) throw new Error(`재고가 부족합니다: ${p.title}`);
          return { p, qty: it.qty };
        });
        lines.forEach(l => { l.p.stock -= l.qty; });
        set('products', prods);
        const orders = get('orders', []);
        const id = Math.max(1000, ...orders.map(o => o.id)) + 1;
        orders.unshift({ id, user_id: me(), status: 'pending', created_at: new Date().toISOString(), ...c,
          total: lines.reduce((s, l) => s + l.p.price * l.qty, 0),
          order_items: lines.map(l => ({ product_id: l.p.id, cw_id: l.p.cw_id, maker_slug: l.p.maker_slug, title: l.p.title, price: l.p.price, qty: l.qty })) });
        set('orders', orders);
        for (const l of lines) await this._follow(l.p.maker_slug);
        return id;
      },
      async _follow(slug) {
        const all = get('fol', {}); const f = all[me()] || [];
        if (!f.some(x => x.maker_slug === slug)) f.push({ maker_slug: slug, last_seen_at: new Date().toISOString(), auto: true });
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
          o.order_items.forEach(it => { if (it.cw_id && !col.some(c => c.i === it.cw_id)) col.push({ i: it.cw_id, m: it.maker_slug, n: it.title, src: 'purchase', at: new Date().toISOString() }); });
          all[o.user_id] = col; set('col', all);
        }
        if (status === 'cancelled' && prev !== 'cancelled') {
          const prods = get('products', []);
          o.order_items.forEach(it => { const p = prods.find(x => x.id === it.product_id); if (p) p.stock += it.qty; });
          set('products', prods);
        }
      }
    },
    custom: {
      async create(r) { const a = get('custom', []); a.unshift({ id: a.length + 1, user_id: me(), email: user.email, status: 'new', created_at: new Date().toISOString(), ...r }); set('custom', a); },
      async mine() { return get('custom', []).filter(r => r.user_id === me()); },
      async all() { return get('custom', []); },
      async setStatus(id, status) { set('custom', get('custom', []).map(r => r.id === id ? { ...r, status } : r)); }
    },
    settings: {
      async get(key) { return get('settings', {})[key] || ''; },
      async set(key, value) { const s = get('settings', {}); s[key] = value; set('settings', s); }
    },
    customers: {
      async list() { return Object.values(get('profiles', {})); }
    },
    notify: {
      async send(p) {
        await wait();
        const h = (new Date().getUTCHours() + 9) % 24, night = h >= 21 || h < 8;
        const t = Object.values(get('profiles', {})).filter(x => x.marketing_opt_in && x.phone && (!night || x.night_opt_in));
        if (p.dryRun) return { targets: t.length, night };
        const hist = get('notices', []);
        hist.unshift({ title: p.title, body: p.body, target_count: t.length, sent_count: 0, result: '데모 모드: 실제 발송하지 않음', created_at: new Date().toISOString() });
        set('notices', hist);
        return { targets: t.length, sent: 0, night, demo: true };
      },
      async history() { return get('notices', []); }
    }
  };
}

export const api = LIVE ? liveApi() : demoApi();
export const auth = {
  get user() { return user; },
  get isAdmin() { return user?.role === 'admin'; },
  onChange(f) { listeners.add(f); return () => listeners.delete(f); }
};
