'use strict';
// 예산 계획: 묶음 예산(생활비·여가·쇼핑), 여가 세부 항목, 쇼핑 이월, 비상금 목표, 월말 요약
// 금액과 규칙은 코드에 두지 않고 설정(S.settings.plan)에만 저장한다. 거래에는 직접 고른 세부 항목 sub만 더한다.
/* 형식: { from: 'YYYY-MM', groups: [{ id, n, cats, kw, carry, b, items: [{ n, b, cats, kw, wkend, buf, def, refund }] }], outs: [{ n, cats, kw, accts }], goal: { acct, amt }, pays: [{ id, n, day, items: [{ id, n, kind, acct, amt, cat, opt }] }] }
   pays 월급날 할 일 · kind: in 그 카테고리 입금이 있으면 끝 / cover 그날 계좌에 낼 돈이 있으면 끝 / move 그 계좌로 옮기면 끝 / reach 잔액이 목표에 닿으면 끝 / 없으면 직접 체크 · opt 선택
   carry 남은 금액 이월 · wkend 토·일에 쓴 이 카테고리 · buf 여유(다른 항목이 넘칠 때) · def 규칙에 안 걸리면 여기 · refund 연결 안 한 이 수입 카테고리를 뺌 */
const strs = v => (Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 40)).slice(0, 30);
const won0 = v => Math.max(0, Math.round(+v || 0));
function cleanPlan(p) {
  if (!p || typeof p !== 'object' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(p.from || '') || !Array.isArray(p.groups)) return null;
  const rule = x => ({ n: String(x.n ?? '').trim().slice(0, 20), cats: strs(x.cats), kw: strs(x.kw) });
  const groups = p.groups.filter(g => g && g.id && g.n).slice(0, 8).map(g => ({ ...rule(g), id: String(g.id).slice(0, 20), b: won0(g.b), ...(g.carry ? { carry: 1 } : {}),
    items: (Array.isArray(g.items) ? g.items : []).filter(x => x && x.n).slice(0, 20).map(x => ({ ...rule(x), b: won0(x.b), wkend: strs(x.wkend), refund: strs(x.refund), ...(x.buf ? { buf: 1 } : {}), ...(x.def ? { def: 1 } : {}) })) }));
  if (!groups.length) return null;
  return { from: p.from, groups, outs: (Array.isArray(p.outs) ? p.outs : []).filter(x => x && x.n).slice(0, 20).map(x => ({ ...rule(x), accts: strs(x.accts) })),
    goal: p.goal && p.goal.acct && +p.goal.amt > 0 ? { acct: String(p.goal.acct), amt: won0(p.goal.amt) } : null,
    pays: (Array.isArray(p.pays) ? p.pays : []).filter(x => x && x.id && x.n && +x.day >= 1 && +x.day <= 31).slice(0, 6).map(x => ({ id: String(x.id).slice(0, 20), n: String(x.n).slice(0, 20), day: Math.round(+x.day),
      items: (Array.isArray(x.items) ? x.items : []).filter(i => i && i.id && i.n).slice(0, 10).map(i => ({ id: String(i.id).slice(0, 20), n: String(i.n).slice(0, 40), kind: ['in', 'cover', 'move', 'reach'].includes(i.kind) ? i.kind : '', acct: String(i.acct || ''), amt: won0(i.amt), cat: String(i.cat || ''), ...(i.opt ? { opt: 1 } : {}) })) })) };
}
const planGet = () => MEMO.plan ??= (cleanPlan(S?.settings?.plan) || false);
const planOn = (m = ym(TODAY())) => { const p = planGet(); return p && m >= p.from ? p : null; };
const gBud = g => g.items.length ? g.items.reduce((x, y) => x + y.b, 0) : g.b;
const isWkend = d => { const w = new Date(d + 'T00:00').getDay(); return w === 0 || w === 6; };
const hasKw = (x, memo) => x.kw.some(k => memo.includes(k.toLowerCase()));
// 세부 항목을 고르는 묶음 (그 카테고리를 쓰고, 기본 항목이 있는 묶음)
const subGroup = cat => { const p = planGet(); return p && cat ? p.groups.find(g => g.cats.includes(cat) && g.items.some(i => i.def)) || null : null; };
const subAuto = (g, memo) => { const t = String(memo || '').toLowerCase(); return (g.items.find(i => hasKw(i, t)) || g.items.find(i => i.def)).n; };
// 지출 한 건이 어느 묶음·항목인지: { g, i } 또는 예산 밖 { out }
function planOf(r, p = planGet()) {
  const t = String(r.memo || '').toLowerCase(), cat = r.cat || '';
  const o = p.outs.find(x => x.accts.includes(r.acct) || hasKw(x, t) || x.cats.includes(cat)); if (o) return { out: o.n };
  const k = p.groups.find(g => hasKw(g, t)); if (k) return { g: k.id, i: '' }; // 메모로 정한 묶음 (예: 프로틴 → 쇼핑)
  if (isWkend(r.date)) for (const g of p.groups) { const i = g.items.find(x => x.wkend.includes(cat)); if (i) return { g: g.id, i: i.n }; }
  for (const g of p.groups) { const xs = g.items.filter(x => x.cats.includes(cat)), i = xs.find(x => hasKw(x, t)) || xs.find(x => !x.kw.length); if (i) return { g: g.id, i: i.n }; }
  const g = p.groups.find(x => x.cats.includes(cat)); if (!g) return { out: cat || '미분류' };
  if (!g.items.length) return { g: g.id, i: '' };
  return { g: g.id, i: g.items.some(x => x.n === r.sub) ? r.sub : g.items.some(x => x.def) ? subAuto(g, r.memo) : '' };
}
// 한 달 사용액 (이월은 빼고): { 묶음: { v, items } }, 예산 밖, 오늘 쓴 돈
function planUse(m) {
  return MEMO['pu' + m] ??= (() => {
    const p = planGet(), am = archOf(m), T = TODAY(), [s, e] = mRange(m), o = { g: {}, outs: {}, today: {}, arch: !!am };
    for (const g of p.groups) { o.g[g.id] = { v: 0, items: Object.fromEntries(g.items.map(i => [i.n, 0])) }; o.today[g.id] = 0; }
    if (am) { for (const [k, v] of Object.entries(am.plan || {})) if (o.g[k]) o.g[k].v = +v || 0; return o; } // 월 마감으로 요약만 남은 달
    const back = {};
    for (const r of led()) {
      if (r.date > e || r.date > T) break;
      if (r.date < s || r.date < S.settings.start || !inStats(A(r.acct))) continue;
      if (r.type === 'in' && !isLinkedIn(r)) { for (const g of p.groups) for (const i of g.items) if (i.refund.includes(r.cat)) back[g.id + '|' + i.n] = (back[g.id + '|' + i.n] || 0) + r.amt; continue; }
      if (r.type !== 'out') continue;
      const v = netOut(r); if (!v) continue;
      const w = planOf(r, p);
      if (w.out) { o.outs[w.out] = (o.outs[w.out] || 0) + v; continue; }
      o.g[w.g].v += v; if (w.i) o.g[w.g].items[w.i] += v; if (r.date === T) o.today[w.g] += v;
    }
    for (const [k, v] of Object.entries(back)) { const [g, i] = k.split('|'), x = o.g[g], c = Math.min(v, x.items[i]); x.items[i] -= c; x.v -= c; } // 나눠 낸 돈을 받은 만큼 (쓴 돈보다 많이 빼지는 않음)
    return o;
  })();
}
const lvOf = (v, b) => v > b ? 'over' : b > 0 && v >= b * .8 ? 'warn' : '';
function planInfo(m) {
  const p = planGet(), T = TODAY(), cm = ym(T), u = planUse(m), carry = {};
  for (const g of p.groups) if (g.carry) { let c = 0; for (let x = p.from, n = 0; x < m && n < 600; x = addM(x, 1), n++) c += gBud(g) - planUse(x).g[g.id].v; carry[g.id] = c; }
  const groups = p.groups.map(g => {
    const x = u.g[g.id], b = gBud(g), av = b + (carry[g.id] || 0);
    const over = g.items.reduce((s, i) => s + (i.buf ? 0 : Math.max(0, x.items[i.n] - i.b)), 0);
    return { g, b, av, carry: carry[g.id] || 0, v: x.v, rest: av - x.v, lv: lvOf(x.v, av), items: g.items.map(i => { const v = i.buf ? over : x.items[i.n]; return { ...i, v, lv: lvOf(v, i.b) }; }) };
  });
  const B = groups.reduce((s, x) => s + x.b, 0), spent = groups.reduce((s, x) => s + x.v, 0);
  // 하루 금액: 이월 묶음(쇼핑)과 여유는 빼고, 남은 날로 나눔
  const day = groups.filter(x => !x.g.carry), core = day.reduce((s, x) => s + x.b - x.items.reduce((q, i) => q + (i.buf ? i.b : 0), 0), 0);
  const dv = day.reduce((s, x) => s + x.v, 0), today = m === cm ? day.reduce((s, x) => s + u.today[x.g.id], 0) : 0;
  const left = m < cm ? 0 : m > cm ? lastDay(m) : lastDay(m) - +T.slice(8) + 1;
  const daily = left ? Math.max(0, Math.floor((core - (dv - today)) / left)) : 0;
  return { p, m, groups, B, spent, rest: B - spent, left, daily, today, can: daily - today, outs: Object.entries(u.outs).sort((a, b) => b[1] - a[1]), arch: u.arch };
}
// 여윳돈 = 수입 − 전체 지출 − 저축(적금·예금·투자·비상금·외화로 옮긴 순금액)
function planSum(m) {
  return MEMO['ps' + m] ??= (() => {
    const p = planGet(), st = mstats(m), am = archOf(m), [s, e] = mRange(m), T = TODAY(); let save = 0;
    if (am) save = +am.save || 0;
    else {
      const set = new Set(S.accounts.filter(a => ['saving', 'deposit', 'invest', 'foreign'].includes(a.type) || a.id === p.goal?.acct).map(a => a.id));
      for (const r of led()) {
        if (r.date > e || r.date > T) break; if (r.date < s || r.date < S.settings.start || r.type === 'adj') continue;
        if (r.cur) { if (!set.has(r.acct) && r.type !== 'move') save += (r.type === 'fx' ? r.side !== 'sell' : r.type === 'in') ? r.amt : -r.amt; continue; } // 지갑 속 외화도 저축으로 봄: 사면 +, 팔거나 쓰면 −
        if (r.type !== 'move' && !inStats(A(r.acct))) continue;
        if (set.has(r.acct)) save += r.type === 'in' ? r.amt : -r.amt;
        if (r.type === 'move' && set.has(r.to)) save += r.amt;
      }
    }
    return { inc: st.inc, exp: st.exp, save, free: st.inc - st.exp - save };
  })();
}
// 적금·예금 계좌로 옮긴 순금액 (투자·비상금은 빼고)
function depSum(s, e) {
  const T = TODAY(), is = id => { const a = A(id); return !!a && isTerm(a); }; let v = 0;
  for (const r of led()) { if (r.date > e || r.date > T) break; if (r.date < s || r.date < S.settings.start || r.type !== 'move' || r.cur) continue; v += (is(r.to) ? r.amt : 0) - (is(r.acct) ? r.amt : 0); }
  return Math.max(0, v);
}
const depMon = m => archOf(m) ? +archOf(m).dep || 0 : depSum(...mRange(m));
// 비상금에서 꺼내 쓴 순금액 (그 기간에 다시 채운 만큼은 뺌, 채운 게 더 많으면 0)
const emgId = () => { const g = planGet()?.goal?.acct; return g && A(g) ? g : S.accounts.find(a => /비상금/.test(a.name))?.id || ''; };
function emgSum(s, e) {
  const T = TODAY(), id = emgId(); let v = 0; if (!id) return 0;
  for (const r of led()) { if (r.date > e || r.date > T) break; if (r.date < s || r.date < S.settings.start || r.type !== 'move' || r.cur) continue; v += (r.acct === id ? r.amt : 0) - (r.to === id ? r.amt : 0); }
  return Math.max(0, v);
}
const emgMon = m => archOf(m) ? +archOf(m).emg || 0 : emgSum(...mRange(m));
const planArch = m => ({ dep: depMon(m), emg: emgMon(m), ...planArch0(m) });
const planArch0 = m => planOn(m) ? { plan: Object.fromEntries(Object.entries(planUse(m).g).map(([k, x]) => [k, x.v])), save: planSum(m).save } : {}; // 월 마감 때 함께 남길 요약

/* ---------- 화면 ---------- */
const lvTag = lv => lv ? `<em class="lv ${lv}">${lv === 'over' ? '초과' : '주의'}</em>` : '';
const restT = v => v < 0 ? `<b class="neg">${fmt(-v)}원 초과</b>` : `<b>${fmt(v)}원 남음</b>`;
function planHero(I) {
  const over = I.rest < 0, cur = I.m === ym(TODAY());
  return `<div class="card hero"><div class="l">${cur ? '오늘 쓸 수 있는 돈' : `${mShort(I.m)} 하루 금액`}</div>
    <div class="big ${cur && I.can < 0 ? 'neg' : ''}">${won(cur ? Math.max(0, I.can) : I.daily)}</div>
    ${cur && I.can < 0 ? `<div class="hs neg">오늘 하루 몫보다 ${fmt(-I.can)}원 더 썼어요</div>` : '<div class="hs">쇼핑과 여유 예산은 빼고 계산해요</div>'}
    ${pbar(I.B ? I.spent / I.B * 100 : 0, lvOf(I.spent, I.B))}
    <div class="meta"><span>${mShort(I.m)} 예산 ${over ? `<b>${fmt(-I.rest)}원 초과</b>` : `<b>${fmt(I.rest)}원</b> 남음`} <span>/ ${man(I.B)}원</span></span><span>${I.left ? I.left + '일 남음' : '끝난 달'}</span></div></div>`;
}
function planCard(I, page) {
  const rows = I.groups.map(x => {
    const k = 'pg:' + x.g.id, open = U.open[k];
    const items = open ? `<div class="ptb"><div class="ph"><span>항목</span><span>예산</span><span>사용</span><span>남음</span></div>${(x.items.length ? x.items : [{ n: x.g.n, b: x.b, v: x.v, lv: x.lv, solo: 1 }]).map(i => `<button class="pr ${i.lv}"${at('planEdit', { g: x.g.id, i: i.solo ? '' : i.n })}><span>${esc(i.n)}${lvTag(i.lv)}</span><span>${fmt(i.b)}</span><span>${fmt(i.v)}</span><span class="${(i.solo ? x.rest : i.b - i.v) < 0 ? 'neg' : ''}">${fmt(i.solo ? x.rest : i.b - i.v)}</span></button>`).join('')}
      ${x.g.carry ? `<div class="pn">지난달까지 이월 <b class="${x.carry < 0 ? 'neg' : ''}">${sgn(x.carry)}원</b> · 이번 달 쓸 수 있는 돈 <b>${fmt(x.av)}원</b></div>` : ''}${x.items.some(i => i.buf) ? '<div class="pn">여유의 사용액은 다른 항목이 예산을 넘은 금액이에요</div>' : ''}<div class="pn">항목을 누르면 예산을 바꿀 수 있어요</div></div>` : '';
    return `<button class="pg"${at('planOpen', { k })} aria-expanded="${!!open}"><span class="pg1"><b>${esc(x.g.n)}</b>${lvTag(x.lv)}<span class="pgr">${restT(x.rest)}</span></span>${pbar(x.av > 0 ? x.v / x.av * 100 : x.v ? 100 : 0, x.lv)}<span class="pg2"><span>${fmt(x.v)} / ${fmt(x.av)}원${x.carry ? ` (이월 ${sgn(x.carry)})` : ''}</span><span>${open ? '접기' : '자세히'}</span></span></button>${items}`;
  }).join('');
  return `<div class="card plan"><div class="ct">${mShort(I.m)} ${page ? '예산' : '남은 예산'}${page ? '' : `<button class="r lnk"${at('planPage')}>예산 화면</button>`}</div>${!page && I.m > ym(TODAY()) ? `<div class="pn soon">${mShort(I.m)} 1일부터 적용돼요</div>` : ''}${rows}</div>`;
}
// 자주 쓰는 3가지: 최근 60일 기록이 많은 예산 항목을 골라 이번 달에 몇 % 썼는지 (여가처럼 세부 항목을 고르는 묶음은 통째로)
function ringCard() {
  const p = planGet(); if (!p) return '';
  const T = TODAY(), m = ym(T), I = planInfo(m), from = addD(T, -60), n = {}, c = [];
  for (const g of I.groups) {
    const whole = !g.g.items.length || g.g.items.some(i => i.def);
    if (whole) c.push({ k: g.g.id + '|', n: g.g.n, cat: g.g.cats[0], v: g.v, b: g.av });
    else for (const i of g.items) if (!i.buf && i.cats.length) c.push({ k: g.g.id + '|' + i.n, n: i.n.split('·')[0], cat: i.cats[0], v: i.v, b: i.b });
  }
  for (const r of S.tx) if (r.type === 'out' && r.date >= from && r.date <= T) { const w = planOf(r, p); if (w.out) continue; const k = c.some(x => x.k === w.g + '|') ? w.g + '|' : w.g + '|' + w.i; n[k] = (n[k] || 0) + 1; }
  const xs = c.sort((a, b) => (n[b.k] || 0) - (n[a.k] || 0)).slice(0, 3); if (!xs.length) return '';
  const C = 2 * Math.PI * 30, ring = x => {
    const q = x.b > 0 ? Math.round(x.v / x.b * 100) : x.v ? 100 : 0, lv = lvOf(x.v, x.b), col = lv === 'over' ? 'var(--over)' : lv === 'warn' ? 'var(--amber)' : catIcon(x.cat, 'exp').c;
    return `<button class="rg"${at('goList', { cat: x.cat })} aria-label="${esc(x.n)} 예산의 ${q}% 사용"><span class="rgw"><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" fill="none" stroke="var(--track)" stroke-width="7"/>${q > 0 ? `<circle cx="36" cy="36" r="30" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${(Math.min(100, q) / 100 * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 36 36)"/>` : ''}</svg><b class="${lv === 'over' ? 'neg' : ''}">${q}%</b></span><span class="rn">${esc(x.n)}</span><small>${man(x.v)} / ${man(x.b)}</small></button>`; };
  return `<div class="card"><div class="ct">자주 쓰는 곳<span class="r">${planOn(m) ? `${mShort(m)} 예산 사용률` : `${mShort(m)} · 새 예산 기준`}</span></div><div class="rgs">${xs.map(ring).join('')}</div></div>`;
}
function goalCard() {
  const g = planGet()?.goal, a = g && A(g.acct); if (!a) return '';
  const v = Math.round(valueAt(a, TODAY())), p = Math.floor(v / g.amt * 100), lack = g.amt - v;
  return `<div class="card"><div class="ct">비상금<span class="r">${esc(a.name)}</span></div><div class="gl"><b>${p}%</b><span>${fmt(v)} / ${fmt(g.amt)}원</span></div>${pbar(p, p < 50 ? 'warn' : '')}
    <div class="pn">${lack > 0 ? `목표까지 <b>${fmt(lack)}원</b> 부족해요` : '목표를 채웠어요'}</div></div>`;
}
function planSumCard(m) {
  const I = planInfo(m), s = planSum(m), done = m < ym(TODAY());
  return `<div class="card"><div class="ct">${mShort(m)} 요약<span class="r">${done ? '확정' : '오늘까지'}</span></div>
    ${I.groups.map(x => kvRow(`${esc(x.g.n)} 예산`, x.rest < 0 ? `${fmt(-x.rest)}원 초과` : `${fmt(x.rest)}원 남음`, x.rest < 0 ? 'neg' : 'pos')).join('')}
    ${kvRow('수입', fmt(s.inc) + '원')}${kvRow('전체 지출', '-' + fmt(s.exp) + '원')}${kvRow('저축 · 비상금 · 투자', (s.save >= 0 ? '-' : '+') + fmt(Math.abs(s.save)) + '원')}
    ${kvRow('여윳돈', sgn(s.free) + '원', s.free < 0 ? 'neg' : 'pos')}<div class="pn">여윳돈 = 수입 − 전체 지출 − 저축</div></div>`;
}
/* ---------- 월급날 할 일 ---------- */
// 월급날 하루 전부터 5일 뒤까지. 기록으로 알 수 있는 건 저절로 체크
function payEvents() {
  const p = planGet(), T = TODAY(), out = []; if (!p) return out;
  for (const x of p.pays) for (const k of [-1, 0, 1]) { const m = addM(ym(T), k), d = `${m}-${pad2(Math.min(x.day, lastDay(m)))}`; if (T >= addD(d, -1) && T <= addD(d, 5) && d >= S.settings.start) out.push({ x, d }); }
  return out.sort((a, b) => a.d < b.d ? -1 : 1);
}
function payItem(x, d, i) {
  const T = TODAY(), key = `${x.id}|${d}|${i.id}`, man1 = !!S.settings.payDone?.[key], a = A(i.acct); let auto = false, s = '';
  if (i.kind === 'in') { const r = led().find(r => r.type === 'in' && r.cat === i.cat && r.date >= addD(d, -2) && r.date <= addD(d, 3) && r.date <= T); auto = !!r; s = r ? `${dLabel(r.date)} ${fmt(r.amt)}원` : T < d ? `${dLabel(d)} 예정` : '아직 입금 기록이 없어요'; }
  else if (i.kind === 'cover' && a) { const e = T < d ? T : d, dep = led().filter(r => r.auto === 'dep' && r.acct === a.id && r.date === d && r.date <= T).reduce((q, r) => q + r.amt, 0), v = Math.round(balAt(a.id, e) + dep); auto = v >= i.amt; s = `${esc(a.name)} ${fmt(v)}원${auto ? '' : ` · <b class="neg">${fmt(i.amt - v)}원 부족</b>`}`; }
  else if (i.kind === 'move' && a) { const v = led().filter(r => r.type === 'move' && r.to === a.id && r.date >= addD(d, -1) && r.date <= T).reduce((q, r) => q + r.amt, 0); auto = v >= i.amt; s = `${esc(a.name)}(으)로 ${fmt(i.amt)}원${v && !auto ? ` · ${fmt(v)}원 옮김` : ''}`; }
  else if (i.kind === 'reach' && a) { const v = Math.round(balAt(a.id, T)); auto = v >= i.amt; s = auto ? `${esc(a.name)} ${fmt(v)}원` : `<b>${fmt(i.amt - v)}원</b> 더 넣으면 ${fmt(i.amt)}원`; }
  return { i, key, auto, done: auto || man1, s };
}
function payCard() {
  return payEvents().map(({ x, d }) => {
    const off = `${x.id}|${d}|off`, its = x.items.map(i => payItem(x, d, i)), must = its.filter(y => !y.i.opt);
    if (S.settings.payDone?.[off] || !its.length || must.every(y => y.done)) return '';
    return `<div class="card pay"><div class="ct">${esc(x.n)}<span class="mut sm">${dLabel(d)} · ${must.filter(y => y.done).length}/${must.length}</span><button class="x"${at('payTick', { k: off })} aria-label="이번에는 닫기">${ico('close', 16)}</button></div>
      ${its.map(y => `<button class="pi${y.done ? ' on' : ''}"${y.auto ? ' disabled' : at('payTick', { k: y.key })} role="checkbox" aria-checked="${y.done}"><span class="bx">${y.done ? ico('check', 15) : ''}</span><span class="pt"><b>${esc(y.i.n)}</b>${y.i.opt ? '<em>선택</em>' : ''}${y.s ? `<small>${y.s}</small>` : ''}</span></button>`).join('')}</div>`;
  }).join('');
}
ACT.payTick = d => commit(() => {
  const cut = addD(TODAY(), -60), o = Object.fromEntries(Object.entries(S.settings.payDone || {}).filter(([k]) => (k.split('|')[1] || '') >= cut)); // 지난 체크는 정리
  if (o[d.k]) delete o[d.k]; else o[d.k] = 1; S.settings = { ...S.settings, payDone: o, u: now() };
});

function vPlan() {
  const back = `<button class="ib"${at('setBack')} aria-label="뒤로">${ico('back', 22)}</button>`, p = planGet();
  const load = `<div class="card tight">${srow('up', '예산 설정 파일 불러오기', 'importJson', {}, '', '직접 적은 거래는 바뀌지 않아요')}${p ? srow('trash', '예산 계획 끄기', 'planOff', {}, '', '', 'dan') : ''}</div>`;
  if (!p) return { hdr: `${back}<div class="t">예산</div>`, body: `<div class="card empty sm"><b>예산 계획이 없어요</b></div>${load}` };
  const cm = ym(TODAY()), hi = cm > p.from ? cm : p.from; let m = U.planM || hi; if (m < p.from) m = p.from; if (m > hi) m = hi;
  const I = planInfo(m), nav = `<div class="mo"><button class="ar${m <= p.from ? ' off' : ''}"${at('planMon', { m: addM(m, -1) })} aria-label="이전 달">${ico('prev', 18)}</button><span>${mShort(m)}</span><button class="ar${m >= hi ? ' off' : ''}"${at('planMon', { m: addM(m, 1) })} aria-label="다음 달">${ico('next', 18)}</button></div>`;
  const outs = I.outs.length ? `<div class="card"><div class="ct">예산 밖 지출<span class="r">${fmt(I.outs.reduce((s, x) => s + x[1], 0))}원</span></div>${I.outs.map(([k, v]) => kvRow(esc(k), fmt(v) + '원')).join('')}</div>` : '';
  return { hdr: `${back}<div class="t">예산</div><div class="sp"></div>${nav}`, body: `${planHero(I)}${I.arch ? '<div class="note">정리한 달이라 묶음 합계만 보여요</div>' : ''}${planCard(I, true)}${goalCard()}${m <= cm ? planSumCard(m) : ''}${outs}${load}` };
}
ACT.planPage = () => { U.planM = ''; ACT.openSet({ v: 'plan' }); };
ACT.planMon = d => { U.planM = d.m; render(); };
ACT.planOpen = d => { U.open[d.k] = !U.open[d.k]; render(); };
ACT.planEdit = d => {
  const p = planGet(), g = p.groups.find(x => x.id === d.g), i = d.i ? g?.items.find(x => x.n === d.i) : null; if (!g) return;
  keypad({ ref: '', title: `${i ? i.n : g.n} 월 예산`, init: String(i ? i.b : g.b), hint: '이번 달과 지난달 계산에도 새 예산이 쓰여요.', ok: v => commit(() => {
    const q = JSON.parse(JSON.stringify(p)), h = q.groups.find(x => x.id === d.g); (d.i ? h.items.find(x => x.n === d.i) : h).b = won0(Math.abs(v)); S.settings = { ...S.settings, plan: q, u: now() };
  }) });
};
ACT.planOff = () => confirmSheet('예산 계획 끄기', '예산 계획만 지워요. 거래와 잔액은 그대로예요.', '끄기', () => commit(() => { const s = { ...S.settings, u: now() }; delete s.plan; S.settings = s; }), true);

/* ---------- 여가 세부 항목 고르기 ---------- */
function subChips(cat, sub, memo) {
  const g = F?.type === 'out' ? subGroup(cat) : null; if (!g) return '';
  const cur = g.items.some(x => x.n === sub) ? sub : subAuto(g, memo);
  return `<div class="lbl">${esc(g.n)} 세부 항목</div><div class="chips" id="tfSubs">${g.items.filter(i => !i.buf).map(i => `<button class="chip${i.n === cur ? ' on' : ''}"${at('tfSub', { v: i.n })}>${esc(i.n)}</button>`).join('')}</div>`;
}
ACT.tfSub = d => { readTf(); F.sub = d.v; drawTxForm(); };
const subFor = (cat, type, sub) => { const g = type === 'out' ? subGroup(cat) : null; return g && g.items.some(i => i.n === sub) ? sub : ''; }; // 저장할 값: 직접 고른 것만
ACT.qSub = () => {
  const o = qeParse(), g = o && subGroup(o.cat); if (!g) return; SH.qsub = $('#qeIn').value;
  optSheet(`${g.n} 세부 항목`, '', g.items.filter(i => !i.buf).map(i => [i.n, esc(i.n)]), subFor(o.cat, o.type, o.sub) || subAuto(g, o.memo), 'qSubPick');
};
ACT.qSubPick = d => { closeSheet(); QE.ov = { ...QE.ov, sub: d.v }; qeRestore(SH.qsub || ''); };

/* ---------- 예산 설정 파일 ---------- */
// { app: 'cellbook-plan', plan: {…}, fix: [{ acct, iunit }], merge: [{ from, to }] } — fix는 이자 단위(연 y / 월 m)만, merge는 카테고리 합치기
function applyPlanFile(d) {
  const plan = cleanPlan(d.plan); if (!plan) return toast('예산 설정 파일이 아니에요');
  if (!S || !S.accounts.length) return toast('가계부를 먼저 불러온 뒤 예산을 넣으세요');
  const fix = (Array.isArray(d.fix) ? d.fix : []).filter(x => x && A(x.acct) && (x.iunit === 'y' || x.iunit === 'm') && (A(x.acct).iunit || 'y') !== x.iunit);
  const mg = (Array.isArray(d.merge) ? d.merge : []).filter(x => x && x.from !== x.to && catOf(x.from) && catOf(x.to) && catOf(x.from).k === catOf(x.to).k), cnt = n => S.tx.filter(t => t.cat === n).length;
  const L = { y: '연', m: '월' };
  confirmSheet('예산 설정 불러오기', `<b>${mLabel(plan.from)}부터</b> 월 ${fmt(plan.groups.reduce((s, g) => s + gBud(g), 0))}원<br>${plan.groups.map(g => `${esc(g.n)} ${fmt(gBud(g))}원`).join(' · ')}${fix.map(x => `<br><br>${esc(accName(x.acct))} 이자: ${L[A(x.acct).iunit || 'y']} ${+A(x.acct).irate}% → <b>${L[x.iunit]} ${+A(x.acct).irate}%</b><br>자동으로 계산한 이자와 잔액이 다시 계산돼요`).join('')}${mg.length ? `<br><br>카테고리 합치기<br>${mg.map(x => `${esc(x.from)} ${cnt(x.from)}건 → <b>${esc(x.to)}</b>`).join('<br>')}<br>메모가 비어 있으면 원래 이름을 메모로 남겨요` : ''}<br><br>거래의 금액·날짜·계좌는 바뀌지 않아요.`, '적용', () => {
    commit(() => { S.settings = { ...S.settings, plan, u: now() }; for (const x of fix) { const a = A(x.acct); a.iunit = x.iunit; touch(a); }
      for (const x of mg) { for (const t of S.tx) if (t.cat === x.from) { t.cat = x.to; if (!t.memo) t.memo = x.from; touch(t); } for (const r of S.rec) if (r.cat === x.from) { r.cat = x.to; touch(r); } removeRec('cats', catOf(x.from).id); } }); toast('예산을 적용했어요', true);
  });
}
