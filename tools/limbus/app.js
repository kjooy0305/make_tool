/* 림버스 키워드 덱. 서버 없이 localStorage 에 저장, JSON 내보내기/들여보내기로 기기 간 이동. */
(() => {
const SINNERS = window.LB_SINNERS, EGOG = window.LB_EGO_GRADES;
const KEY = 'limbus_keyword_deck_v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s ?? '').trim();
const slug = s => norm(s).toLowerCase().replace(/\s+/g, '');
const uid = (kind, name, sinner = '') => `${kind}:${slug(name)}|${slug(sinner)}`;

/* ---------- 상태 ---------- */
function blank() {
  return { v: 1, updated: 0,
    keywords: window.LB_SEED_KEYWORDS.map(n => ({ id: uid('k', n), name: n, alias: [] })),
    packs: [], identities: [], egos: [], gifts: [], decks: [] };
}
let S = (() => { try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) return Object.assign(blank(), j); } catch (e) {} return blank(); })();
let ui = { tab: 'deck', deck: null, q: '', kw: '', own: false };
function save() { S.updated = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('저장 공간이 부족하거나 막혀 있습니다. 내보내기로 백업하세요.'); } }
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2600); }
const by = (arr, id) => arr.find(x => x.id === id);
const kwNames = () => S.keywords.map(k => k.name);

/* ---------- 키워드·팩 자동 매칭 ---------- */
function kwFind(text) { // 문장 속에서 키워드(이름·별칭)를 찾는다
  const t = norm(text), out = [];
  for (const k of S.keywords) if ([k.name, ...(k.alias || [])].some(a => a && t.includes(a))) out.push(k.name);
  return out;
}
function kwList(text) { // 쉼표/공백으로 적은 키워드를 정식 이름으로
  const out = [];
  for (const w of norm(text).split(/[,，、/\s]+/).filter(Boolean)) {
    const k = S.keywords.find(k => k.name === w || (k.alias || []).includes(w));
    if (k) out.push(k.name); else { S.keywords.push({ id: uid('k', w), name: w, alias: [] }); out.push(w); }
  }
  return [...new Set(out)];
}
function packByName(name, create = true) {
  const n = norm(name); if (!n) return null;
  const p = S.packs.find(p => slug(p.name) === slug(n) || slug(p.name).includes(slug(n)) && n.length >= 2 || slug(n).includes(slug(p.name)) && p.name.length >= 2);
  if (p) return p.id;
  if (!create) return null;
  const np = { id: uid('p', n), name: n, note: '' }; S.packs.push(np); return np.id;
}

/* ---------- 덱 계산 ---------- */
function newDeck(name) {
  return { id: 'd:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: name || '새 덱', main: '', packs: [], pickN: 3,
    slots: SINNERS.map(s => ({ sinner: s, identity: '', egos: [] })) };
}
function deck() {
  if (!S.decks.length) { S.decks.push(newDeck('키워드 덱 1')); save(); }
  let d = by(S.decks, ui.deck) || S.decks[0]; ui.deck = d.id;
  d.slots = SINNERS.map(s => d.slots.find(x => x.sinner === s) || { sinner: s, identity: '', egos: [] });
  return d;
}
// 한 칸이 가진 키워드: 인격 자체 + 장착 에고가 주는 키워드 + 특정 에고 장착 시 인격이 얻는 키워드
function slotKw(sl) {
  const id = by(S.identities, sl.identity), egs = sl.egos.map(e => by(S.egos, e)).filter(Boolean);
  const own = new Set(id ? id.keywords : []), added = new Set(), egoOwn = new Set();
  for (const e of egs) { (e.addKw || []).forEach(k => { if (!own.has(k)) added.add(k); }); (e.keywords || []).forEach(k => egoOwn.add(k)); }
  if (id) for (const c of id.cond || []) if (egs.some(e => slug(e.name) === slug(c.ego)) && !own.has(c.kw)) added.add(c.kw);
  return { own, added, egoOwn };
}
function slotHit(sl, k) { const s = slotKw(sl); return s.own.has(k) ? 2 : s.added.has(k) ? 1 : 0; }
function gifts(k) { return S.gifts.filter(g => g.keyword === k); }
function covered(k, packIds) { // 선택한 팩에서 얻을 수 있는 해당 키워드 전용 기프트
  const set = new Set(packIds); return gifts(k).filter(g => (g.packs || []).some(p => set.has(p)));
}
function autoPacks(k, n) { // 새로 얻는 기프트가 가장 많은 팩부터 욕심내서 고른다
  const all = gifts(k), got = new Set(), pick = [];
  while (pick.length < n) {
    let best = null, bn = 0;
    for (const p of S.packs) { if (pick.includes(p.id)) continue; const c = all.filter(g => !got.has(g.id) && (g.packs || []).includes(p.id)).length; if (c > bn) { bn = c; best = p.id; } }
    if (!best) break; pick.push(best); all.forEach(g => (g.packs || []).includes(best) && got.add(g.id));
  }
  return pick;
}
function autoFill(d) { // 보유 우선으로 키워드에 가장 맞는 인격·에고 고르기
  const k = d.main; if (!k) return toast('먼저 덱 키워드를 고르세요.');
  const hasOwn = S.identities.some(i => i.own);
  for (const sl of d.slots) {
    const ids = S.identities.filter(i => i.sinner === sl.sinner && (!hasOwn || i.own));
    const egos = S.egos.filter(e => e.sinner === sl.sinner && (!S.egos.some(x => x.own) || e.own));
    const egoPick = {};
    for (const g of EGOG) { const c = egos.filter(e => e.grade === g).sort((a, b) => egoScore(b, k) - egoScore(a, k))[0]; if (c && egoScore(c, k) > 0) egoPick[g] = c.id; }
    let best = null, bs = -1, bEgos = [];
    for (const i of ids.length ? ids : [null]) {
      const tmp = { identity: i ? i.id : '', egos: Object.values(egoPick) };
      const sc = slotHit(tmp, k) * 10 + (i ? 0 : -1) + (i && i.keywords.includes(k) ? 1 : 0);
      if (sc > bs) { bs = sc; best = i; bEgos = tmp.egos; }
    }
    sl.identity = best ? best.id : ''; sl.egos = bEgos;
  }
  d.packs = autoPacks(k, d.pickN); save(); render();
  toast('보유 표시한 것을 우선해서 채웠습니다.');
}
const egoScore = (e, k) => (e.keywords.includes(k) ? 2 : 0) + ((e.addKw || []).includes(k) ? 3 : 0);

/* ---------- 화면 ---------- */
const TABS = [['deck','덱 편성'],['identity','인격'],['ego','에고'],['gift','에고 기프트'],['meta','키워드·팩'],['data','데이터']];
function render() {
  $('#tabs').innerHTML = TABS.map(([id, n]) => `<button class="chip" data-act="tab" data-v="${id}" aria-pressed="${ui.tab === id}">${n}</button>`).join('');
  $('#view').innerHTML = ({ deck: vDeck, identity: () => vList('identity'), ego: () => vList('ego'), gift: () => vList('gift'), meta: vMeta, data: vData })[ui.tab]();
}
const kchips = (arr, hit, add = []) => (arr || []).map(k => `<span class="k${k === hit ? ' hit' : ''}">${esc(k)}</span>`).join('') + (add || []).map(k => `<span class="k add${k === hit ? ' hit' : ''}" title="장착으로 추가">+${esc(k)}</span>`).join('');
const opts = (list, cur, ph) => `<option value="">${esc(ph)}</option>` + list.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');

function vDeck() {
  const d = deck(), k = d.main;
  const kw = kwNames();
  const hits = k ? d.slots.filter(sl => slotHit(sl, k)).length : 0;
  const gl = k ? gifts(k) : [], cov = k ? covered(k, d.packs) : [];
  const noPack = gl.filter(g => !(g.packs || []).length).length;
  const slots = d.slots.map((sl, i) => {
    const ids = S.identities.filter(x => x.sinner === sl.sinner).sort((a, b) => (k ? (b.keywords.includes(k) - a.keywords.includes(k)) : 0) || (b.own - a.own));
    const egs = S.egos.filter(x => x.sinner === sl.sinner);
    const h = k ? slotHit(sl, k) : 0, s = slotKw(sl);
    return `<div class="slot"><b>${esc(sl.sinner)}</b><div class="body ${k ? (h ? 'ok' : 'no') : ''}">
      <select data-act="setId" data-i="${i}">${opts(ids.map(x => [x.id, `${x.own ? '● ' : ''}${x.name}${k && x.keywords.includes(k) ? ' ★' : ''}`]), sl.identity, ids.length ? '인격 선택' : '(등록된 인격 없음)')}</select>
      ${sl.identity || sl.egos.length ? `<div>${kchips([...s.own], k, [...s.added])}${[...s.egoOwn].length ? `<span class="mini"> 에고: </span>` + kchips([...s.egoOwn], k) : ''}</div>` : ''}
      <div class="egos">${egs.length ? egs.map(e => `<button class="chip" data-act="togEgo" data-i="${i}" data-e="${esc(e.id)}" aria-pressed="${sl.egos.includes(e.id)}" title="${esc(e.keywords.join(', '))}">${e.own ? '● ' : ''}${esc(e.name)} <span class="mini">${esc(e.grade)}</span>${(e.addKw || []).length ? ' +' : ''}</button>`).join('') : '<span class="mini">등록된 에고 없음</span>'}</div>
    </div></div>`;
  }).join('');
  const giftList = gl.map(g => { const ok = (g.packs || []).some(p => d.packs.includes(p)); return `<div class="gift ${ok ? '' : 'miss'}"><i>${ok ? '✓' : '·'}</i><span>${esc(g.name)}${g.tier ? ` <span class="mini">${esc(g.tier)}</span>` : ''}</span></div>`; }).join('');
  return `<div class="bar"><select data-act="pickDeck">${S.decks.map(x => `<option value="${esc(x.id)}"${x.id === d.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <button class="btn" data-act="newDeck">새 덱</button><button class="btn" data-act="renDeck">이름 변경</button><button class="btn" data-act="dupDeck">복제</button><button class="btn" data-act="delDeck">삭제</button></div>
  <div class="two"><div class="panel"><div class="bar"><h2>덱 키워드</h2>
      <select data-act="setMain">${opts(kw.map(n => [n, n]), k, '키워드 선택')}</select>
      <button class="btn" data-act="autoFill">보유 기준 자동 채우기</button><button class="btn" data-act="clearDeck">비우기</button></div>
    ${slots}</div>
  <div class="panel"><h2>전용 에고 기프트</h2>
    ${k ? `<div><span class="num big">${cov.length}</span> <span class="num">/ ${gl.length}</span> <span class="mini">선택한 팩에서 얻을 수 있는 수</span></div>
    <div class="mini">${k} 담당 ${hits}/12명${noPack ? ` · 팩 미입력 기프트 ${noPack}개` : ''}</div>` : '<div class="mini">덱 키워드를 고르면 계산됩니다.</div>'}
    <div class="bar"><label class="mini">고를 팩 수 <input type="number" min="1" max="20" value="${d.pickN}" data-act="pickN" style="width:64px"></label>
      <button class="btn" data-act="autoPack">팩 자동 매칭</button></div>
    <div class="egos">${S.packs.length ? S.packs.map(p => { const c = k ? gl.filter(g => (g.packs || []).includes(p.id)).length : 0; return `<button class="chip" data-act="togPack" data-p="${esc(p.id)}" aria-pressed="${d.packs.includes(p.id)}">${esc(p.name)}${k ? ` <span class="num">${c}</span>` : ''}</button>`; }).join('') : '<span class="mini">등록된 팩 없음 — 데이터 탭에서 추가</span>'}</div>
    <div class="scroll">${giftList || '<div class="mini">해당 키워드의 기프트가 아직 없습니다.</div>'}</div></div></div>`;
}

const KIND = { identity: ['인격', 'identities'], ego: ['에고', 'egos'], gift: ['에고 기프트', 'gifts'] };
function vList(kind) {
  const arr = S[KIND[kind][1]];
  const q = slug(ui.q);
  const rows = arr.filter(x => (!q || slug(x.name + (x.memo || '')).includes(q)) && (!ui.kw || (kind === 'gift' ? x.keyword === ui.kw : [...x.keywords, ...(x.addKw || []), ...(x.cond || []).map(c => c.kw)].includes(ui.kw))) && (!ui.own || kind === 'gift' || x.own))
    .sort((a, b) => (a.sinner || '').localeCompare(b.sinner || '', 'ko') || a.name.localeCompare(b.name, 'ko'));
  const html = rows.map(x => {
    if (kind === 'gift') return `<div class="row"><div class="grow"><span class="nm">${esc(x.name)}</span> <span class="k hit">${esc(x.keyword)}</span> <span class="mini">${esc(x.tier || '')}</span><br><span class="mini">팩: ${(x.packs || []).map(p => esc(by(S.packs, p)?.name || '?')).join(', ') || '미입력'}</span></div>
      <button class="btn" data-act="edit" data-k="gift" data-id="${esc(x.id)}">수정</button></div>`;
    return `<div class="row"><button class="chip" data-act="own" data-k="${kind}" data-id="${esc(x.id)}" aria-pressed="${!!x.own}">${x.own ? '보유' : '미보유'}</button>
      <div class="grow"><span class="nm">${esc(x.name)}</span> <span class="mini">${esc(x.sinner)} · ${esc(kind === 'identity' ? '★'.repeat(+x.grade || 0) : x.grade)}${x.sync ? ' · 동기화' + x.sync : ''}</span><br>${kchips(x.keywords, ui.kw, kind === 'ego' ? x.addKw : [])}${(x.cond || []).map(c => `<span class="k add" title="에고 장착 시">${esc(c.ego)}→+${esc(c.kw)}</span>`).join('')}${x.memo ? `<br><span class="mini">${esc(x.memo)}</span>` : ''}</div>
      <button class="btn" data-act="edit" data-k="${kind}" data-id="${esc(x.id)}">수정</button></div>`;
  }).join('');
  return `<div class="bar"><input type="text" class="search" style="flex:1;min-width:160px" placeholder="이름·메모 검색" value="${esc(ui.q)}" data-act="q">
    <select data-act="fkw">${opts(kwNames().map(n => [n, n]), ui.kw, '모든 키워드')}</select>
    ${kind === 'gift' ? '' : `<button class="chip" data-act="fown" aria-pressed="${ui.own}">보유만</button>`}
    <button class="btn" data-act="add" data-k="${kind}">+ ${KIND[kind][0]} 추가</button></div>
    <div class="mini">${rows.length} / ${arr.length}</div>
    <div>${html || `<div class="empty">${arr.length ? '조건에 맞는 항목이 없습니다.' : `${KIND[kind][0]} 데이터가 아직 없습니다. 추가하거나 '데이터' 탭에서 붙여넣기·들여보내기 하세요.`}</div>`}</div>`;
}

function vMeta() {
  return `<div class="two"><div class="panel"><div class="bar"><h2>키워드</h2><button class="btn" data-act="addKw">+ 키워드</button></div>
    ${S.keywords.map(k => `<div class="row"><span class="grow nm">${esc(k.name)} <span class="mini">${(k.alias || []).length ? '별칭: ' + esc(k.alias.join(', ')) : ''} · 기프트 ${gifts(k.name).length}</span></span>
      <button class="btn" data-act="editKw" data-id="${esc(k.id)}">수정</button></div>`).join('')}</div>
  <div class="panel"><div class="bar"><h2>팩</h2><button class="btn" data-act="addPack">+ 팩</button></div>
    ${S.packs.map(p => `<div class="row"><span class="grow nm">${esc(p.name)} <span class="mini">기프트 ${S.gifts.filter(g => (g.packs || []).includes(p.id)).length}${p.note ? ' · ' + esc(p.note) : ''}</span></span>
      <button class="btn" data-act="editPack" data-id="${esc(p.id)}">수정</button></div>`).join('') || '<div class="empty">팩이 없습니다.</div>'}</div></div>`;
}

const FMT = `#키워드
이름 | 별칭(쉼표)
#팩
이름 | 메모
#인격
이름 | 수감자 | 등급(1~3) | 키워드(쉼표) | 에고명>키워드; 에고명>키워드
#에고
이름 | 수감자 | 등급(ZAYIN~ALEPH) | 키워드(쉼표) | 장착 시 추가 키워드(쉼표)
#기프트
이름 | 키워드 | 티어 | 팩(쉼표) | 메모`;
function vData() {
  return `<div class="two"><div class="panel"><h2>기기 간 옮기기</h2>
    <p class="mini" style="margin:0">내보내기로 받은 파일을 다른 기기의 '들여보내기'에서 열면 같은 이름의 항목은 새 것으로 덮어쓰고, 없던 것은 추가됩니다. 항목 ID가 이름으로 정해져서 기기마다 따로 입력해도 합쳐집니다.</p>
    <div class="bar"><button class="btn" data-act="export">JSON 내보내기(파일)</button><label class="btn">파일 들여보내기<input type="file" accept=".json,application/json" data-act="importFile" hidden></label></div>
    <label class="mini" style="font-weight:700">JSON 텍스트로 옮기기 (파일 저장이 막힌 기기용)</label>
    <div class="bar"><button class="btn" data-act="copyJson">JSON 복사</button><button class="btn" data-act="importText">아래 칸의 JSON 들여보내기</button></div>
    <textarea id="jsonBox" placeholder="JSON 붙여넣기"></textarea>
    <div class="bar"><label class="chip"><input type="radio" name="mode" value="merge" checked> 합치기</label><label class="chip"><input type="radio" name="mode" value="replace"> 전체 교체</label></div></div>
  <div class="panel"><h2>붙여넣기로 데이터 넣기</h2>
    <p class="mini" style="margin:0">구역 이름(#인격 등) 아래에 한 줄에 하나씩. 구분은 | 또는 탭이라 표를 복사해 붙여도 됩니다. 키워드 칸이 비어 있으면 그 줄의 글에서 키워드를 자동으로 찾고, 팩 이름은 기존 팩과 자동으로 연결합니다(없으면 새로 만듦).</p>
    <pre class="fmt">${esc(FMT)}</pre>
    <textarea id="bulkBox" placeholder="여기에 붙여넣기"></textarea>
    <div class="bar"><button class="btn" data-act="bulk">반영하기</button></div>
    <hr style="width:100%;border:0;border-top:1px solid var(--ink)">
    <button class="btn" data-act="wipe">전체 초기화</button></div></div>`;
}

/* ---------- 편집 대화상자 ---------- */
function kwBox(name, sel) { return `<div class="kwbox">${kwNames().map(n => `<label class="chip" style="font-weight:400"><input type="checkbox" name="${name}" value="${esc(n)}"${(sel || []).includes(n) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div>`; }
function dlg(title, body, onOk, onDel) {
  const f = $('#dlgForm');
  f.innerHTML = `<div class="form"><h2 style="margin:0">${esc(title)}</h2>${body}<div class="bar"><button class="btn" value="ok" id="ok">저장</button><button class="btn" value="x">취소</button>${onDel ? '<button class="btn" type="button" id="del" style="margin-left:auto">삭제</button>' : ''}</div></div>`;
  const d = $('#dlg'); d.showModal();
  f.onsubmit = e => { if (e.submitter && e.submitter.id === 'ok') { if (onOk(new FormData(f)) === false) { e.preventDefault(); return; } save(); render(); } };
  if (onDel) $('#del').onclick = () => { if ($('#del').dataset.s) { onDel(); d.close(); save(); render(); } else { $('#del').dataset.s = 1; $('#del').textContent = '한 번 더 누르면 삭제'; } };
}
const val = (fd, n) => norm(fd.get(n));
const condText = a => (a || []).map(c => `${c.ego}>${c.kw}`).join('\n');
const parseCond = t => norm(t).split(/[\n;]+/).map(s => s.split('>').map(norm)).filter(a => a.length === 2 && a[0] && a[1]).map(([ego, kw]) => ({ ego, kw: kwList(kw)[0] })).filter(c => c.kw);
function editItem(kind, id) {
  const arr = S[KIND[kind][1]], cur = id ? by(arr, id) : null, x = cur || {};
  const sin = `<label>수감자<select name="sinner">${SINNERS.map(s => `<option${s === (x.sinner || ui.lastSinner) ? ' selected' : ''}>${s}</option>`).join('')}</select></label>`;
  let body, ok;
  if (kind === 'gift') {
    body = `<label>이름<input type="text" name="name" value="${esc(x.name)}" required></label>
      <label>전용 키워드<select name="kw">${opts(kwNames().map(n => [n, n]), x.keyword, '선택')}</select></label>
      <label>티어<input type="text" name="tier" value="${esc(x.tier)}" placeholder="예: 1, 2, 3, 4, EX"></label>
      <label>나오는 팩 (체크)</label><div class="kwbox">${S.packs.map(p => `<label class="chip" style="font-weight:400"><input type="checkbox" name="packs" value="${esc(p.id)}"${(x.packs || []).includes(p.id) ? ' checked' : ''}> ${esc(p.name)}</label>`).join('') || '<span class="mini">팩을 먼저 추가하세요</span>'}</div>
      <label>새 팩 이름 (쉼표로 여러 개)<input type="text" name="newpacks"></label>
      <label>메모<input type="text" name="memo" value="${esc(x.memo)}"></label>`;
    ok = fd => { const name = val(fd, 'name'), kw = val(fd, 'kw'); if (!name || !kw) { toast('이름과 키워드는 필수입니다.'); return false; }
      const packs = [...fd.getAll('packs'), ...val(fd, 'newpacks').split(/[,，]/).map(packByName).filter(Boolean)];
      upsert('gifts', cur, { id: cur ? cur.id : uid('g', name, kw), name, keyword: kw, tier: val(fd, 'tier'), packs: [...new Set(packs)], memo: val(fd, 'memo') }); };
  } else {
    const isI = kind === 'identity';
    body = `<label>이름<input type="text" name="name" value="${esc(x.name)}" required></label>${sin}
      <label>등급<select name="grade">${(isI ? ['1', '2', '3'] : EGOG).map(g => `<option value="${g}"${g === String(x.grade || (isI ? '3' : 'HE')) ? ' selected' : ''}>${isI ? '★'.repeat(+g) : g}</option>`).join('')}</select></label>
      <label>${isI ? '키워드' : '에고 자체 키워드'}</label>${kwBox('kws', x.keywords)}
      ${isI ? `<label>에고 장착 시 얻는 키워드 (한 줄에 하나: 에고이름&gt;키워드)<textarea name="cond" style="min-height:70px" placeholder="예) 에고이름>화상">${esc(condText(x.cond))}</textarea></label>
        <label>동기화<select name="sync">${['', '1', '2', '3', '4'].map(v => `<option${v === String(x.sync || '') ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`
      : `<label>장착하면 착용자에게 추가되는 키워드</label>${kwBox('addkws', x.addKw)}`}
      <label>새 키워드 추가 (쉼표)<input type="text" name="newkw"></label>
      <label>메모<input type="text" name="memo" value="${esc(x.memo)}"></label>
      <label class="chip" style="font-weight:400;width:fit-content"><input type="checkbox" name="own"${x.own ? ' checked' : ''}> 보유</label>`;
    ok = fd => { const name = val(fd, 'name'), sinner = val(fd, 'sinner'); if (!name) { toast('이름을 적으세요.'); return false; }
      ui.lastSinner = sinner; const nk = kwList(val(fd, 'newkw'));
      const o = { id: cur ? cur.id : uid(isI ? 'i' : 'e', name, sinner), name, sinner, grade: val(fd, 'grade'), keywords: [...new Set([...fd.getAll('kws'), ...(isI ? nk : [])])], memo: val(fd, 'memo'), own: fd.get('own') === 'on' };
      if (isI) { o.cond = parseCond(val(fd, 'cond')); o.sync = val(fd, 'sync'); } else o.addKw = [...new Set([...fd.getAll('addkws'), ...nk])];
      upsert(KIND[kind][1], cur, o); };
  }
  dlg((cur ? '수정 · ' : '추가 · ') + KIND[kind][0], body, ok, cur ? () => { S[KIND[kind][1]] = arr.filter(y => y.id !== cur.id); S.decks.forEach(d => d.slots.forEach(sl => { if (sl.identity === cur.id) sl.identity = ''; sl.egos = sl.egos.filter(e => e !== cur.id); })); } : null);
}
function upsert(key, cur, o) { const arr = S[key]; if (cur) Object.assign(cur, o); else { const i = arr.findIndex(y => y.id === o.id); if (i >= 0) arr[i] = o; else arr.push(o); } }

/* ---------- 일괄 붙여넣기 ---------- */
function bulk(text) {
  let sec = '', n = { k: 0, p: 0, i: 0, e: 0, g: 0 };
  const lines = text.split(/\r?\n/);
  const split = l => l.split(/\t|\|/).map(norm);
  // 키워드·팩이 먼저 등록되도록 구역 순서대로 두 번 처리
  const secs = {}; let cur = '';
  for (const l of lines) { const m = l.match(/^\s*#\s*(키워드|팩|인격|에고|기프트)/); if (m) { cur = m[1]; secs[cur] = secs[cur] || []; continue; } if (norm(l) && cur) secs[cur].push(l); }
  for (const l of secs['키워드'] || []) { const [name, al] = split(l); if (!name) continue; const k = S.keywords.find(x => x.name === name); const alias = norm(al).split(/[,，]/).map(norm).filter(Boolean); if (k) k.alias = [...new Set([...(k.alias || []), ...alias])]; else S.keywords.push({ id: uid('k', name), name, alias }); n.k++; }
  for (const l of secs['팩'] || []) { const [name, note] = split(l); if (!name) continue; const id = packByName(name); const p = by(S.packs, id); if (note) p.note = note; n.p++; }
  for (const l of secs['인격'] || []) { const [name, sinner, grade, kws, cond] = split(l); if (!name || !SINNERS.includes(sinner)) continue;
    const keywords = norm(kws) ? kwList(kws) : kwFind(l); const g = String(grade).replace(/[^0-9]/g, '').length ? String(grade).replace(/[^0-9]/g, '')[0] : (String(grade).match(/★/g) || []).length || 3;
    upsert('identities', by(S.identities, uid('i', name, sinner)), Object.assign({ id: uid('i', name, sinner), own: false }, by(S.identities, uid('i', name, sinner)) || {}, { name, sinner, grade: String(g), keywords, cond: parseCond(cond || '') })); n.i++; }
  for (const l of secs['에고'] || []) { const [name, sinner, grade, kws, add] = split(l); if (!name || !SINNERS.includes(sinner)) continue; const id = uid('e', name, sinner), old = by(S.egos, id) || {};
    upsert('egos', old.id ? old : null, Object.assign({ own: false }, old, { id, name, sinner, grade: norm(grade).toUpperCase() || 'HE', keywords: norm(kws) ? kwList(kws) : kwFind(l), addKw: kwList(add || '') })); n.e++; }
  for (const l of secs['기프트'] || []) { const [name, kw, tier, packs, memo] = split(l); if (!name || !norm(kw)) continue; const k = kwList(kw)[0], id = uid('g', name, k), old = by(S.gifts, id) || {};
    upsert('gifts', old.id ? old : null, Object.assign({}, old, { id, name, keyword: k, tier: tier || '', packs: [...new Set(norm(packs).split(/[,，]/).map(packByName).filter(Boolean))], memo: memo || '' })); n.g++; }
  return n;
}

/* ---------- 내보내기·들여보내기 ---------- */
const dump = () => JSON.stringify(Object.assign({ app: 'limbus-keyword-deck' }, S), null, 1);
function importJson(text, mode) {
  let j; try { j = JSON.parse(text); } catch (e) { return toast('JSON을 읽지 못했습니다.'); }
  if (!j || j.app !== 'limbus-keyword-deck') return toast('이 도구에서 내보낸 파일이 아닙니다.');
  if (mode === 'replace') { S = Object.assign(blank(), j); delete S.app; }
  else { S.decks = S.decks.filter(d => d.main || d.slots.some(s => s.identity || s.egos.length)); // 손대지 않은 기본 덱은 비운다
    for (const key of ['keywords', 'packs', 'identities', 'egos', 'gifts', 'decks']) for (const o of j[key] || []) { const i = S[key].findIndex(x => x.id === o.id); if (i >= 0) S[key][i] = o; else S[key].push(o); } }
  ui.deck = null; save(); render(); toast(`들여보냈습니다 (${mode === 'replace' ? '교체' : '합치기'}).`);
}

/* ---------- 이벤트 ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return; const a = t.dataset.act, d = S.decks.length ? deck() : null;
  if (a === 'tab') { ui.tab = t.dataset.v; ui.q = ''; ui.kw = ''; render(); }
  else if (a === 'togEgo') { const sl = d.slots[+t.dataset.i], id = t.dataset.e, eg = by(S.egos, id);
    if (sl.egos.includes(id)) sl.egos = sl.egos.filter(x => x !== id); else sl.egos = [...sl.egos.filter(x => by(S.egos, x)?.grade !== eg.grade), id]; save(); render(); }
  else if (a === 'togPack') { const p = t.dataset.p; d.packs = d.packs.includes(p) ? d.packs.filter(x => x !== p) : [...d.packs, p]; save(); render(); }
  else if (a === 'autoPack') { if (!d.main) return toast('먼저 덱 키워드를 고르세요.'); d.packs = autoPacks(d.main, d.pickN); save(); render(); if (!d.packs.length) toast('이 키워드 기프트에 팩이 연결돼 있지 않습니다.'); }
  else if (a === 'autoFill') autoFill(d);
  else if (a === 'clearDeck') { d.slots.forEach(s => { s.identity = ''; s.egos = []; }); save(); render(); }
  else if (a === 'newDeck') { const n = newDeck(`키워드 덱 ${S.decks.length + 1}`); S.decks.push(n); ui.deck = n.id; save(); render(); }
  else if (a === 'dupDeck') { const n = JSON.parse(JSON.stringify(d)); n.id = newDeck().id; n.name += ' 복사'; S.decks.push(n); ui.deck = n.id; save(); render(); }
  else if (a === 'renDeck') dlg('덱 이름', `<label>이름<input type="text" name="n" value="${esc(d.name)}"></label>`, fd => { d.name = val(fd, 'n') || d.name; });
  else if (a === 'delDeck') dlg('덱 삭제', `<p>'${esc(d.name)}' 덱을 삭제할까요?</p>`, () => { S.decks = S.decks.filter(x => x.id !== d.id); ui.deck = null; });
  else if (a === 'add') editItem(t.dataset.k);
  else if (a === 'edit') editItem(t.dataset.k, t.dataset.id);
  else if (a === 'own') { const o = by(S[KIND[t.dataset.k][1]], t.dataset.id); o.own = !o.own; save(); render(); }
  else if (a === 'fown') { ui.own = !ui.own; render(); }
  else if (a === 'addKw' || a === 'editKw') { const k = a === 'editKw' ? by(S.keywords, t.dataset.id) : null;
    dlg(k ? '키워드 수정' : '키워드 추가', `<label>이름<input type="text" name="n" value="${esc(k?.name)}"></label><label>별칭 (쉼표)<input type="text" name="a" value="${esc((k?.alias || []).join(', '))}"></label>`,
      fd => { const n = val(fd, 'n'); if (!n) return false; const al = val(fd, 'a').split(/[,，]/).map(norm).filter(Boolean);
        if (k) { const old = k.name; k.name = n; k.alias = al; if (old !== n) renameKw(old, n); } else S.keywords.push({ id: uid('k', n), name: n, alias: al }); },
      k ? () => { S.keywords = S.keywords.filter(x => x.id !== k.id); } : null); }
  else if (a === 'addPack' || a === 'editPack') { const p = a === 'editPack' ? by(S.packs, t.dataset.id) : null;
    dlg(p ? '팩 수정' : '팩 추가', `<label>이름<input type="text" name="n" value="${esc(p?.name)}"></label><label>메모<input type="text" name="m" value="${esc(p?.note)}"></label>`,
      fd => { const n = val(fd, 'n'); if (!n) return false; if (p) { p.name = n; p.note = val(fd, 'm'); } else S.packs.push({ id: uid('p', n), name: n, note: val(fd, 'm') }); },
      p ? () => { S.packs = S.packs.filter(x => x.id !== p.id); S.gifts.forEach(g => g.packs = (g.packs || []).filter(x => x !== p.id)); S.decks.forEach(x => x.packs = x.packs.filter(y => y !== p.id)); } : null); }
  else if (a === 'export') { const b = new Blob([dump()], { type: 'application/json' }), l = document.createElement('a'); l.href = URL.createObjectURL(b);
    l.download = `limbus-deck-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(l); l.click(); l.remove(); toast('내보냈습니다. 다운로드 폴더를 확인하세요.'); }
  else if (a === 'copyJson') { (navigator.clipboard?.writeText(dump()) || Promise.reject()).then(() => toast('JSON을 복사했습니다.'), () => { $('#jsonBox').value = dump(); $('#jsonBox').select(); toast('칸에 채웠습니다. 직접 복사하세요.'); }); }
  else if (a === 'importText') importJson($('#jsonBox').value, document.querySelector('input[name=mode]:checked').value);
  else if (a === 'bulk') { const n = bulk($('#bulkBox').value); save(); render(); toast(`키워드 ${n.k} · 팩 ${n.p} · 인격 ${n.i} · 에고 ${n.e} · 기프트 ${n.g}개 반영`); }
  else if (a === 'wipe') dlg('전체 초기화', '<p>이 기기의 모든 데이터를 지웁니다. 먼저 내보내기로 백업했는지 확인하세요.</p>', () => { S = blank(); ui.deck = null; });
});
function renameKw(o, n) { const f = a => (a || []).map(x => x === o ? n : x);
  S.identities.forEach(i => { i.keywords = f(i.keywords); (i.cond || []).forEach(c => { if (c.kw === o) c.kw = n; }); });
  S.egos.forEach(e => { e.keywords = f(e.keywords); e.addKw = f(e.addKw); }); S.gifts.forEach(g => { if (g.keyword === o) g.keyword = n; }); S.decks.forEach(d => { if (d.main === o) d.main = n; }); }
document.addEventListener('change', e => {
  const t = e.target.closest('[data-act]'); if (!t) return; const a = t.dataset.act, d = S.decks.length ? deck() : null;
  if (a === 'setId') { const sl = d.slots[+t.dataset.i]; sl.identity = t.value; save(); render(); }
  else if (a === 'setMain') { d.main = t.value; save(); render(); }
  else if (a === 'pickDeck') { ui.deck = t.value; render(); }
  else if (a === 'pickN') { d.pickN = Math.max(1, Math.min(20, +t.value || 3)); save(); }
  else if (a === 'fkw') { ui.kw = t.value; render(); }
  else if (a === 'importFile') { const f = t.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => importJson(String(r.result), document.querySelector('input[name=mode]:checked').value); r.readAsText(f); t.value = ''; }
});
document.addEventListener('input', e => { const t = e.target.closest('[data-act="q"]'); if (!t) return; ui.q = t.value; const pos = t.selectionStart; render(); const n = $('[data-act="q"]'); n.focus(); n.setSelectionRange(pos, pos); });
render();
window.__LB = { get S() { return S; }, bulk, importJson };
})();
