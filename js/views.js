'use strict';
// 탭 화면: 홈 · 내역 · 통계 (자산은 pages.js, 계좌 화면은 acct.js)

/* ---------- 거래 한 줄 ---------- */
const AUTOL = { rec: '정기', chg: '자동 충전', cb: '캐시백', int: '이자', dep: '자동 납입', matx: '만기', fxa: '자동 환전' };
const accS = id => esc(accName(id));
// 결제에 딸린 자동 기록을 한 줄로 줄여 쓰기
const kidS = r => r.auto === 'cb' ? `캐시백 +${fmt(r.amt)}` : `${r.auto === 'chg' ? '충전' : AUTOL[r.auto] || '자동'} ${fmt(r.amt)}`;
function txRow(r, o = {}) {
  const ctx = o.acct, tags = (r.tags || []).map(g => `<span class="tag">#${esc(g)}</span>`).join('');
  const badge = r.auto ? `<span class="auto">${AUTOL[r.auto]}</span>` : '';
  let ic, m1, m2 = [], amt, sub = '';
  if (r.type === 'fx') {
    const sell = r.side === 'sell';
    ic = `<span class="ci" style="background:#2F6FDB1F;color:#2F6FDB">${ico('fx', 18)}</span>`; m1 = r.memo || `${sell ? '외화 → 원화' : '원화 → 외화'} 환전`;
    m2.push(`환율 ${fmtR(r.rate)}`, accS(r.acct));
    amt = `<span class="${sell ? 'pos' : ''}">${sell ? '+' : '-'}${fmt(r.amt)}</span><small class="fxs">${sell ? '-' : '+'}${fmtF(r.famt, r.cur)}</small>`;
  } else if (r.type === 'move') {
    ic = ciMove(); m1 = r.memo || '내 계좌로 이동'; m2.push(`${accS(r.acct)} → ${accS(r.to)}`);
    const dl = ctx ? (r.cur ? fdelta(r, ctx) : delta(r, ctx)) : 0;
    if (r.cur) amt = ctx ? `<span class="${dl > 0 ? 'pos' : ''}">${dl > 0 ? '+' : '-'}${fmtF(r.famt, r.cur)}</span><small>${fmt(r.amt)}원</small>` : `<span class="mv">${fmtF(r.famt, r.cur)}</span><small>${fmt(r.amt)}원</small>`;
    else amt = ctx ? `<span class="${dl > 0 ? 'pos' : ''}">${dl > 0 ? '+' : '-'}${fmt(r.amt)}</span>` : `<span class="mv">${fmt(r.amt)}</span>`;
  } else if (r.type === 'adj') {
    ic = `<span class="ci" style="background:#6B77851F;color:#6B7785">${ico('adj', 18)}</span>`; m1 = r.memo || '잔액 조정'; m2.push(accS(r.acct));
    amt = r.cur ? `<span class="mv">${r.famt > 0 ? '+' : '-'}${fmtF(Math.abs(r.famt), r.cur)}</span>` : `<span class="mv">${r.amt > 0 ? '+' : '-'}${fmt(Math.abs(r.amt))}</span>`;
  } else {
    const kind = r.type === 'in' ? 'inc' : 'exp';
    ic = r.cat ? ciHTML(r.cat, kind) : `<span class="ci none">${ico('dots', 18)}</span>`;
    m1 = r.memo || r.cat || (r.type === 'in' ? '입금' : '지출');
    if (r.memo) m2.push(r.cat ? esc(r.cat) : '<span class="warnt">미분류</span>'); else if (!r.cat) m2.push('<span class="warnt">미분류</span>');
    m2.push(accS(r.acct));
    if (r._cbUse) m2.push(`캐시백 ${fmt(r._cbUse)} 사용`);
    if (r.cur) amt = `<span class="${r.type === 'in' ? 'pos' : ''}">${r.type === 'in' ? '+' : '-'}${fmtF(r.famt, r.cur)}</span><small>${fmt(r.amt)}원</small>`;
    else amt = r.type === 'in' ? `<span class="pos">+${fmt(r.amt)}</span>` : `-${fmt(r.amt)}`;
    if (r.type === 'out' && !r.auto && !r.cur) { const rf = refundMap()[r.id]; if (rf) sub = `<small>실지출 ${fmt(Math.max(0, r.amt - rf))}</small>`; }
    if (isLinkedIn(r)) sub = '<small class="lkd">정산 연결</small>';
  }
  if (o.kids?.length) m2.push(`<span class="kid">${o.kids.map(kidS).join(' · ')}</span>`);
  return `<button class="tx${U.flash === r.id ? ' new' : ''}${r.auto ? ' isauto' : ''}${o.child ? ' child' : ''}"${at('tx', { id: r.id })}>${ic}<span class="mid"><span class="m1">${esc(m1)}${badge}</span><span class="m2">${m2.join(' · ')}${tags}</span></span><span class="am">${amt}${sub}</span></button>`;
}
// 날짜별로 묶기 (최근 날짜가 위). 자동 환전·충전·캐시백은 그 결제 아래에 붙여서
function dayGroups(rows, o = {}) {
  let h = '', cur = '', grp = [];
  const flush = () => {
    if (!grp.length) return;
    let out = 0, inn = 0;
    for (const r of grp) {
      if (r.type === 'fx') continue;
      if (o.acct) { const fd = r.cur ? fdelta(r, o.acct) : 0, d = r.cur ? (fd > 0 ? Math.abs(r.amt) : -Math.abs(r.amt)) : delta(r, o.acct); if (d < 0) out -= d; else inn += d; }
      else if (r.type === 'out') out += netOut(r); else if (r.type === 'in' && !isLinkedIn(r)) inn += r.amt;
    }
    let top = ''; const ids = new Set(grp.map(r => r.id)), isKid = r => !o.acct && !!r.grp && r.grp !== r.id && ids.has(r.grp); // 계좌 화면에서는 잔액을 맞춰 보게 모두 펼침
    const body = grp.filter(r => !isKid(r)).map(r => { const child = !!r.grp && r.grp !== r.id && top === r.grp; if (!child) top = r.id; return txRow(r, { ...o, child, kids: o.acct ? null : grp.filter(x => isKid(x) && x.grp === r.id) }); }).join('');
    h += `<div class="day" data-d="${cur}"><span>${dayLbl(cur)}</span><span>${inn ? `<b class="pos">+${fmt(inn)}</b>` : ''}${out ? `<b>-${fmt(out)}</b>` : ''}</span></div><div class="card tight">${body}</div>`;
    grp = [];
  };
  for (const r of rows) { if (r.date !== cur) { flush(); cur = r.date; } grp.push(r); }
  flush();
  return h;
}
const byNewest = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.seq ?? 0) - (a.seq ?? 0);

/* ---------- 홈 ---------- */
function noAccounts() {
  return `<div class="card empty"><div class="ei">${ico('wallet', 30)}</div><b>계좌가 없어요</b>
    <button class="btn pri big"${at('acctNew')}>계좌 추가</button></div>`;
}
function heroCard() {
  const b = budgetInfo(), m = ym(TODAY()), day = +TODAY().slice(8);
  if (!b.B) {
    const pm = addM(m, -1), pe = `${pm}-${pad2(Math.min(day, lastDay(pm)))}`, prev = rstats(mRange(pm)[0], pe).exp, d = b.spent - prev;
    return `<div class="card hero"><div class="l">이번 달 쓴 돈</div><div class="big">${won(b.spent)}</div>
      <div class="meta"><span>${prev || b.spent ? `지난달 이맘때보다 <b class="${d > 0 ? 'neg' : 'pos'}">${man(Math.abs(d))}원 ${d > 0 ? '더' : '덜'}</b> 썼어요` : '아직 기록이 없어요'}</span>
      ${planGet() ? '' : `<button class="lnk"${at('setBudget')}>예산 정하기</button>`}</div></div>`;
  }
  const over = b.rest < 0;
  return `<div class="card hero"><div class="l">${over ? '예산을 넘었어요' : '오늘 쓸 수 있는 돈'}</div>
    <div class="big ${over ? 'neg' : ''}">${over ? won(-b.rest) : won(Math.max(b.can, 0))}</div>
    ${!over && b.can < 0 ? `<div class="hs neg">오늘 하루 몫보다 ${fmt(-b.can)}원 더 썼어요</div>` : over ? '<div class="hs">이번 달 예산보다 더 쓴 금액이에요</div>' : `<div class="hs">하루 ${fmt(b.daily)}원씩 쓰면 예산에 맞아요</div>`}
    ${pbar(b.spent / b.B * 100, over ? 'over' : b.spent / b.B > (day / lastDay(m)) + .1 ? 'warn' : '')}
    <div class="meta"><span>예산 ${man(b.B)}원 중 ${man(b.spent)}원 씀</span><span>${b.left}일 남음</span></div></div>`;
}
function todoCard() {
  const items = inbox(); if (!items.length) return '';
  const all = U.todoAll || items.length <= 3, show = all ? items : items.slice(0, 3);
  return `<div class="card todo"><div class="ct">확인할 것<span class="r">${items.length}건</span></div>
    ${show.map((it, i) => `<div class="it" data-k="${esc(it.key)}"><button class="itb"${at('todoGo', { i: items.indexOf(it) })}><span class="ic ${it.tone || ''}">${ico(it.ic, 18)}</span><div class="tt">${it.t}${it.s ? `<small>${it.s}</small>` : ''}</div>${ico('next', 16)}</button></div>`).join('')}
    <div class="note in">누르면 바로 고칠 수 있고, 옆으로 밀면 넘어가요.</div>
    ${all ? '' : `<button class="more"${at('todoAll')}>${items.length - 3}건 더 보기</button>`}</div>`;
}
function recapCard() {
  const cm = ym(TODAY()), pm = addM(cm, -1);
  if (+TODAY().slice(8) > 10 || U.recapSeen === pm || pm < ym(S.settings.start)) return '';
  const st = mstats(pm); if (!st.inc && !st.exp) return '';
  return `<div class="card recap"><div class="ct">${mShort(pm)} 결산<button class="x"${at('recapClose', { m: pm })} aria-label="닫기">${ico('close', 16)}</button></div>
    <div class="rk"><div><span>지출</span><b>${man(st.exp)}</b></div><div><span>수입</span><b class="pos">${man(st.inc)}</b></div><div><span>남은 돈</span><b class="${st.net >= 0 ? 'pos' : 'neg'}">${st.net >= 0 ? '+' : '-'}${man(Math.abs(st.net))}</b></div></div>
    ${planOn(pm) ? (() => { const I = planInfo(pm), s = planSum(pm); return `<div class="rs">예산 ${I.rest < 0 ? `<b class="neg">${fmt(-I.rest)}원 초과</b>` : `<b class="pos">${fmt(I.rest)}원 남김</b>`} · 저축 뺀 여윳돈 <b class="${s.free < 0 ? 'neg' : 'pos'}">${sgn(s.free)}원</b></div>`; })() : ''}
    <button class="lnk"${at('recapMore', { m: pm })}>통계에서 자세히</button></div>`;
}
function budgetCard() {
  const m = ym(TODAY()), st = mstats(m), withB = S.cats.filter(c => c.k === 'exp' && +c.b > 0);
  if (withB.length) {
    const rows = withB.map(c => ({ c, v: st.cats[c.n] || 0 })).sort((a, b) => b.v / b.c.b - a.v / a.c.b);
    return `<div class="card bud"><div class="ct">카테고리 예산<button class="r lnk"${at('openSet', { v: 'cat' })}>설정</button></div>
      ${rows.map(({ c, v }) => { const p = v / c.b * 100; return `<button class="it"${at('goList', { cat: c.n })}>${ciHTML(c.n, 'exp')}<div><div class="nm">${esc(c.n)}<span class="${p > 100 ? 'neg' : ''}">${man(v)} / ${man(c.b)}</span></div>${pbar(p, p > 100 ? 'over' : p > 85 ? 'warn' : '')}</div></button>`; }).join('')}</div>`;
  }
  return '';
}
// 홈의 계좌 묶음: 입출금(통장·카드·충전식 중 최근 60일 거래 많은 3개) · 투자(평가금액 큰 3개)
function homeAccts() {
  const T = TODAY(), from = addD(T, -60), cnt = {};
  for (const t of S.tx) if (t.date >= from && t.date <= T) { cnt[t.acct] = (cnt[t.acct] || 0) + 1; if (t.to) cnt[t.to] = (cnt[t.to] || 0) + 1; }
  const pick = (S.settings.home || []).map(id => A(id)).filter(a => a && !a.hidden); // 직접 고른 계좌 (없으면 자동)
  const cash = pick.length ? pick.filter(a => a.type !== 'invest' && a.type !== 'foreign') : accts().filter(a => ['bank', 'card', 'prepaid'].includes(a.type)).sort((a, b) => (cnt[b.id] || 0) - (cnt[a.id] || 0)).slice(0, 3);
  const inv = pick.length ? pick.filter(a => a.type === 'invest' || a.type === 'foreign') : accts().filter(a => a.type === 'invest').sort((a, b) => valueAt(b, T) - valueAt(a, T)).slice(0, 3);
  const card = (l, xs) => xs.length ? `<div class="card acs"><div class="ct">${l}<span class="r"><button class="lnk"${at('homePick')}>${pick.length ? '고른 계좌' : '자동 · 고르기'}</button><button class="lnk"${at('tab', { v: 'assets' })}>전체</button></span></div>${xs.map(acctLine).join('')}</div>` : '';
  return card('입출금', cash) + card('투자', inv) + (!cash.length && !inv.length ? `<div class="card empty sm"><b>홈에 보일 계좌가 없어요</b><button class="btn pri big mt"${at('homePick')}>계좌 고르기</button></div>` : '');
}
function vHome() {
  const T = TODAY();
  const hdr = `<div class="t">${+T.slice(5, 7)}월 ${+T.slice(8)}일 ${dayName(T)}요일</div><div class="sp"></div>${syncIcon() ? `<button class="ib"${at('syncMenu')} aria-label="동기화">${syncIcon()}</button>` : ''}${ib('gear', 'gear', '설정')}`;
  if (!S.accounts.length) return { hdr, body: noAccounts() };
  const m = ym(T), st = mstats(m), tot = groups(T).total;
  const PI = planOn(m) ? planInfo(m) : null;
  const body = (PI ? planHero(PI) : heroCard()) + `<div class="trio">
      <button class="c"${at('tab', { v: 'stats' })}><div class="l">${+m.slice(5)}월 여윳돈</div><div class="v ${planSum(m).free < 0 ? 'neg' : ''}">${planSum(m).free < 0 ? '-' : ''}${man(Math.abs(planSum(m).free))}</div></button>
      <button class="c"${at('tab', { v: 'stats' })}><div class="l">${+m.slice(5)}월 수입</div><div class="v pos">${man(st.inc)}</div></button>
      <button class="c"${at('tab', { v: 'assets' })}><div class="l">총자산</div><div class="v">${man(tot)}</div></button></div>`
    + (planGet() ? planCard(PI || planInfo(planGet().from)) + payCard() : '') + todoCard() + recapCard() + (planGet() ? goalCard() : budgetCard()) + homeAccts();
  return { hdr, body, qe: true };
}

/* ---------- 내역 ---------- */
const fltOn = () => U.acct || U.flt.t !== 'all' || U.flt.cats.length || U.flt.tag || U.q;
// 검색·필터 풀기 (걸려 있었으면 달도 이번 달로)
function fltOff() { if (!fltOn()) return false; U.flt = { t: 'all', cats: [], tag: '' }; U.acct = null; U.q = ''; U.more = false; U.month = ym(TODAY()); return true; }
function listRows() {
  const key = 'lr' + JSON.stringify([U.month, U.q, U.acct, U.flt]);
  return MEMO[key] ??= listRows0();
}
function listRows0() {
  const st = S.settings.start, q = U.q.toLowerCase(), f = U.flt, T = TODAY();
  const [s, e] = U.q ? [st, T] : mRange(U.month);
  const hay = r => [r.memo, r.cat, accName(r.acct), r.to ? accName(r.to) : '', ...(r.tags || []).map(g => '#' + g), String(r.amt)].join(' ').toLowerCase();
  return led().filter(r => r.date >= s && r.date <= e && r.date >= st && (!U.acct || r.acct === U.acct || r.to === U.acct) && (f.t === 'all' || r.type === f.t)
    && (!f.cats.length || f.cats.includes(r.cat || '미분류')) && (!f.tag || (r.tags || []).includes(f.tag)) && (!q || hay(r).includes(q))).sort(byNewest);
}
function vList() {
  const searching = !!U.q;
  const hdr = `${searching ? `<div class="t">검색</div>` : monthNav()}<div class="sp"></div>${ib('search', 'search', '검색')}${ib('filter', 'filter', '필터', {}, fltOn() && !searching ? 'on' : '')}`;
  if (!S.accounts.length) return { hdr, body: noAccounts() };
  const rows = listRows(), f = U.flt;
  const chip = (l, a, d = {}) => `<button class="fchip"${at(a, d)}>${l}${ico('close', 13)}</button>`;
  const chips = [U.q && chip(`"${esc(U.q)}"`, 'fltClear', { k: 'q' }), U.acct && chip(accS(U.acct), 'fltClear', { k: 'acct' }), f.t !== 'all' && chip(TXL[f.t], 'fltClear', { k: 't' }),
    ...f.cats.map(c => chip(esc(c), 'fltClear', { k: 'cat', v: c })), f.tag && chip('#' + esc(f.tag), 'fltClear', { k: 'tag' })].filter(Boolean);
  let inn = 0, out = 0;
  for (const r of rows) {
    if (U.acct) { const d = delta(r, U.acct); if (r.type === 'adj') continue; if (d < 0) out -= d; else inn += d; continue; }
    if (!inStats(A(r.acct))) continue;
    if (r.type === 'out') out += netOut(r); else if (r.type === 'in' && !isLinkedIn(r)) inn += r.amt;
  }
  const lim = U.more ? 2000 : 300;
  const body = (chips.length ? `<div class="fchips">${chips.join('')}${chips.length > 1 ? `<button class="lnk"${at('fltReset')}>모두 지우기</button>` : ''}</div>` : '')
    + `<div class="sum3"><span>수입 <b class="pos">${fmt(inn)}</b></span><span>지출 <b>${fmt(out)}</b></span><span class="mut">${(() => { const ids = new Set(rows.map(r => r.id)); return U.acct ? rows.length : rows.filter(r => !(r.grp && r.grp !== r.id && ids.has(r.grp))).length; })()}건</span></div>`
    + (rows.length ? dayGroups(rows.slice(0, lim), { acct: U.acct }) + (rows.length > lim ? `<button class="more card"${at('moreRows')}>${rows.length - lim}건 더 보기</button>` : '')
      : `<div class="card empty sm"><b>${searching || fltOn() ? '찾는 기록이 없어요' : `${mShort(U.month)} 기록이 없어요`}</b></div>`);
  return { hdr, body, qe: true, after: () => { if (U.flash) setTimeout(() => { U.flash = null; }, 1200); } };
}

/* ---------- 통계 ---------- */
// 보는 기간: 한 달(U.sm, 비면 이번 달) 또는 직접 고른 기간(U.sr)
function statRange() {
  const T = TODAY(), cm = ym(T);
  if (U.sp === 'custom' && U.sr && isDate(U.sr.s) && isDate(U.sr.e)) { const [s, e] = U.sr.s <= U.sr.e ? [U.sr.s, U.sr.e] : [U.sr.e, U.sr.s]; return { s, e, l: `${dLabel(s)}~${dLabel(e)}` }; }
  const m = U.sm && U.sm < cm ? U.sm : cm; return { s: mRange(m)[0], e: endOf(m), l: mShort(m), m };
}
const statMin = () => [ym(S.settings.start), ...Object.keys(S.arch || {}).filter(archOf)].sort()[0]; // 볼 수 있는 가장 이른 달
// 달평균: 하루도 빠짐없이 기록된 지난달들만 (가계부를 시작한 달과 이번 달은 빼고, 최근 12달)
function fullMonths() {
  const st = S.settings.start, out = []; let m = addM(ym(TODAY()), -1);
  for (let g = 0; g < 12 && m >= statMin(); g++, m = addM(m, -1)) if (archOf(m) || mRange(m)[0] >= st) out.push(m);
  return out;
}
const PAL = ['#2E8B57', '#2F6FDB', '#D2692F', '#7A4FB0', '#1B8A8F', '#B7791F', '#C2416B', '#9A6232', '#5C6BC0', '#6B7785'];
function catColors(keys) {
  const used = new Set(), out = {};
  for (const k of keys) { let c = catIcon(k, 'exp').c; if (used.has(c) || k === '미분류') c = PAL.find(x => !used.has(x)) || '#9AA5B1'; used.add(c); out[k] = c; }
  return out;
}
// 막대 위 숫자: 만 단위로 짧게 (64만 · 0.8만)
const manS = v => !v ? '0' : `${Math.abs(v) < 1e5 ? Math.round(v / 1e3) / 10 : Math.round(v / 1e4).toLocaleString('ko-KR')}만`;
// 맨 위 카드: 지출 합계 + 달별 지출·수입 막대 (달평균 포함)
function statCompare(R, st) {
  const T = TODAY(), cm = ym(T), kv = xs => `<div class="kv">${xs.map(([l, v, c]) => `<span>${l} <b class="${c || ''}">${v}</b></span>`).join('')}</div>`, sg = v => (v < 0 ? '-' : '+') + man(Math.abs(v));
  const lg = '<div class="blg"><span><i class="o"></i>지출</span><span><i class="d"></i>적금</span><span><i class="n"></i>수입</span><span><i class="e"></i>비상금에서 꺼냄</span></div>';
  const chart = xs => { const mx = Math.max(1, ...xs.flatMap(x => [x.exp + x.dep, x.inc + x.emg])), h = v => v / mx * 86, seg = (c, v, two) => v > 0 ? `<i class="${c}" style="height:${h(v)}%">${two && h(v) >= 15 ? manS(v).replace('만', '') : ''}</i>` : ''; // 칸이 좁으면 숫자를 빼고, 합계는 막대 위에
    return `<div class="bars two">${xs.map(x => { const tag = x.m ? 'button' : 'div'; return `<${tag} class="bc${x.on ? ' on' : ''}${x.av ? ' avg' : ''}"${x.m ? at('statMon', { m: x.m }) : ''} aria-label="${x.l} 지출 ${fmt(x.exp)}원, 적금 ${fmt(x.dep)}원, 수입 ${fmt(x.inc)}원, 비상금에서 꺼냄 ${fmt(x.emg)}원"><span class="b2"><span class="b3"><em>${manS(x.exp + x.dep)}</em>${seg('d', x.dep, x.exp)}${seg('o', x.exp, x.dep)}</span><span class="b3"><em>${manS(x.inc + x.emg)}</em>${seg('e', x.emg, x.inc)}${seg('n', x.inc, x.emg)}</span></span><span class="bl">${x.l}</span></${tag}>`; }).join('')}</div>${lg}`; };
  const card = (l, body) => `<div class="card ssum ssum2"><div class="l">${l} 지출</div><div class="big">${won(st.exp)}</div>${body}</div>`;
  if (!R.m) {
    const n = dayGap(R.s, R.e) + 1, pv = rstats(addD(R.s, -n), addD(R.s, -1));
    return card('고른 기간', kv([['하루', `${fmt(st.exp / n)}원`], ['수입', man(st.inc)], ['남은 돈', sg(st.net), st.net < 0 ? 'neg' : 'pos']]) + chart([{ l: `앞 ${n}일`, exp: pv.exp, inc: pv.inc, dep: depSum(addD(R.s, -n), addD(R.s, -1)), emg: emgSum(addD(R.s, -n), addD(R.s, -1)) }, { l: R.l, exp: st.exp, inc: st.inc, dep: depSum(R.s, R.e), emg: emgSum(R.s, R.e), on: 1 }]));
  }
  const pm = addM(R.m, -1), has = m => m >= statMin(), fm = fullMonths(), P = planSum(R.m), av = k => fm.reduce((s, m) => s + mstats(m)[k], 0) / fm.length;
  let cmp = '';
  if (R.m === cm && has(pm)) { const pe = `${pm}-${pad2(Math.min(+T.slice(8), lastDay(pm)))}`, d = st.exp - rstats(mRange(pm)[0], pe).exp; if (pe >= S.settings.start) cmp = `지난달 이맘때보다 <b>${man(Math.abs(d))}원 ${d > 0 ? '더' : '덜'}</b> 썼어요|${d}`; }
  else if (fm.length > 1) { const d = st.exp - av('exp'); cmp = `달평균보다 <b>${man(Math.abs(d))}원 ${d > 0 ? '더' : '덜'}</b> 썼어요|${d}`; }
  const [ct, cd] = cmp.split('|'), end = R.m >= addM(cm, -3) ? cm : R.m, ms = []; for (let i = 3; i >= 0; i--) { const m = addM(end, -i); if (has(m)) ms.push(m); }
  const xs = ms.map(m => { const x = mstats(m); return { l: mShort(m), m, exp: x.exp, inc: x.inc, dep: depMon(m), emg: emgMon(m), on: m === R.m }; }); if (fm.length) xs.push({ l: '달평균', exp: av('exp'), inc: av('inc'), dep: fm.reduce((s, m) => s + depMon(m), 0) / fm.length, emg: fm.reduce((s, m) => s + emgMon(m), 0) / fm.length, av: 1 });
  return card(mShort(R.m), kv([['수입', man(P.inc)], ['적금', man(depMon(R.m))], ['여윳돈', sg(P.free), P.free < 0 ? 'neg' : 'pos']]) + (ct ? `<div class="cmp ${+cd > 0 ? 'bad' : 'good'}">${ct}</div>` : '') + chart(xs));
}
// 예산 대비 (새 예산 시작 전 달은 새 예산 기준으로 비춰 봄)
function statPlan(m) {
  const p = planGet(); if (!p) return ''; const I = planInfo(m);
  return `<div class="card"><div class="ct">예산 대비<span class="r">${planOn(m) ? `${fmt(I.spent)} / ${fmt(I.B)}원` : '새 예산 기준으로 보면'}</span></div>${I.groups.map(x => `<div class="bg"><div><b>${esc(x.g.n)}</b>${lvTag(x.lv)}<span>${fmt(x.v)} / ${fmt(x.av)}</span></div>${pbar(x.av > 0 ? x.v / x.av * 100 : x.v ? 100 : 0, x.lv)}</div>`).join('')}</div>`;
}
// 요일별 하루 평균 지출
function statDow(R, st) {
  const T = TODAY(), s = R.s < S.settings.start ? S.settings.start : R.s, e = R.e < T ? R.e : T; if (e < s || dayGap(s, e) < 6 || !Object.keys(st.days).length) return '';
  const sum = Array(7).fill(0), n = Array(7).fill(0); for (let d = s, g = 0; d <= e && g < 1200; d = addD(d, 1), g++) { const w = (new Date(d + 'T00:00').getDay() + 6) % 7; n[w]++; sum[w] += st.days[d] || 0; }
  const av = sum.map((v, i) => n[i] ? v / n[i] : 0), mx = Math.max(...av), k = av.indexOf(mx);
  return `<div class="card"><div class="ct">요일별 하루 평균<span class="r">${'월화수목금토일'[k]}요일에 가장 많이 써요</span></div><div class="bars dow">${av.map((v, i) => `<div class="bc${i === k ? ' on' : ''}"><span class="bv">${man(v)}</span><span class="b2"><i class="o" style="height:${v / mx * 100}%"></i></span><span class="bl">${'월화수목금토일'[i]}</span></div>`).join('')}</div></div>`;
}
function vStats() {
  if (!S.accounts.length) return { hdr: `<div class="t">통계</div>`, body: noAccounts() };
  const R = statRange(), st = R.m ? mstats(R.m) : rstats(R.s, R.e), cm = ym(TODAY());
  const nav = R.m ? `<div class="mo"><button class="ar${R.m <= statMin() ? ' off' : ''}"${at('statGo', { k: -1 })} aria-label="이전 달">${ico('prev', 18)}</button><span>${R.m.slice(0, 4) === cm.slice(0, 4) ? mShort(R.m) : mLabel(R.m)}</span><button class="ar${R.m >= cm ? ' off' : ''}"${at('statGo', { k: 1 })} aria-label="다음 달">${ico('next', 18)}</button></div>`
    : `<button class="fchip"${at('statMon', { m: cm })} aria-label="기간 풀기">${R.l}${ico('close', 13)}</button>`;
  const hdr = `${nav}<div class="sp"></div>${ib('statCal', 'cal', '기간 직접 고르기', {}, R.m ? '' : 'on')}`;
  const cs = Object.entries(st.cats).sort((a, b) => b[1] - a[1]), col = catColors(cs.map(x => x[0])), isMon = !!R.m;
  const catList = cs.length ? `<div class="card"><div class="ct">카테고리<span class="r">눌러서 태그별 보기</span></div><div class="stk2" aria-hidden="true">${cs.map(([k, v]) => `<i style="width:${v / st.exp * 100}%;background:${col[k]}"></i>`).join('')}</div>${cs.map(([k, v]) => {
    const c = catOf(k), b = isMon && !planGet() && +c?.b ? +c.b : 0, open = U.open[k], tg = Object.entries(st.catTags[k] || {}).sort((x, y) => y[1] - x[1]), tsum = tg.reduce((x, y) => x + y[1], 0);
    return `<button class="crow"${at('catOpen', { k })}>${ciHTML(k, 'exp')}<span class="cn">${esc(k)}${b ? `<small class="${v > b ? 'neg' : ''}">예산 ${man(b)} 중 ${pct(v, b)}%</small>` : ''}</span><span class="v">${fmt(v)}</span><span class="p">${pct(v, st.exp)}%</span></button>`
      + (open ? `<div class="sub">${tg.map(([g, x]) => `<button class="trow"${at('goList', { tag: g, cat: k, m: R.m || '' })}>#${esc(g)}<span class="v">${fmt(x)}</span><span class="p">${pct(x, v)}%</span></button>`).join('')}
        ${v - tsum > 0 && tg.length ? `<div class="trow mut">태그 없음<span class="v">${fmt(v - tsum)}</span><span class="p">${pct(v - tsum, v)}%</span></div>` : ''}${!tg.length ? '<div class="trow mut">태그를 단 기록이 없어요</div>' : ''}
        <button class="trow lnk"${at('goList', { cat: k, m: R.m || '' })}>내역 보기</button></div>` : '');
  }).join('')}</div>` : `<div class="card empty sm"><b>이 기간에 쓴 돈이 없어요</b></div>`;
  const top = st.top.slice(0, 5);
  const topCard = top.length ? `<div class="card"><div class="ct">가장 큰 지출</div>${top.map((r, i) => `<button class="rank"${at('tx', { id: r.id })}><span class="k">${i + 1}</span>${ciHTML(r.cat, 'exp')}<span class="cn">${esc(r.memo || r.cat || '지출')}<small>${dLabel(r.date)} · ${accS(r.acct)}</small></span><span class="v">${fmt(r.v)}</span></button>`).join('')}</div>` : '';
  const tgs = Object.entries(st.tags).sort((a, b) => b[1] - a[1]);
  const tagCard = tgs.length ? `<div class="card"><div class="ct">태그</div>${tgs.slice(0, 8).map(([g, v]) => `<button class="crow"${at('goList', { tag: g, m: R.m || '' })}><span class="ci tg">${ico('tag', 17)}</span><span class="cn">#${esc(g)}</span><span class="v">${fmt(v)}</span><span class="p">${pct(v, st.exp)}%</span></button>`).join('')}</div>` : '';
  const ic = Object.entries(st.incCats).sort((a, b) => b[1] - a[1]);
  const incCard = ic.length ? `<div class="card"><div class="ct">수입<span class="r">${fmt(st.inc)}원</span></div>${ic.map(([k, v]) => `<div class="crow">${ciHTML(k, 'inc')}<span class="cn">${esc(k)}</span><span class="v pos">${fmt(v)}</span><span class="p">${pct(v, st.inc)}%</span></div>`).join('')}</div>` : '';
  const ref = st.refund ? `<div class="note">정산·환불 ${fmt(st.refund)}원은 지출에서 뺐어요</div>` : '';
  return { hdr, body: statCompare(R, st) + ref + (R.m ? statPlan(R.m) : '') + catList + statDow(R, st) + topCard + tagCard + incCard };
}
