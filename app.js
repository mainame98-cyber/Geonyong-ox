'use strict';
/* 세무사 1차 OX — 오프라인 PWA. 문제는 파일에서 불러와 이 기기의 IndexedDB 에, 기록은 localStorage 에 저장합니다. */

// ---------- 데이터 로딩 ----------
const SUBJECTS = {};
const ITEM = new Map();
let BUNDLE = null; // 불러온 문제 파일

// 문제 파일 저장소 (IndexedDB). 사이트에는 문제를 올리지 않는다.
function idb(mode, run) {
  return new Promise((res, rej) => {
    const open = indexedDB.open('oxdata', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('kv', mode), req = run(tx.objectStore('kv'));
      tx.oncomplete = () => { db.close(); res(req.result); };
      tx.onabort = () => { db.close(); rej(tx.error); };
    };
  });
}
function importBundle(file) {
  const fr = new FileReader();
  fr.onload = async () => {
    let j;
    try {
      j = JSON.parse(fr.result);
      if (j.app !== 'sema-ox-data' || !j.subjects.length || !j.subjects.every((s) => s.id && s.name && Array.isArray(s.ox) && Array.isArray(s.calc))) throw new Error('형식');
    } catch (e) { toast('문제 파일이 아니에요.'); return; }
    try { await idb('readwrite', (st) => st.put(j, 'bundle')); } catch (e) { toast('저장하지 못했어요. 저장 공간을 확인해 주세요.'); return; }
    save(true); location.reload();
  };
  fr.readAsText(file);
}
const dataInput = '<input id="datafile" type="file" hidden>';

// ---------- 유틸 ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => n.toLocaleString('ko-KR');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const today = () => new Date().toLocaleDateString('sv');
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }

function inline(s) {
  return esc(s).replace(/&lt;br\s*\/?&gt;/g, '<br>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(옳지 않은 것|옳지 않은|틀린 것|아닌 것)/g, '<span class="neg">$1</span>')
    .replace(/(옳은 것|맞는 것)/g, '<span class="pos">$1</span>')
    .replace(/(「[^」]+」)/g, '<span class="law">$1</span>');
}
const CH = /[①-⑳㉑-㉟]/;
function splitChoices(line) {
  const n = (line.match(/[①-⑳㉑-㉟]/g) || []).length;
  if (n < 2) return [line];
  return line.replace(/[\s\u3000]*(?=[①-⑳㉑-㉟])/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean);
}
function paraHtml(lines) {
  const parts = [];
  for (const raw of lines) for (const l of splitChoices(raw)) parts.push(l);
  let out = '', prevCh = false;
  parts.forEach((l, i) => {
    const isCh = /^[①-⑳㉑-㉟]/.test(l);
    if (isCh) out += `<span class="ch"><b>${esc(l[0])}</b>${inline(l.slice(1).trim())}</span>`;
    else out += (i && !prevCh ? '<br>' : '') + inline(l);
    prevCh = isCh;
  });
  return '<p>' + out + '</p>';
}
function tableHtml(rows) {
  const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const body = rows.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)).map(cells);
  if (!body.length) return '';
  const head = body.shift();
  return '<table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
    body.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
}
function md(src) {
  const L = String(src || '').replace(/\r/g, '').split('\n');
  let out = '', i = 0;
  const special = (l) => /^>/.test(l) || /^\s*\|/.test(l) || /^\s*[-*] /.test(l);
  while (i < L.length) {
    const l = L[i];
    if (/^\s*$/.test(l)) { i++; continue; }
    if (/^>/.test(l)) { const b = []; while (i < L.length && /^>/.test(L[i])) { b.push(L[i].replace(/^>\s?/, '')); i++; } out += '<div class="quote">' + md(b.join('\n')) + '</div>'; continue; }
    if (/^\s*\|/.test(l)) { const b = []; while (i < L.length && /^\s*\|/.test(L[i])) { b.push(L[i]); i++; } out += tableHtml(b); continue; }
    if (/^\s*[-*] /.test(l)) { const b = []; while (i < L.length && /^\s*[-*] /.test(L[i])) { b.push(L[i].replace(/^\s*[-*] /, '')); i++; } out += '<ul>' + b.map((x) => `<li>${inline(x)}</li>`).join('') + '</ul>'; continue; }
    const b = [];
    while (i < L.length && !/^\s*$/.test(L[i]) && !special(L[i])) { b.push(L[i]); i++; }
    out += paraHtml(b);
  }
  return out;
}
function plain(s) { return String(s || '').replace(/<br\s*\/?>/g, ' ').replace(/^>\s?/gm, '').replace(/\*\*/g, '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim(); }
function highlight(text, terms) {
  if (!terms.length) return esc(text);
  const re = new RegExp('(' + terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return text.split(re).map((p, i) => (i % 2 ? `<mark>${esc(p)}</mark>` : esc(p))).join('');
}

// ---------- 상태 ----------
const KEY = 'oxapp.v1';
const defaults = () => ({ v: 1, rec: {}, star: {}, memo: {}, days: {}, session: null, lastBackup: 0,
  settings: { theme: 'light', fs: 'm', order: 'seq', grad: 3, timer: true, sec: 30 },
  ui: { tab: 'solve', subj: null, ftype: 'ox', book: '' } });
let S = (() => {
  try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) { const d = defaults(); return { ...d, ...j, settings: { ...d.settings, ...j.settings }, ui: { ...d.ui, ...j.ui } }; } } catch (e) { /* ignore */ }
  return defaults();
})();
let saveT;
function save(now) {
  clearTimeout(saveT);
  const go = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('저장 공간이 부족합니다. 백업 후 정리해 주세요.'); } };
  now ? go() : (saveT = setTimeout(go, 250));
}
window.addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

function applyTheme() {
  const r = document.documentElement;
  r.dataset.theme = S.settings.theme; r.dataset.fs = S.settings.fs;
  const dark = S.settings.theme === 'dark' || (S.settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name=theme-color]').content = dark ? '#12161d' : '#ffffff';
}

// ---------- 조회 ----------
const subjList = () => ((BUNDLE && BUNDLE.subjects) || []).map((m) => SUBJECTS[m.id]).filter((s) => s && (s.ox.length || s.calc.length));
const curSubj = () => SUBJECTS[S.ui.subj] || subjList()[0];
const listOf = (subj, type) => (subj ? subj[type] : []);
const rec = (id) => S.rec[id];
const book = (it) => (it.ch.includes(' · ') ? it.ch.split(' · ')[0] : '');
function stat(items) {
  let solved = 0, att = 0, cor = 0, wrong = 0, star = 0;
  for (const it of items) {
    const r = S.rec[it.id];
    if (r && r.n) { solved++; att += r.n; cor += r.c; }
    if (r && r.wrong) wrong++;
    if (S.star[it.id]) star++;
  }
  return { total: items.length, solved, att, cor, wrong, star };
}
function ordered(items) {
  const o = S.settings.order;
  if (o === 'unsolved') items = items.filter((it) => !(S.rec[it.id] && S.rec[it.id].n));
  return o === 'rand' ? shuffle(items) : items.slice();
}

// ---------- 세션(문제 풀이) ----------
function startSession(items, label, type, opts = {}) {
  if (!items.length) { toast('풀 문제가 없습니다.'); return; }
  const list = opts.keepOrder ? items : ordered(items);
  if (!list.length) { toast('조건에 맞는 문제가 없습니다. (안 푼 문제가 없을 수 있어요)'); return; }
  S.session = { type, label, ids: list.map((i) => i.id), idx: 0, ans: {}, ok: {}, t: Date.now() };
  save(true); renderSession();
}
function curItem() { const s = S.session; return s && ITEM.get(s.ids[s.idx]); }

function answer(choice) {
  const s = S.session, it = curItem();
  if (!s || !it || s.ans[it.id]) return;
  const ok = choice === it.a;
  s.ans[it.id] = choice; s.ok[it.id] = ok;
  const r = S.rec[it.id] || (S.rec[it.id] = { n: 0, c: 0, wrong: false, streak: 0, t: 0 });
  r.n++; if (ok) r.c++; r.t = Date.now();
  s.gr = s.gr || {};
  if (ok) { if (r.wrong) { r.streak++; if (r.streak >= S.settings.grad) { r.wrong = false; r.streak = 0; s.gr[it.id] = true; } } }
  else { r.wrong = true; r.streak = 0; }
  const d = S.days[today()] || (S.days[today()] = { n: 0, c: 0 });
  d.n++; if (ok) d.c++;
  save(); renderSession();
}
// ---------- OX 문제 시간 제한 ----------
const limitMs = () => (S.settings.sec === 10 ? 10 : 30) * 1000;
let tm = null; // { key, limit, left, end, iv } — 저장하지 않음: 이어 풀면 처음부터
function stopTimer() { if (tm) clearInterval(tm.iv); tm = null; }
function syncTimer(it, done) {
  if (!S.settings.timer || it.type !== 'ox' || done) { stopTimer(); return; }
  const key = S.session.t + '|' + S.session.idx + '|' + it.id;
  if (!tm || tm.key !== key) { stopTimer(); const ms = limitMs(); tm = { key, limit: ms, left: ms, end: 0, iv: 0 }; }
  runTimer();
}
function runTimer() {
  if (!tm) return;
  clearInterval(tm.iv);
  if (!document.hidden) { tm.end = Date.now() + tm.left; tm.iv = setInterval(tickTimer, 200); }
  else tm.end = 0;
  paintTimer();
}
function pauseTimer() { if (!tm || !tm.end) return; clearInterval(tm.iv); tm.left = Math.max(0, tm.end - Date.now()); tm.end = 0; }
function tickTimer() {
  tm.left = Math.max(0, tm.end - Date.now());
  if (tm.left > 0) { paintTimer(); return; }
  stopTimer(); answer('T'); // 시간 초과 = 오답
}
function paintTimer() {
  const el = $('#session .s-timer'); if (!el || !tm) return;
  el.classList.toggle('low', tm.left <= (tm.limit > 10000 ? 5000 : 3000));
  el.querySelector('i').style.width = (tm.left / tm.limit) * 100 + '%';
  el.querySelector('b').textContent = Math.ceil(tm.left / 1000) + '초';
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseTimer(); else runTimer(); });

function go(delta) {
  const s = S.session; if (!s) return;
  const ni = s.idx + delta;
  if (ni < 0) return;
  s.idx = Math.min(ni, s.ids.length);
  save(); renderSession(); const b = $('#session .s-body'); if (b) b.scrollTop = 0;
}
function closeSession(clear) {
  if (clear || (S.session && S.session.idx >= S.session.ids.length)) S.session = null;
  save(true); stopTimer();
  $('#session').hidden = true; document.body.style.overflow = '';
  render();
}

function metaLine(it) {
  const parts = [it.ch];
  if (it.u && it.u !== it.ch.split(' · ').pop()) parts.push(it.u);
  const tail = [];
  if (it.y) tail.push(`${it.y} 세무사`);
  if (it.p) tail.push(`${it.p}쪽`);
  tail.push(`${it.n}번`);
  return esc(parts.join(' › ')) + ' · ' + esc(tail.join(' · '));
}

function renderSession() {
  const root = $('#session'), s = S.session;
  if (!s) { root.hidden = true; return; }
  root.hidden = false; document.body.style.overflow = 'hidden';
  const total = s.ids.length;
  if (s.idx >= total) { stopTimer(); return renderSummary(root, s); }
  const it = ITEM.get(s.ids[s.idx]);
  const done = s.ans[it.id];
  const r = S.rec[it.id];
  const starOn = !!S.star[it.id];
  let body = `<div class="meta">${metaLine(it)}</div><div class="qcard">${md(it.q)}</div>`;
  if (it.type === 'ox' && it.fig && it.fig !== '1') body += `<div class="figs">그림 설명: ${esc(it.fig)}</div>`;
  if (done) {
    const ok = s.ok[it.id];
    const ans = it.type === 'ox' ? (it.a === 'O' ? 'O (옳음)' : 'X (틀림)') : it.a;
    let note = '';
    if (r && r.wrong) note = `오답 목록 · 연속 ${r.streak}/${S.settings.grad}번 맞힘`;
    else if (s.gr && s.gr[it.id] && ok) note = `${S.settings.grad}번 연속 정답 — 오답 목록에서 뺐어요`;
    body += `<div class="fb ${ok ? 'ok' : 'bad'}">${ok ? '정답입니다' : done === 'T' ? '시간 초과' : '오답입니다'} · 정답 ${esc(ans)}${note ? `<small>${esc(note)}</small>` : ''}</div>`;
    const e = it.e ? md(it.e) : '<p class="sub">별도 해설이 없는 지문입니다. (원문 해설에 표시가 없는 지문은 옳은 지문입니다.)</p>';
    body += `<div class="exp"><span class="lbl">${it.type === 'calc' ? '풀이' : '해설'}</span>${e}</div>`;
    if (it.chk) body += '<div class="figs">원문 전사에서 일부 글자를 판독하지 못한 문제입니다. 원본과 대조해 보세요.</div>';
    body += `<textarea class="memo" data-memo="${esc(it.id)}" placeholder="메모 (이 문제에서 헷갈린 점)">${esc(S.memo[it.id] || '')}</textarea>`;
  }
  let foot;
  if (!done) {
    if (it.type === 'ox') foot = '<div class="ox"><button class="o" data-act="ans" data-v="O" aria-label="O 옳다">O</button><button class="x" data-act="ans" data-v="X" aria-label="X 틀리다">X</button></div>';
    else foot = '<div class="mc">' + '①②③④⑤'.split('').map((c) => `<button data-act="ans" data-v="${c}">${c}</button>`).join('') + '</div>';
    foot += '<button class="skip" data-act="skip">건너뛰기</button>';
  } else {
    const pick = s.ans[it.id];
    const cls = (v) => (v === it.a ? 'right' : v === pick ? 'wrongpick' : '');
    const btns = it.type === 'ox'
      ? `<div class="ox done"><button class="o ${cls('O')}" disabled>O</button><button class="x ${cls('X')}" disabled>X</button></div>`
      : '<div class="mc done">' + '①②③④⑤'.split('').map((c) => `<button class="${cls(c)}" disabled>${c}</button>`).join('') + '</div>';
    foot = btns + `<button class="btn pri block" style="margin-top:10px" data-act="next">${s.idx + 1 >= total ? '결과 보기' : '다음 ›'}</button>`;
  }
  root.innerHTML = `
    <div class="s-head">
      <button class="ic" data-act="exit" aria-label="나가기">✕</button>
      <div class="ttl"><b>${s.idx + 1} / ${total}</b>${esc(s.label)}</div>
      ${it.type === 'calc' ? '<button class="ic" data-act="calc" aria-label="계산기">▦</button>' : ''}
      <button class="ic" data-act="prev" aria-label="이전" ${s.idx ? '' : 'disabled style="opacity:.3"'}>‹</button>
      <button class="ic ${starOn ? 'on' : ''}" data-act="star" aria-label="별표">${starOn ? '★' : '☆'}</button>
    </div>
    <div class="s-prog"><i style="width:${(s.idx / total) * 100}%"></i></div>
    ${S.settings.timer && it.type === 'ox' && !done ? '<div class="s-timer" role="timer"><span><i></i></span><b></b></div>' : ''}
    <div class="s-body">${body}</div>
    <div class="s-foot">${foot}</div>`;
  syncTimer(it, done);
}

function renderSummary(root, s) {
  const ans = s.ids.filter((id) => s.ans[id]);
  const okN = ans.filter((id) => s.ok[id]).length;
  const wrongIds = ans.filter((id) => !s.ok[id]);
  root.innerHTML = `
    <div class="s-head"><button class="ic" data-act="exit" aria-label="닫기">✕</button><div class="ttl"><b>결과</b>${esc(s.label)}</div><span style="width:40px"></span></div>
    <div class="s-body">
      <div class="stat"><div><b>${ans.length}</b><span>푼 문제</span></div><div><b>${okN}</b><span>정답</span></div><div><b>${pct(okN, ans.length)}%</b><span>정답률</span></div></div>
      ${wrongIds.length ? `<h2>틀린 문제 ${wrongIds.length}개</h2><div class="sum-list">${wrongIds.map((id) => { const it = ITEM.get(id); return `<button class="hit" data-act="peek" data-id="${esc(id)}"><div class="sub">${esc(it.ch)}</div><div class="t">${esc(plain(it.q).slice(0, 90))}</div></button>`; }).join('')}</div>` : '<div class="empty">모두 맞혔어요.</div>'}
    </div>
    <div class="s-foot">
      ${wrongIds.length ? '<button class="btn pri block" data-act="retry">틀린 문제 다시 풀기</button>' : ''}
      <button class="btn block" style="margin-top:8px" data-act="exit-clear">닫기</button>
    </div>`;
}

// ---------- 탭 렌더 ----------
function render() {
  applyTheme();
  const subs = subjList();
  if (!subs.length) {
    $('#main').innerHTML = `<div class="card"><b>문제 파일을 불러와 주세요</b>
      <p class="sub" style="margin:8px 0 12px">처음 한 번만 「세무사OX-문제.json」 파일을 선택하면, 이후에는 인터넷 없이 사용할 수 있어요. 파일은 이 기기 밖으로 전송되지 않습니다.</p>
      <button class="btn pri block" data-act="import-data">문제 파일 선택</button>${dataInput}</div>`;
    return;
  }
  if (!SUBJECTS[S.ui.subj]) S.ui.subj = subs[0].id;
  $('#subj').innerHTML = subs.map((s) => `<button class="chip ${s.id === S.ui.subj ? 'on' : ''}" data-act="subj" data-id="${s.id}">${esc(s.name)}</button>`).join('');
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.ui.tab));
  const m = $('#main');
  const keepScroll = m.dataset.tab === S.ui.tab ? m.scrollTop : 0;
  const fn = { solve: () => renderStart('ox'), calc: () => renderStart('calc'), review: renderReview, find: renderFind, stats: renderStats }[S.ui.tab];
  m.innerHTML = fn(); m.dataset.tab = S.ui.tab; m.scrollTop = keepScroll;
  if (S.ui.tab === 'find') bindSearch();
}

const orderChips = () => `<div class="seg" role="group" aria-label="출제 순서">${[['seq', '순서대로'], ['rand', '무작위'], ['unsolved', '안 푼 문제만']].map(([v, t]) => `<button class="${S.settings.order === v ? 'on' : ''}" data-act="order" data-v="${v}">${t}</button>`).join('')}</div>`;

function resumeCard(type) {
  const s = S.session;
  if (!s || s.type !== type || s.idx >= s.ids.length) return '';
  return `<div class="card tint"><div class="sub">이어 풀기</div><div style="font-weight:700;margin:2px 0 10px">${esc(s.label)} · ${s.idx + 1} / ${s.ids.length}</div><button class="btn pri block" data-act="resume">이어서 풀기</button></div>`;
}

function renderStart(type) {
  const sj = curSubj(), items = listOf(sj, type), st = stat(items);
  const name = type === 'ox' ? 'OX' : '계산·객관식';
  if (!items.length) return `<div class="empty">${esc(sj.name)} ${name} 문제는 아직 없습니다.<br>원본 파일을 추가하면 자동으로 표시됩니다.</div>`;
  return `${resumeCard(type)}
    <div class="card">
      <div class="row" style="margin-bottom:10px"><b class="grow">${esc(sj.name)} ${name}</b><span class="sub">${fmt(st.total)}문제</span></div>
      <div class="stat"><div><b>${fmt(st.solved)}</b><span>푼 문제</span></div><div><b>${pct(st.cor, st.att)}%</b><span>정답률</span></div><div><b>${fmt(st.wrong)}</b><span>오답</span></div></div>
      <div class="bar" style="margin:12px 0"><i style="width:${pct(st.solved, st.total)}%"></i></div>
      ${orderChips()}
      <button class="btn pri block" style="margin-top:12px" data-act="start-all" data-type="${type}">${esc(sj.name)} 전체 풀기</button>
      <button class="btn block" style="margin-top:8px" data-act="goto-find" data-type="${type}">단원 골라서 풀기</button>
    </div>
    ${type === 'calc' ? '<p class="sub">풀이 화면 상단의 ▦ 버튼으로 계산기를 열 수 있어요.</p>' : ''}`;
}

function typeToggle() {
  return `<div class="seg" style="margin:6px 0 10px">${[['ox', 'OX'], ['calc', '계산·객관식']].map(([v, t]) => `<button class="${S.ui.ftype === v ? 'on' : ''}" data-act="ftype" data-v="${v}">${t}</button>`).join('')}</div>`;
}

function renderReview() {
  const sj = curSubj(), type = S.ui.ftype, items = listOf(sj, type);
  const W = items.filter((it) => S.rec[it.id] && S.rec[it.id].wrong), T = items.filter((it) => S.star[it.id]);
  const U = items.filter((it) => (S.rec[it.id] && S.rec[it.id].wrong) || S.star[it.id]);
  const btn = (k, label, n) => `<button class="btn ${n ? 'pri' : ''} block" style="margin-top:8px" data-act="review" data-k="${k}">${label} <span class="badge">${n}</span></button>`;
  return `${typeToggle()}${resumeCard(type)}
    <div class="card">
      <div class="row"><b class="grow">${esc(sj.name)} 복습</b></div>
      <p class="sub" style="margin:4px 0 10px">틀린 문제는 복습에서 ${S.settings.grad}번 연속 맞히면 오답 목록에서 빠집니다. 틀리면 연속 횟수가 0으로 돌아갑니다.</p>
      ${orderChips()}
      ${btn('wrong', '오답 문제 풀기', W.length)}${btn('star', '별표 문제 풀기', T.length)}${btn('both', '오답 + 별표 풀기', U.length)}
    </div>
    ${W.length ? `<h2>오답이 많은 단원</h2>${topUnits(W)}` : '<div class="empty">오답이 없어요.</div>'}`;
}
function topUnits(list) {
  const m = new Map();
  for (const it of list) { const k = it.ch + '|' + it.u; m.set(k, (m.get(k) || { it, n: 0 })); m.get(k).n++; }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 6).map(({ it, n }) => `<div class="unit" style="border:0;border-bottom:1px solid var(--line)"><span class="nm">${esc(it.ch)}${it.u && it.u !== it.ch.split(' · ').pop() ? ' › ' + esc(it.u) : ''}</span><span class="badge w">${n}</span></div>`).join('');
}

function unitRow(label, items, ch, u, type, right) {
  const { wrong: w, star } = stat(items);
  const data = `data-ch="${esc(ch)}" data-u="${esc(u)}" data-type="${type}"`;
  return `<div class="unit-row"><button class="unit" data-act="start-ids" ${data}><span class="nm">${label}</span>${right}</button>${w || star ? `<div class="ubtns">${w ? `<button class="wbtn" data-act="start-wrong" ${data}>오답 ${w} 풀기</button>` : ''}${star ? `<button class="wbtn star" data-act="start-star" ${data}>★ ${star} 풀기</button>` : ''}</div>` : ''}</div>`;
}

function renderFind() {
  const sj = curSubj(), type = S.ui.ftype, items = listOf(sj, type);
  const books = [...new Set(items.map(book).filter(Boolean))];
  if (S.ui.book && !books.includes(S.ui.book)) S.ui.book = '';
  const shown = items.filter((it) => !S.ui.book || book(it) === S.ui.book);
  const groups = new Map();
  for (const it of shown) {
    if (!groups.has(it.ch)) groups.set(it.ch, new Map());
    const g = groups.get(it.ch);
    if (!g.has(it.u)) g.set(it.u, []);
    g.get(it.u).push(it);
  }
  let html = `${typeToggle()}<input id="q" class="search" type="search" placeholder="키워드 검색 (문제와 해설)" autocomplete="off" value="${esc(S.ui.q || '')}">
    <div id="results"></div><div id="tree">`;
  if (books.length > 1) html += `<div id="books" style="display:flex;gap:8px;overflow-x:auto;margin:10px 0">${['', ...books].map((b) => `<button class="chip ${S.ui.book === b ? 'on' : ''}" data-act="book" data-v="${esc(b)}">${b || '전체'}</button>`).join('')}</div>`;
  html += `<div class="row" style="margin:6px 0">${orderChips().replace('<div class="seg"', '<div class="seg grow"')}</div>`;
  if (!items.length) return html + '<div class="empty">문제가 없습니다.</div></div>';
  for (const [ch, units] of groups) {
    const all = [...units.values()].flat(), st = stat(all);
    html += `<details><summary><span class="grow">${esc(ch)}</span><span class="badge">${st.solved}/${st.total}</span>${st.wrong ? `<span class="badge w">오답 ${st.wrong}</span>` : ''}</summary>`;
    html += unitRow('<b>이 장 전체 풀기</b>', all, ch, '', type, `<span class="sub">${st.total}문제 ›</span>`);
    if (units.size > 1 || [...units.keys()][0] !== ch.split(' · ').pop()) {
      for (const [u, arr] of units) {
        const s2 = stat(arr);
        html += unitRow(esc(u), arr, ch, u, type, `<span class="badge">${s2.solved}/${s2.total}</span>`);
      }
    }
    html += '</details>';
  }
  return html + '</div>';
}

let searchT;
function bindSearch() {
  const q = $('#q');
  const run = () => doSearch(q.value);
  q.addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(run, 180); });
  if (q.value.trim()) run();
}
let lastHits = [];
function doSearch(raw) {
  S.ui.q = raw;
  const terms = raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const box = $('#results'), tree = $('#tree');
  if (!terms.length) { box.innerHTML = ''; tree.hidden = false; return; }
  tree.hidden = true;
  const sj = curSubj(), items = listOf(sj, S.ui.ftype);
  const hits = items.filter((it) => { const t = (plain(it.q) + ' ' + plain(it.e) + ' ' + it.u).toLowerCase(); return terms.every((w) => t.includes(w)); });
  lastHits = hits;
  const rawTerms = raw.trim().split(/\s+/).filter(Boolean);
  box.innerHTML = `<div class="row" style="margin:12px 0 4px"><b class="grow">검색 결과 ${fmt(hits.length)}개</b>${hits.length ? '<button class="btn sm pri" data-act="start-hits">모두 풀기</button>' : ''}</div>` +
    (hits.slice(0, 80).map((it, i) => {
      const txt = plain(it.q); const k = txt.toLowerCase().indexOf(terms[0]);
      const snip = k > 60 ? '…' + txt.slice(k - 40, k + 100) : txt.slice(0, 130);
      return `<button class="hit" data-act="start-hit" data-i="${i}"><div class="sub">${esc(it.ch)}${it.u ? ' › ' + esc(it.u) : ''}</div><div class="t">${highlight(snip, rawTerms)}</div></button>`;
    }).join('') || '<div class="empty">검색 결과가 없습니다.</div>') +
    (hits.length > 80 ? '<div class="sub" style="padding:10px 0">상위 80개만 표시합니다. 「모두 풀기」를 누르면 전체 결과를 풉니다.</div>' : '');
}

function renderStats() {
  const sj = curSubj();
  let html = '';
  const days = lastDays(7), streak = streakDays();
  const lastB = S.lastBackup ? Math.floor((Date.now() - S.lastBackup) / 864e5) : null;
  const hasRec = Object.keys(S.rec).length > 0;
  if (hasRec && (lastB === null || lastB >= 14)) html += `<div class="banner">${lastB === null ? '아직 백업한 적이 없어요.' : `마지막 백업이 ${lastB}일 전이에요.`} 기록은 이 기기에만 저장되니 아래에서 백업해 두세요.</div>`;
  for (const type of ['ox', 'calc']) {
    const items = listOf(sj, type); if (!items.length) continue;
    const st = stat(items);
    html += `<div class="card"><div class="row"><b class="grow">${esc(sj.name)} ${type === 'ox' ? 'OX' : '계산·객관식'}</b><span class="sub">${fmt(st.solved)} / ${fmt(st.total)}</span></div>
      <div class="bar" style="margin:8px 0 10px"><i style="width:${pct(st.solved, st.total)}%"></i></div>
      <div class="stat"><div><b>${pct(st.cor, st.att)}%</b><span>정답률</span></div><div><b>${fmt(st.wrong)}</b><span>오답</span></div><div><b>${fmt(st.star)}</b><span>별표</span></div></div>`;
    const by = new Map();
    for (const it of items) { const k = it.ch; if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
    html += '<div style="margin-top:12px">' + [...by].map(([ch, arr]) => { const s2 = stat(arr); return `<div style="margin:8px 0"><div class="row"><span class="grow sub">${esc(ch)}</span><span class="sub">${s2.solved}/${s2.total}${s2.att ? ` · ${pct(s2.cor, s2.att)}%` : ''}</span></div><div class="bar ${s2.att && pct(s2.cor, s2.att) < 60 ? 'w' : ''}"><i style="width:${pct(s2.solved, s2.total)}%"></i></div></div>`; }).join('') + '</div></div>';
    const weak = weakUnits(items);
    if (weak.length) html += `<div class="card"><b>약점 단원</b><span class="sub"> (5번 이상 푼 단원 중 정답률이 낮은 순)</span>${weak.map((w) => `<button class="unit" style="padding:10px 0" data-act="start-ids" data-ch="${esc(w.ch)}" data-u="${esc(w.u)}" data-type="${type}"><span class="nm">${esc(w.ch)}${w.u && w.u !== w.ch.split(' · ').pop() ? ' › ' + esc(w.u) : ''}</span><span class="badge w">${w.rate}%</span></button>`).join('')}</div>`;
  }
  const mx = Math.max(1, ...days.map((d) => d.n));
  html += `<div class="card"><div class="row"><b class="grow">최근 7일</b><span class="sub">연속 학습 ${streak}일</span></div>
    <div class="days">${days.map((d) => `<div><i style="height:${Math.round((d.n / mx) * 44)}px"></i>${d.n || ''}<br>${d.label}</div>`).join('')}</div></div>`;
  html += `<div class="card"><b>문제 파일</b>
    <p class="sub" style="margin:6px 0 10px">${BUNDLE.subjects.map((s) => `${esc(s.name)} ${fmt(s.ox.length + s.calc.length)}문제`).join(' · ')}<br>만든 날짜: ${new Date(BUNDLE.made).toLocaleDateString('ko-KR')}</p>
    <button class="btn block" data-act="import-data">문제 파일 바꾸기</button>${dataInput}</div>`;
  html += `<div class="card"><b>설정</b>
    <div class="sub" style="margin:10px 0 4px">화면 테마</div>
    <div class="seg">${[['light', '라이트'], ['dark', '다크'], ['auto', '자동']].map(([v, t]) => `<button class="${S.settings.theme === v ? 'on' : ''}" data-act="set" data-k="theme" data-v="${v}">${t}</button>`).join('')}</div>
    <div class="sub" style="margin:10px 0 4px">글자 크기</div>
    <div class="seg">${[['s', '작게'], ['m', '보통'], ['l', '크게'], ['xl', '아주 크게']].map(([v, t]) => `<button class="${S.settings.fs === v ? 'on' : ''}" data-act="set" data-k="fs" data-v="${v}">${t}</button>`).join('')}</div>
    <div class="sub" style="margin:10px 0 4px">오답 졸업 기준 (연속 정답 횟수)</div>
    <div class="seg">${[1, 2, 3, 4, 5].map((v) => `<button class="${S.settings.grad === v ? 'on' : ''}" data-act="set" data-k="grad" data-v="${v}">${v}번</button>`).join('')}</div>
    <div class="sub" style="margin:10px 0 4px">OX 문제당 시간 제한 (시간 초과는 오답)</div>
    <div class="seg">${[[0, '끄기'], [10, '10초'], [30, '30초']].map(([v, t]) => `<button class="${(S.settings.timer ? S.settings.sec : 0) === v ? 'on' : ''}" data-act="limit" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="card"><b>백업 / 복원</b>
    <p class="sub" style="margin:6px 0 10px">기록은 이 기기의 브라우저에만 저장됩니다. 휴대폰과 PC 사이 자동 동기화는 없어요. 기기를 바꾸거나 브라우저 데이터를 지우기 전에 백업하세요.${S.lastBackup ? `<br>마지막 백업: ${new Date(S.lastBackup).toLocaleDateString('ko-KR')}` : ''}</p>
    <div class="row wrap"><button class="btn grow" data-act="export">백업 파일 저장</button><button class="btn grow" data-act="import">백업 불러오기</button></div>
    <input id="file" type="file" accept="application/json,.json" hidden>
    ${deferredInstall ? '<button class="btn pri block" style="margin-top:10px" data-act="install">홈 화면에 앱 설치</button>' : '<p class="sub" style="margin-top:10px">앱 설치: 크롬 메뉴(⋮) → 「홈 화면에 추가」 또는 「앱 설치」</p>'}
    <button class="btn danger block" style="margin-top:10px" data-act="reset">모든 기록 지우기</button></div>`;
  return html;
}
function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = d.toLocaleDateString('sv'); out.push({ n: (S.days[k] || {}).n || 0, label: `${d.getMonth() + 1}/${d.getDate()}` }); }
  return out;
}
function streakDays() {
  let n = 0; const d = new Date();
  if (!(S.days[d.toLocaleDateString('sv')] || {}).n) d.setDate(d.getDate() - 1);
  while ((S.days[d.toLocaleDateString('sv')] || {}).n) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function weakUnits(items) {
  const m = new Map();
  for (const it of items) {
    const r = S.rec[it.id]; if (!r || !r.n) continue;
    const k = it.ch + '|' + it.u; const o = m.get(k) || { ch: it.ch, u: it.u, att: 0, cor: 0 };
    o.att += r.n; o.cor += r.c; m.set(k, o);
  }
  return [...m.values()].filter((o) => o.att >= 5).map((o) => ({ ...o, rate: pct(o.cor, o.att) })).filter((o) => o.rate < 80).sort((a, b) => a.rate - b.rate).slice(0, 5);
}

// ---------- 계산기 ----------
let calcExpr = '', calcRes = '';
function openCalc() {
  const keys = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '⌫', '='];
  $('#sheet').hidden = false;
  $('#sheet').innerHTML = `<div class="calc" role="dialog" aria-label="계산기"><div class="scr"><div class="ex" id="cex"></div><div class="rs" id="crs"></div></div>
    <div class="keys">${keys.map((k) => `<button class="${'÷×−+'.includes(k) ? 'op' : k === '=' ? 'eq' : ''}" data-act="ck" data-k="${k}">${k}</button>`).join('')}</div>
    <button class="btn block" style="margin-top:10px" data-act="calc-close">닫기</button></div>`;
  updCalc();
}
function evalExpr(s) {
  const e = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!/^[0-9+\-*/().\s]+$/.test(e) || !e.trim()) return '';
  try { const v = Function('"use strict";return (' + e + ')')(); return Number.isFinite(v) ? v : ''; } catch (err) { return ''; }
}
function updCalc() {
  $('#cex').textContent = calcExpr || ' ';
  const v = evalExpr(calcExpr);
  $('#crs').textContent = calcRes !== '' ? calcRes : (v === '' ? '0' : fmt(Math.round(v * 1e6) / 1e6));
}
function calcKey(k) {
  if (k === 'C') { calcExpr = ''; calcRes = ''; }
  else if (k === '⌫') { calcExpr = calcExpr.slice(0, -1); calcRes = ''; }
  else if (k === '=') { const v = evalExpr(calcExpr); if (v !== '') { calcRes = fmt(Math.round(v * 1e6) / 1e6); calcExpr = String(Math.round(v * 1e6) / 1e6); } }
  else { if (calcRes !== '' && /[0-9.(]/.test(k)) calcExpr = ''; calcRes = ''; calcExpr += k; }
  updCalc();
}

// ---------- 백업 ----------
function exportData() {
  const data = { app: 'sema-ox', v: 1, exported: new Date().toISOString(), rec: S.rec, star: S.star, memo: S.memo, days: S.days, settings: S.settings };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `세무사OX-백업-${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  S.lastBackup = Date.now(); save(true); toast('백업 파일을 저장했어요.'); render();
}
function importData(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const j = JSON.parse(fr.result);
      if (j.app !== 'sema-ox' || !j.rec) throw new Error('형식');
      if (!confirm(`백업 파일(${(j.exported || '').slice(0, 10)})로 현재 기록을 덮어씁니다. 계속할까요?`)) return;
      S.rec = j.rec; S.star = j.star || {}; S.memo = j.memo || {}; S.days = j.days || {};
      S.settings = { ...S.settings, ...(j.settings || {}) }; S.session = null; save(true); toast('불러왔어요.'); render();
    } catch (e) { toast('올바른 백업 파일이 아니에요.'); }
  };
  fr.readAsText(file);
}

// ---------- 이벤트 ----------
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; if (S.ui.tab === 'stats') render(); });

const unitItems = (ch, u, type) => listOf(curSubj(), type).filter((it) => it.ch === ch && (!u || it.u === u));
const ACT = {
  tab: (el) => { S.ui.tab = el.dataset.tab; if (S.ui.tab === 'solve') S.ui.ftype = 'ox'; if (S.ui.tab === 'calc') S.ui.ftype = 'calc'; save(); render(); },
  subj: (el) => { S.ui.subj = el.dataset.id; S.ui.book = ''; save(); render(); },
  order: (el) => { S.settings.order = el.dataset.v; save(); render(); },
  ftype: (el) => { S.ui.ftype = el.dataset.v; S.ui.book = ''; save(); render(); },
  book: (el) => { S.ui.book = el.dataset.v; save(); render(); },
  set: (el) => { const v = el.dataset.v; const k = el.dataset.k; S.settings[k] = k === 'grad' ? +v : v; save(); render(); },
  limit: (el) => { const v = +el.dataset.v; S.settings.timer = v > 0; if (v) S.settings.sec = v; save(); render(); },
  'start-all': (el) => { const sj = curSubj(); startSession(listOf(sj, el.dataset.type), `${sj.name} 전체`, el.dataset.type); },
  'goto-find': (el) => { S.ui.ftype = el.dataset.type; S.ui.tab = 'find'; render(); },
  'start-ids': (el) => { const t = el.dataset.type; startSession(unitItems(el.dataset.ch, el.dataset.u, t), el.dataset.u || el.dataset.ch, t); },
  'start-wrong': (el) => {
    const { ch, u, type } = el.dataset;
    let items = unitItems(ch, u, type).filter((it) => S.rec[it.id] && S.rec[it.id].wrong);
    if (S.settings.order === 'rand') items = shuffle(items);
    startSession(items, `${u || ch} · 오답`, type, { keepOrder: true });
  },
  'start-star': (el) => {
    const { ch, u, type } = el.dataset;
    let items = unitItems(ch, u, type).filter((it) => S.star[it.id]);
    if (S.settings.order === 'rand') items = shuffle(items);
    startSession(items, `${u || ch} · 별표`, type, { keepOrder: true });
  },
  'start-hits': () => startSession(lastHits, '검색 결과', S.ui.ftype, { keepOrder: true }),
  'start-hit': (el) => { const i = +el.dataset.i; startSession(lastHits.slice(i), '검색 결과', S.ui.ftype, { keepOrder: true }); },
  review: (el) => {
    const sj = curSubj(), type = S.ui.ftype, k = el.dataset.k;
    const items = listOf(sj, type).filter((it) => { const w = S.rec[it.id] && S.rec[it.id].wrong, s = S.star[it.id]; return k === 'wrong' ? w : k === 'star' ? s : (w || s); });
    const prev = S.settings.order; if (prev === 'unsolved') S.settings.order = 'seq';
    startSession(items, { wrong: '오답 복습', star: '별표 복습', both: '오답+별표 복습' }[k], type);
    S.settings.order = prev;
  },
  resume: () => renderSession(),
  ans: (el) => answer(el.dataset.v),
  next: () => go(1), prev: () => go(-1), skip: () => go(1),
  star: () => { const it = curItem(); if (!it) return; S.star[it.id] ? delete S.star[it.id] : (S.star[it.id] = 1); save(); renderSession(); },
  exit: () => closeSession(false),
  'exit-clear': () => closeSession(true),
  retry: () => { const s = S.session; const items = s.ids.filter((id) => s.ans[id] && !s.ok[id]).map((id) => ITEM.get(id)); startSession(items, '틀린 문제 다시 풀기', s.type, { keepOrder: true }); },
  peek: (el) => { const it = ITEM.get(el.dataset.id); startSession([it], '문제 확인', it.type, { keepOrder: true }); },
  calc: openCalc, 'calc-close': () => { $('#sheet').hidden = true; },
  ck: (el) => calcKey(el.dataset.k),
  export: exportData,
  import: () => $('#file').click(),
  'import-data': () => $('#datafile').click(),
  install: async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); },
  reset: () => { if (confirm('풀이 기록, 오답, 별표, 메모를 모두 지웁니다. 되돌릴 수 없어요. 계속할까요?') && confirm('정말 지울까요? 백업을 먼저 받아 두는 것을 권합니다.')) { const st = S.settings, ui = S.ui; S = { ...defaults(), settings: st, ui }; save(true); render(); toast('기록을 지웠어요.'); } },
};
document.addEventListener('click', (e) => {
  if (e.target.id === 'sheet') { $('#sheet').hidden = true; return; }
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el);
});
document.addEventListener('change', (e) => { if (e.target.id === 'file' && e.target.files[0]) { importData(e.target.files[0]); e.target.value = ''; } });
document.addEventListener('change', (e) => { if (e.target.id === 'datafile' && e.target.files[0]) { importBundle(e.target.files[0]); e.target.value = ''; } });
document.addEventListener('input', (e) => { const id = e.target.dataset && e.target.dataset.memo; if (id) { const v = e.target.value; v ? (S.memo[id] = v) : delete S.memo[id]; save(); } });
document.addEventListener('keydown', (e) => {
  if (!S.session || $('#session').hidden || /^(TEXTAREA|INPUT)$/.test(e.target.tagName)) return;
  const it = curItem(); if (!it) return;
  const done = S.session.ans[it.id];
  if (!done && it.type === 'ox') { if (/^[oO]$/.test(e.key)) answer('O'); else if (/^[xX]$/.test(e.key)) answer('X'); }
  else if (!done && /^[1-5]$/.test(e.key)) answer('①②③④⑤'[+e.key - 1]);
  else if (done && (e.key === 'Enter' || e.key === 'ArrowRight' || e.key === ' ')) { e.preventDefault(); go(1); }
  if (e.key === 'ArrowLeft') go(-1);
});

// ---------- 시작 ----------
(async function init() {
  applyTheme();
  try { BUNDLE = await idb('readonly', (st) => st.get('bundle')); } catch (e) { toast('저장된 문제를 읽지 못했어요.'); }
  for (const s of (BUNDLE && BUNDLE.subjects) || []) SUBJECTS[s.id] = s;
  for (const sj of Object.values(SUBJECTS)) {
    for (const it of sj.ox) { it.type = 'ox'; it.subj = sj.id; ITEM.set(it.id, it); }
    for (const it of sj.calc) { it.type = 'calc'; it.subj = sj.id; ITEM.set(it.id, it); }
  }
  if (BUNDLE && S.session && !S.session.ids.every((id) => ITEM.has(id))) S.session.ids = S.session.ids.filter((id) => ITEM.has(id));
  if (S.session && S.session.idx >= S.session.ids.length) S.session = null;
  render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
