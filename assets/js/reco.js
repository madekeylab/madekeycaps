// 취향 추천: 수집(즐겨찾기)·My Atlas·응원 작가·최근 본 작품·스타일 선택으로 취향 프로필을 만들고
// 아카이브 작품에 점수를 매겨 추천합니다. 모두 브라우저 안에서 계산합니다.
import { store, shuffle } from './util.js';

const VIEWS = 'mk.views', QUIZ = 'mk.quiz';

export function logView(it) {
  if (!it?.i) return;
  const v = store.get(VIEWS, []).filter(x => x.i !== it.i);
  v.unshift({ i: it.i, m: it.m, sc: it.sc, st: it.st || [] });
  store.set(VIEWS, v.slice(0, 60));
}
export const quiz = { get: () => store.get(QUIZ, []), set: v => store.set(QUIZ, v.slice(0, 5)) };

export function buildProfile({ favs = [], owned = [], follows = [] }) {
  const mk = {}, st = {}, sc = {};
  const add = (o, k, w) => { if (k != null) o[k] = (o[k] || 0) + w; };
  const feed = (it, w) => { add(mk, it.m, w); add(sc, it.m + '|' + it.sc, w * 0.6); (it.st || []).forEach(g => add(st, g, w)); };
  owned.forEach(it => feed(it, 3));
  favs.forEach(it => feed(it, 2));
  store.get(VIEWS, []).forEach((it, k) => feed(it, k < 15 ? 0.7 : 0.35));
  follows.forEach(f => add(mk, f.maker_slug, 2));
  quiz.get().forEach(g => add(st, g, 8));
  const size = Object.keys(mk).length + Object.keys(st).length;
  return { mk, st, sc, size };
}

const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);

// candidates: [{i,n,sc,m,st,nw}], exclude: Set of ids
export function recommend(profile, candidates, { exclude = new Set(), limit = 24, makerName = s => s, styleName = g => g } = {}) {
  const mkMax = Math.max(1, ...Object.values(profile.mk));
  const stMax = Math.max(1, ...Object.values(profile.st));
  const scored = [];
  const seen = new Set();
  for (const c of candidates) {
    if (!c?.i || exclude.has(c.i) || seen.has(c.i)) continue;
    seen.add(c.i);
    const m = (profile.mk[c.m] || 0) / mkMax;
    const s = (c.st || []).reduce((a, g) => a + (profile.st[g] || 0), 0) / stMax;
    const scu = (profile.sc[c.m + '|' + c.sc] || 0) / mkMax;
    const score = m * 0.8 + Math.min(s, 1.6) * 1.5 + scu * 0.4 + (c.nw ? 0.25 : 0) + Math.random() * 0.15;
    let why = '';
    const bestSt = (c.st || []).filter(g => profile.st[g]).sort((a, b) => profile.st[b] - profile.st[a])[0];
    if (m >= 0.5 && m * 0.8 >= s * 1.5) why = `${makerName(c.m)} 작품을 좋아하셔서`;
    else if (bestSt != null) why = `'${styleName(bestSt)}' 스타일 취향`;
    else if (m > 0) why = `${makerName(c.m)} 작가 관심`;
    else if (c.nw) why = '새로 나온 작품';
    scored.push({ ...c, score, why });
  }
  scored.sort((a, b) => b.score - a.score);
  const per = {}, out = [];
  for (const c of scored) { // 작가당 3점까지만 — 다양하게
    if ((per[c.m] = (per[c.m] || 0) + 1) > 3) continue;
    out.push(c); if (out.length >= limit) break;
  }
  return out;
}

export const topMakers = (p, n = 3) => top(p.mk).slice(0, n).map(([k]) => k);
export const topStyles = (p, n = 3) => top(p.st).slice(0, n).map(([k]) => +k);
export { shuffle };
