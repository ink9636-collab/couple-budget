/* ==========================================================================
   SSpay v1.0.1
   부부 공유 월간 현금흐름·자산 관리 가계부
   - localStorage 저장 · Google/이메일 로그인 시 Firestore(budgets/couple-main) 동기화
   - 외부 의존성 없음(파이어베이스 SDK만 로그인할 때 지연 로드)
   ========================================================================== */
(function () {
  'use strict';

  /* ── 유틸 ─────────────────────────────────────────────────────────────── */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return MAP[c]; }); }
  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3); }
  function num(v) { return Math.round(Number(v) || 0).toLocaleString('ko-KR'); }
  function won(v) { return num(v) + '원'; }
  function parseMoney(v) { var d = String(v == null ? '' : v).replace(/[^\d]/g, ''); return d ? Number(d) : 0; }
  function ratio(part, total) { return total > 0 ? Math.max(0, Math.min(100, (part / total) * 100)) : 0; }
  function pctText(part, total) { var r = ratio(part, total); return (r > 0 && r < 1) ? '1%미만' : Math.round(r) + '%'; }
  function shiftMonth(key, delta) {
    var p = key.split('-'); var d = new Date(Number(p[0]), Number(p[1]) - 1 + delta, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function monthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function todayKey() { return monthKey(new Date()); }
  function monthLabel(key) { var p = key.split('-'); return Number(p[0]) + '년 ' + Number(p[1]) + '월'; }
  function dayLabel(ts) {
    var d = new Date(ts); if (!ts) return '';
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function timeAgo(ts) {
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 45) return '방금 전';
    if (s < 3600) return Math.round(s / 60) + '분 전';
    if (s < 86400) return Math.round(s / 3600) + '시간 전';
    return Math.round(s / 86400) + '일 전';
  }
  function sumBy(arr, key) { return (arr || []).reduce(function (s, x) { return s + (Number(x[key]) || 0); }, 0); }
  function daysInMonth(key) { var p = key.split('-'); return new Date(Number(p[0]), Number(p[1]), 0).getDate(); }

  /* ── 아이콘 ───────────────────────────────────────────────────────────── */
  function svg(d, extra) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '>' + d + '</svg>';
  }
  var ICON = {
    bars: svg('<path d="M6 19v-4"/><path d="M12 19V9"/><path d="M18 19V5"/>', ' stroke-width="2.6"'),
    tune: svg('<path d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h10M18 17h2"/><circle cx="17" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'),
    left: svg('<path d="M15 5l-7 7 7 7"/>'),
    right: svg('<path d="M9 5l7 7-7 7"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>', ' stroke-width="2.4"'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7"/>', ' stroke-width="2.6"'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>', ' stroke-width="2.2"'),
    copy: svg('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 5.5A2.5 2.5 0 0 0 12.5 3h-6A3.5 3.5 0 0 0 3 6.5v6A2.5 2.5 0 0 0 5.5 15"/>'),
    home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M9.5 20v-5.5h5V20"/>'),
    wallet: svg('<rect x="3" y="6" width="18" height="13" rx="3.5"/><path d="M3 10.5h18"/><path d="M16.5 15H18"/>'),
    bag: svg('<path d="M5.5 8.5h13l1 11.5H4.5l1-11.5Z"/><path d="M9 8.5V6.8a3 3 0 0 1 6 0v1.7"/>'),
    chart: svg('<path d="M4 20V9M10 20V5M16 20v-7M22 20V11"/>', ' stroke-width="2"'),
    in: svg('<path d="M12 4v11"/><path d="M7.5 11L12 15.5 16.5 11"/><path d="M5 19.5h14"/>'),
    card: svg('<rect x="2.5" y="5.5" width="19" height="13" rx="3"/><path d="M2.5 10h19"/><path d="M6.5 14.5h3"/>'),
    cart: svg('<path d="M3 4.5h2.2l2.2 10.2h9.9l2.2-7.2H6.4"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>'),
    ticket: svg('<path d="M3.5 8.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v1.2a2.3 2.3 0 0 0 0 4.6v1.2a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-1.2a2.3 2.3 0 0 0 0-4.6Z"/><path d="M12 8.5v7"/>'),
    bank: svg('<path d="M3.5 9.5 12 4l8.5 5.5"/><path d="M5.5 9.5v9M10 9.5v9M14 9.5v9M18.5 9.5v9"/><path d="M3.5 19.5h17"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>', ' stroke-width="1.8"'),
    google: '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>'
  };

  /* ── 라벨 ─────────────────────────────────────────────────────────────── */
  var OWNER = { me: '성원', wife: '아내', joint: '공동' };
  var OWNER_OPTS = [{ v: 'me', l: '성원' }, { v: 'wife', l: '아내' }, { v: 'joint', l: '공동' }];
  var CATS = {
    income: { salary: '급여', extra: '부수입', etc: '기타' },
    fixed: { housing: '주거', util: '관리비', telecom: '통신', sub: '구독', insurance: '보험', loan: '대출 상환', etc: '기타' },
    living: { food: '식비', util: '관리비', medical: '병원비', transit: '교통', supply: '생활용품', etc: '기타' },
    variable: { event: '경조사', family: '생신·명절', gift: '선물', travel: '여행', etc: '기타' },
    saving: { save: '적금', housing: '청약', invest: '주식·ETF', pension: '연금', etc: '기타' },
    asset: { deposit: '예금', housing: '청약', invest: '투자', etc: '기타' }
  };
  function catLabel(kind, v) { return (CATS[kind] && CATS[kind][v]) || '기타'; }
  function optsOf(kind) { return Object.keys(CATS[kind]).map(function (k) { return { v: k, l: CATS[kind][k] }; }); }
  function ownerLabel(v) { return OWNER[v] || '공동'; }

  /* ── 상태 ─────────────────────────────────────────────────────────────── */
  var LS_KEY = 'coupleBudget.state.v1';
  var APP_VERSION = '1.0.1';
  var state = null;
  var ui = { tab: 'home', month: todayKey(), form: null };

  var el = {};

  function arr(v) { return Array.isArray(v) ? v : []; }

  function normItem(x) {
    var o = Object.assign({}, x);
    o.id = o.id || uid();
    o.name = typeof o.name === 'string' ? o.name : '';
    if ('amount' in o) o.amount = Number(o.amount) || 0;
    if ('balance' in o) o.balance = Number(o.balance) || 0;
    if ('monthly' in o) o.monthly = Number(o.monthly) || 0;
    o.paid = !!o.paid;
    o.createdAt = Number(o.createdAt) || 0;
    return o;
  }

  function normalize(s) {
    s = (s && typeof s === 'object') ? s : {};
    s.v = 1;
    s.meta = Object.assign({ updatedAt: 0, sample: false }, s.meta || {});
    s.net = s.net || {};
    s.net.debts = arr(s.net.debts).map(normItem);
    s.net.assets = arr(s.net.assets).map(normItem);
    s.months = (s.months && typeof s.months === 'object') ? s.months : {};
    Object.keys(s.months).forEach(function (k) {
      var m = s.months[k] || {};
      s.months[k] = {
        budget: Number(m.budget) || 0,
        memo: typeof m.memo === 'string' ? m.memo : '',
        incomes: arr(m.incomes).map(normItem),
        fixed: arr(m.fixed).map(normItem),
        living: arr(m.living).map(normItem),
        variable: arr(m.variable).map(normItem),
        savings: arr(m.savings).map(normItem)
      };
    });
    return s;
  }

  function emptyMonth() {
    return { budget: 0, memo: '', incomes: [], fixed: [], living: [], variable: [], savings: [] };
  }

  function ensureMonth(key) {
    if (!state.months[key]) {
      var prev = state.months[shiftMonth(key, -1)];
      var m = emptyMonth();
      if (prev && prev.budget) m.budget = prev.budget;
      state.months[key] = m;
    }
    return state.months[key];
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.months) return null;
      return normalize(parsed);
    } catch (e) { return null; }
  }

  function saveLocal() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* 저장 공간 부족 */ }
  }
  function save() {
    saveLocal();
    Cloud.push();
  }
  function touch() {
    state.meta.updatedAt = Date.now();
    state.meta.sample = false;
  }

  /* ── 예시 데이터 ──────────────────────────────────────────────────────── */
  function seedState() {
    var now = Date.now();
    var cur = todayKey();
    var prevDate = new Date(); prevDate.setDate(1); prevDate.setMonth(prevDate.getMonth() - 1);
    var prev = monthKey(prevDate);
    function ts(daysAgo, hour) {
      var d = new Date(now - daysAgo * 86400000);
      if (hour != null) d.setHours(hour, 20, 0, 0);
      return d.getTime();
    }

    var month = {
      budget: 1200000,
      memo: '치과 치료 32만 원이 예정에 없었어요',
      incomes: [
        { id: uid(), name: '성원 월급', amount: 4820000, owner: 'me', kind: 'salary', createdAt: ts(6, 9) },
        { id: uid(), name: '아내 월급', amount: 3140000, owner: 'wife', kind: 'salary', createdAt: ts(6, 9) },
        { id: uid(), name: '부수입', amount: 180000, owner: 'me', kind: 'extra', createdAt: ts(3, 20) }
      ],
      fixed: [
        { id: uid(), name: '월세', amount: 900000, cat: 'housing', owner: 'joint', paid: true, createdAt: ts(6, 10) },
        { id: uid(), name: '통신비', amount: 132000, cat: 'telecom', owner: 'joint', paid: true, createdAt: ts(6, 10) },
        { id: uid(), name: '넷플릭스 · 유튜브', amount: 21500, cat: 'sub', owner: 'joint', paid: true, createdAt: ts(6, 10) },
        { id: uid(), name: '실손보험', amount: 214000, cat: 'insurance', owner: 'me', paid: false, createdAt: ts(6, 10) },
        { id: uid(), name: '신용대출 상환', amount: 617000, cat: 'loan', owner: 'me', paid: true, createdAt: ts(6, 10) },
        { id: uid(), name: '자동차 할부', amount: 285000, cat: 'loan', owner: 'wife', paid: false, createdAt: ts(6, 10) }
      ],
      living: [
        { id: uid(), name: '이마트 장보기', amount: 214600, cat: 'food', owner: 'wife', note: '', createdAt: ts(0, 19) },
        { id: uid(), name: '점심 식대', amount: 186000, cat: 'food', owner: 'me', note: '', createdAt: ts(2, 12) },
        { id: uid(), name: '쿠팡프레시', amount: 68300, cat: 'food', owner: 'wife', note: '', createdAt: ts(1, 20) },
        { id: uid(), name: '카페', amount: 42800, cat: 'food', owner: 'me', note: '', createdAt: ts(1, 15) },
        { id: uid(), name: '11월 관리비', amount: 190000, cat: 'util', owner: 'joint', note: '', createdAt: ts(4, 11) },
        { id: uid(), name: '치과 치료', amount: 320000, cat: 'medical', owner: 'me', note: '예정에 없던 지출', createdAt: ts(3, 16) },
        { id: uid(), name: '주유', amount: 68400, cat: 'transit', owner: 'me', note: '', createdAt: ts(2, 8) },
        { id: uid(), name: '지하철 충전', amount: 60000, cat: 'transit', owner: 'wife', note: '', createdAt: ts(5, 8) },
        { id: uid(), name: '다이소 생활용품', amount: 86300, cat: 'supply', owner: 'wife', note: '', createdAt: ts(2, 18) },
        { id: uid(), name: '세탁소', amount: 49500, cat: 'etc', owner: 'joint', note: '', createdAt: ts(4, 17) }
      ],
      variable: [
        { id: uid(), name: '부모님 생신', amount: 300000, cat: 'family', createdAt: ts(8, 12) },
        { id: uid(), name: '친구 결혼식 축의금', amount: 200000, cat: 'event', createdAt: ts(7, 13) },
        { id: uid(), name: '명절 선물', amount: 180000, cat: 'gift', createdAt: ts(9, 11) }
      ],
      savings: [
        { id: uid(), name: '주택청약', amount: 200000, kind: 'housing', owner: 'joint', createdAt: ts(6, 9) },
        { id: uid(), name: '적금', amount: 500000, kind: 'save', owner: 'me', createdAt: ts(6, 9) },
        { id: uid(), name: 'ETF 자동매수', amount: 300000, kind: 'invest', owner: 'me', createdAt: ts(6, 9) }
      ]
    };

    var prevMonth = {
      budget: 1200000,
      memo: '',
      incomes: [
        { id: uid(), name: '성원 월급', amount: 4700000, owner: 'me', kind: 'salary', createdAt: ts(36, 9) },
        { id: uid(), name: '아내 월급', amount: 3010000, owner: 'wife', kind: 'salary', createdAt: ts(36, 9) }
      ],
      fixed: [
        { id: uid(), name: '월세', amount: 900000, cat: 'housing', owner: 'joint', paid: true, createdAt: ts(36, 10) },
        { id: uid(), name: '통신비', amount: 132000, cat: 'telecom', owner: 'joint', paid: true, createdAt: ts(36, 10) },
        { id: uid(), name: '넷플릭스 · 유튜브', amount: 21500, cat: 'sub', owner: 'joint', paid: true, createdAt: ts(36, 10) },
        { id: uid(), name: '실손보험', amount: 214000, cat: 'insurance', owner: 'me', paid: true, createdAt: ts(36, 10) },
        { id: uid(), name: '신용대출 상환', amount: 617000, cat: 'loan', owner: 'me', paid: true, createdAt: ts(36, 10) },
        { id: uid(), name: '자동차 할부', amount: 285000, cat: 'loan', owner: 'wife', paid: true, createdAt: ts(36, 10) }
      ],
      living: [
        { id: uid(), name: '이마트 장보기', amount: 198000, cat: 'food', owner: 'wife', note: '', createdAt: ts(31, 19) },
        { id: uid(), name: '점심 식대', amount: 172000, cat: 'food', owner: 'me', note: '', createdAt: ts(33, 12) },
        { id: uid(), name: '배달 음식', amount: 58000, cat: 'food', owner: 'joint', note: '', createdAt: ts(30, 21) },
        { id: uid(), name: '10월 관리비', amount: 185000, cat: 'util', owner: 'joint', note: '', createdAt: ts(34, 11) },
        { id: uid(), name: '병원비', amount: 90000, cat: 'medical', owner: 'me', note: '', createdAt: ts(32, 15) },
        { id: uid(), name: '주유', amount: 72000, cat: 'transit', owner: 'me', note: '', createdAt: ts(31, 8) },
        { id: uid(), name: '생활용품', amount: 54000, cat: 'supply', owner: 'wife', note: '', createdAt: ts(33, 18) }
      ],
      variable: [
        { id: uid(), name: '친구 결혼식 축의금', amount: 200000, cat: 'event', createdAt: ts(40, 13) }
      ],
      savings: [
        { id: uid(), name: '주택청약', amount: 200000, kind: 'housing', owner: 'joint', createdAt: ts(36, 9) },
        { id: uid(), name: '적금', amount: 500000, kind: 'save', owner: 'me', createdAt: ts(36, 9) },
        { id: uid(), name: 'ETF 자동매수', amount: 300000, kind: 'invest', owner: 'me', createdAt: ts(36, 9) }
      ]
    };

    var months = {};
    months[prev] = prevMonth;
    months[cur] = month;

    return normalize({
      v: 1,
      meta: { updatedAt: 0, sample: true },
      months: months,
      net: {
        debts: [
          { id: uid(), name: '신용대출', balance: 18400000, monthly: 617000, rate: 5.4 },
          { id: uid(), name: '자동차 할부', balance: 6800000, monthly: 285000, rate: 3.9 }
        ],
        assets: [
          { id: uid(), name: '예금', amount: 14500000, kind: 'deposit' },
          { id: uid(), name: '청약저축', amount: 4800000, kind: 'housing' },
          { id: uid(), name: '주식 · ETF', amount: 7600000, kind: 'invest' }
        ]
      }
    });
  }

  function emptyState() {
    var s = normalize({ v: 1, meta: { updatedAt: Date.now(), sample: false }, months: {}, net: { debts: [], assets: [] } });
    s.months[ui.month] = emptyMonth();
    return s;
  }

  /* ── 계산 ─────────────────────────────────────────────────────────────── */
  function calc(m) {
    var income = sumBy(m.incomes, 'amount');
    var fixed = sumBy(m.fixed, 'amount');
    var fixedPaid = m.fixed.reduce(function (s, x) { return s + (x.paid ? x.amount : 0); }, 0);
    var living = sumBy(m.living, 'amount');
    var variable = sumBy(m.variable, 'amount');
    var saving = sumBy(m.savings, 'amount');
    var spend = fixed + living + variable + saving;
    var budget = Number(m.budget) || 0;
    return {
      income: income, fixed: fixed, fixedPaid: fixedPaid, living: living,
      variable: variable, saving: saving, spend: spend,
      left: income - spend, budget: budget,
      over: Math.max(0, living - budget), under: Math.max(0, budget - living),
      saveRate: income > 0 ? (saving / income) * 100 : 0,
      budgetRate: budget > 0 ? (living / budget) * 100 : 0
    };
  }

  function netTotals() {
    var assets = sumBy(state.net.assets, 'amount');
    var debts = sumBy(state.net.debts, 'balance');
    var monthly = sumBy(state.net.debts, 'monthly');
    return { assets: assets, debts: debts, monthly: monthly, net: assets - debts, debtCount: state.net.debts.length };
  }

  function monthEntries(m) {
    var out = [];
    m.incomes.forEach(function (x) { out.push(Object.assign({}, x, { _k: 'income' })); });
    m.fixed.forEach(function (x) { out.push(Object.assign({}, x, { _k: 'fixed' })); });
    m.living.forEach(function (x) { out.push(Object.assign({}, x, { _k: 'living' })); });
    m.variable.forEach(function (x) { out.push(Object.assign({}, x, { _k: 'variable' })); });
    m.savings.forEach(function (x) { out.push(Object.assign({}, x, { _k: 'saving' })); });
    out.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    return out;
  }

  function daysLeft() {
    if (ui.month !== todayKey()) return 0;
    return daysInMonth(ui.month) - new Date().getDate() + 1;
  }

  /* ── 공통 조각 ────────────────────────────────────────────────────────── */
  function emptyBox(title, sub) {
    return '<div class="empty"><b>' + esc(title) + '</b>' + (sub ? esc(sub) : '') + '</div>';
  }
  function ownerTag(owner, paid) {
    if (paid) return '<span class="tag paid">납부 완료</span>';
    return '<span class="tag ' + (owner || 'joint') + '">' + ownerLabel(owner) + '</span>';
  }
  function catTag(kind, v) {
    return '<span class="tag">' + catLabel(kind, v) + '</span>';
  }
  function rowIcon(name) { return '<span class="ico">' + ICON[name] + '</span>'; }

  var ENTRY_ICON = { income: 'in', fixed: 'card', living: 'cart', variable: 'ticket', saving: 'bank' };
  var ENTRY_CAT = { income: 'income', fixed: 'fixed', living: 'living', variable: 'variable', saving: 'saving' };

  function entryRow(e) {
    var isIncome = e._k === 'income';
    var isSaving = e._k === 'saving';
    var amt = isIncome ? '+' + num(e.amount) : (isSaving ? num(e.amount) : '−' + num(e.amount));
    var cls = isIncome ? 'pos' : (isSaving ? '' : 'neg');
    var sub = catTag(ENTRY_CAT[e._k], e.cat || e.kind) +
      (e._k === 'fixed' ? ownerTag(e.owner, e.paid) : ownerTag(e.owner, false));
    return '<button class="row" data-act="edit" data-kind="' + e._k + '" data-id="' + e.id + '">' +
      rowIcon(ENTRY_ICON[e._k]) +
      '<span class="tx"><span class="t">' + esc(e.name) + '</span><span class="s">' + sub + '</span></span>' +
      '<span class="amt ' + cls + '">' + amt + '</span>' +
      '</button>';
  }

  /* ── 뷰: 홈 ───────────────────────────────────────────────────────────── */
  function heroHTML(c) {
    var neg = c.left < 0;
    var sub = neg
      ? '지출이 수입보다 ' + won(-c.left) + ' 많아요'
      : (c.income > 0 ? '수입의 ' + pctText(c.left, c.income) + '가 남았어요' : '이번 달 수입을 넣어 주세요');
    return '<section class="hero">' +
      '<div class="hero-k">' + monthLabel(ui.month) + ' 남은 돈</div>' +
      '<div class="hero-amt' + (neg ? ' neg' : '') + '"><b>' + num(c.left) + '</b><span>원</span></div>' +
      '<div class="hero-sub">' + sub + '</div>' +
      '<div class="hero-row">' +
        '<div class="c"><div class="k">수입</div><div class="v">' + num(c.income) + '</div></div>' +
        '<div class="c"><div class="k">지출</div><div class="v">' + num(c.spend - c.saving) + '</div></div>' +
        '<div class="c"><div class="k">저축률</div><div class="v lime">' + (c.income > 0 ? c.saveRate.toFixed(1) : '0') + '%</div></div>' +
      '</div>' +
    '</section>';
  }

  function axesHTML(c) {
    var base = c.income > 0 ? c.income : 1;
    var list = [
      { n: '수입', v: c.income, col: '#0F1729', w: c.income > 0 ? 100 : 0 },
      { n: '고정비', v: c.fixed, col: '#94A3B8', w: ratio(c.fixed, base) },
      { n: '생활비', v: c.living, col: '#8FE860', w: ratio(c.living, base) },
      { n: '변동비', v: c.variable, col: '#F2B26B', w: ratio(c.variable, base) },
      { n: '저축·투자', v: c.saving, col: '#6E8FE8', w: ratio(c.saving, base) }
    ];
    var rows = list.map(function (a) {
      return '<div class="axis">' +
        '<div class="axis-top"><span class="axis-name"><i class="dot" style="background:' + a.col + '"></i>' + a.n + '</span>' +
        '<span class="axis-val">' + num(a.v) + '<em>' + Math.round(a.w) + '%</em></span></div>' +
        '<div class="bar"><i style="width:' + Math.max(a.w, a.v > 0 ? 2 : 0) + '%;background:' + a.col + '"></i></div>' +
      '</div>';
    }).join('');
    return '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>5대 축</h2><p class="sub">수입 대비 비중</p></div><span class="side">수입 ' + won(c.income) + '</span></div>' +
      rows + '</div></section>';
  }

  function budgetCardHTML(m, c, compact, withMemo) {
    var over = c.budget > 0 && c.living > c.budget;
    var rate = c.budget > 0 ? c.budgetRate : 0;
    var dLeft = daysLeft();
    var daily = (dLeft > 0 && c.budget > 0 && !over) ? Math.floor(c.under / dLeft) : 0;
    var stat;
    if (!c.budget) stat = '<span>예산을 정하면 남은 금액을 알려드려요</span><span class="pct">예산 없음</span>';
    else if (over) stat = '<span class="warn">+' + won(c.over) + ' 초과</span><span class="pct">' + Math.round(rate) + '%</span>';
    else stat = '<span>남은 ' + won(c.under) + (daily ? ' · 하루 ' + won(daily) : '') + '</span><span class="pct">' + Math.round(rate) + '%</span>';

    var memo;
    if (m.memo) memo = '<div class="memo" data-act="memo"><span class="mk">' + (over ? '초과 사유' : '이번 달 메모') + '</span>' + esc(m.memo) + '</div>';
    else if (over) memo = '<div class="memo empty" data-act="memo"><span class="mk">초과 사유</span>무엇 때문에 넘었는지 한 줄 남겨 보세요</div>';

    return '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>' + (compact ? '생활비 예산' : '생활비') + '</h2>' +
        '<p class="sub">' + (!c.budget ? '이번 달 예산을 정해 주세요' : over ? '예산을 넘었어요' : '예산 안에서 쓰고 있어요') + '</p></div>' +
        '<div class="hlinks">' + (withMemo ? '<button class="link quiet" data-act="memo">메모</button>' : '') +
        '<button class="link" data-act="budget">예산 수정</button></div></div>' +
      '<div class="bignum"><b class="' + (over ? 'over' : '') + '">' + num(c.living) + '</b><span>원 / ' + (c.budget ? num(c.budget) + '원' : '예산 미정') + '</span></div>' +
      (c.budget ? '<div class="gauge ' + (over ? 'over' : '') + '"><i style="width:' + Math.min(100, rate) + '%"></i></div>' : '') +
      '<div class="gstat">' + stat + '</div>' +
      memo +
    '</div></section>';
  }

  function netCardHTML(net) {
    return '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>대출 · 순자산</h2><p class="sub">대출 ' + net.debtCount + '건 · 월 상환 ' + won(net.monthly) + '</p></div>' +
        '<button class="link" data-act="tab" data-tab="assets">관리</button></div>' +
      '<div class="nw">' +
        '<div class="nwrow"><span>총 자산</span><b>' + won(net.assets) + '</b></div>' +
        '<div class="nwrow debt"><span>총 부채</span><b>−' + num(net.debts) + '원</b></div>' +
        '<div class="nwrow total"><span>순자산</span><b class="' + (net.net < 0 ? 'neg' : '') + '">' + num(net.net) + '원</b></div>' +
      '</div>' +
    '</div></section>';
  }

  function startCardHTML() {
    return '<section class="sec"><div class="card startcard">' +
      '<h2>이번 달을 채워 볼까요?</h2>' +
      '<p class="sub">수입과 예산을 먼저 넣으면 남은 돈과 저축률을 계산해 드려요.</p>' +
      '<div class="quick">' +
        '<button class="btn primary" data-act="add" data-kind="income">' + ICON.in + '수입 추가</button>' +
        '<button class="btn ghost" data-act="budget">' + ICON.bag + '생활비 예산</button>' +
      '</div>' +
      '<p class="hint">고정비·생활비·저축은 각 탭에서 하나씩 추가하면 돼요.</p>' +
    '</div></section>';
  }

  function viewHome() {
    var m = state.months[ui.month];
    var c = calc(m);
    var net = netTotals();
    var recent = monthEntries(m).slice(0, 6);
    var blank = !c.income && !c.fixed && !c.living && !c.variable && !c.saving &&
      !state.net.debts.length && !state.net.assets.length;
    if (blank) return (state.meta.sample ? demoBanner() : '') + heroHTML(c) + startCardHTML();
    return (state.meta.sample ? demoBanner() : '') +
      heroHTML(c) +
      axesHTML(c) +
      budgetCardHTML(m, c, true) +
      netCardHTML(net) +
      '<section class="sec"><div class="sech"><div><h2>최근 내역</h2><p class="sub">최근 ' + recent.length + '건</p></div></div>' +
        '<div class="card">' + (recent.length ? recent.map(entryRow).join('') : emptyBox('아직 내역이 없어요', '수입·고정비·생활비를 추가해 보세요')) + '</div>' +
      '</section>';
  }

  function demoBanner() {
    return '<div class="demo">' + ICON.info + '예시 데이터로 둘러보는 중이에요<button data-act="clearSample">비우기</button></div>';
  }

  /* ── 뷰: 수입·고정 ────────────────────────────────────────────────────── */
  function incomeRow(x) {
    return '<button class="row" data-act="edit" data-kind="income" data-id="' + x.id + '">' +
      rowIcon('in') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span><span class="s">' +
        ownerTag(x.owner, false) + catTag('income', x.kind) + '</span></span>' +
      '<span class="amt pos">+' + num(x.amount) + '</span>' +
    '</button>';
  }
  function fixedRow(x) {
    return '<div class="row ' + (x.paid ? 'done' : '') + '">' +
      '<button class="ck ' + (x.paid ? 'on' : '') + '" data-act="paid" data-id="' + x.id + '" aria-label="' + esc(x.name) + ' 납부 완료" aria-pressed="' + x.paid + '">' + ICON.check + '</button>' +
      '<button class="tx" data-act="edit" data-kind="fixed" data-id="' + x.id + '" style="text-align:left">' +
        '<span class="t">' + esc(x.name) + '</span>' +
        '<span class="s">' + catTag('fixed', x.cat) + ownerTag(x.owner, false) + '</span>' +
      '</button>' +
      '<button class="amt" data-act="edit" data-kind="fixed" data-id="' + x.id + '">' + num(x.amount) + '</button>' +
    '</div>';
  }

  function viewIncomeFixed() {
    var m = state.months[ui.month];
    var c = calc(m);
    var paidN = m.fixed.filter(function (x) { return x.paid; }).length;
    var paidPct = m.fixed.length ? Math.round(ratio(c.fixedPaid, c.fixed)) : 0;
    var rest = c.fixed - c.fixedPaid;
    return '<section class="sec">' +
      '<div class="sech"><div><h2>수입</h2><p class="sub">이번 달 합계 ' + won(c.income) + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="income" aria-label="수입 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (m.incomes.length ? m.incomes.map(incomeRow).join('') : emptyBox('아직 수입이 없어요', '월급·부수입을 추가해 보세요')) + '</div>' +
    '</section>' +

    '<section class="sec">' +
      '<div class="sech"><div><h2>고정비</h2><p class="sub">납부 ' + paidN + '/' + m.fixed.length + ' · ' + won(c.fixedPaid) + ' / ' + won(c.fixed) + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="fixed" aria-label="고정비 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' +
        (m.fixed.length ? '<div class="prog"><div class="bar"><i style="width:' + paidPct + '%"></i></div><span class="lbl">' + paidPct + '%</span></div>' : '') +
        (m.fixed.length ? m.fixed.map(fixedRow).join('') : emptyBox('고정비가 비어 있어요', '월세·통신·보험을 추가해 두세요')) +
        (m.fixed.length ? '<div class="totalrow"><span>남은 납부</span><b>' + won(rest) + '</b></div>' : '') +
      '</div>' +
      '<button class="btn ghost block" data-act="copyFixed" style="margin-top:10px">' + ICON.copy + '전월 고정비 불러오기</button>' +
    '</section>';
  }

  /* ── 뷰: 생활비 ───────────────────────────────────────────────────────── */
  function livingRow(x) {
    return '<button class="row" data-act="edit" data-kind="living" data-id="' + x.id + '">' +
      rowIcon('cart') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span><span class="s">' +
        catTag('living', x.cat) + ownerTag(x.owner, false) + '</span></span>' +
      '<span class="amt neg">−' + num(x.amount) + '</span>' +
    '</button>';
  }

  function catBreakdown(m, c) {
    var groups = {};
    m.living.forEach(function (x) {
      var k = x.cat || 'etc';
      groups[k] = groups[k] || { k: k, v: 0, n: 0 };
      groups[k].v += x.amount; groups[k].n++;
    });
    var list = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.v - a.v; });
    if (!list.length) return emptyBox('분류별 지출이 아직 없어요', '지출을 추가하면 분류별로 보여드려요');
    return list.map(function (g) {
      return '<div class="cat">' +
        '<div class="cat-top"><span class="n">' + catLabel('living', g.k) + '</span>' +
          '<span class="v">' + num(g.v) + '원<em>' + (c.living > 0 ? Math.round(ratio(g.v, c.living)) : 0) + '%</em></span></div>' +
        '<div class="bar"><i style="width:' + Math.max(2, ratio(g.v, c.living)) + '%"></i></div>' +
      '</div>';
    }).join('');
  }

  function viewLiving() {
    var m = state.months[ui.month];
    var c = calc(m);
    return budgetCardHTML(m, c, true, true) +
      '<section class="sec"><div class="sech"><div><h2>분류별</h2><p class="sub">식비·관리비·병원비·교통·생활용품</p></div></div>' +
        '<div class="card">' + catBreakdown(m, c) + '</div></section>' +
      '<section class="sec"><div class="sech"><div><h2>지출 내역</h2><p class="sub">' + m.living.length + '건 · ' + won(c.living) + '</p></div></div>' +
        '<div class="card">' + (m.living.length ? m.living.map(livingRow).join('') : emptyBox('지출이 아직 없어요', '아래 버튼으로 바로 추가할 수 있어요')) + '</div>' +
        '<div class="sticky-cta"><button class="btn primary block" data-act="add" data-kind="living">' + ICON.plus + '생활비 지출 추가</button></div>' +
      '</section>';
  }

  /* ── 뷰: 변동·자산 ────────────────────────────────────────────────────── */
  function variableRow(x) {
    return '<button class="row" data-act="edit" data-kind="variable" data-id="' + x.id + '">' +
      rowIcon('ticket') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span><span class="s">' + catTag('variable', x.cat) + '</span></span>' +
      '<span class="amt neg">−' + num(x.amount) + '</span>' +
    '</button>';
  }
  function savingRow(x) {
    return '<button class="row" data-act="edit" data-kind="saving" data-id="' + x.id + '">' +
      rowIcon('bank') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span><span class="s">' + catTag('saving', x.kind) + ownerTag(x.owner, false) + '</span></span>' +
      '<span class="amt">' + num(x.amount) + '</span>' +
    '</button>';
  }
  function debtRow(x) {
    var meta = [];
    if (x.monthly) meta.push('월 ' + won(x.monthly));
    if (x.rate) meta.push(x.rate + '%');
    return '<button class="row" data-act="edit" data-kind="debt" data-id="' + x.id + '">' +
      rowIcon('card') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span><span class="s"><span class="tag">대출</span>' +
        '<span>' + esc(meta.join(' · ') || '월 상환 미정') + '</span></span></span>' +
      '<span class="amt neg">' + num(x.balance) + '</span>' +
    '</button>';
  }
  function assetRow(x) {
    return '<button class="row" data-act="edit" data-kind="asset" data-id="' + x.id + '">' +
      rowIcon('bank') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span><span class="s">' + catTag('asset', x.kind) + '</span></span>' +
      '<span class="amt">' + num(x.amount) + '</span>' +
    '</button>';
  }

  function viewAssets() {
    var m = state.months[ui.month];
    var c = calc(m);
    var net = netTotals();
    return '<section class="sec">' +
      '<div class="sech"><div><h2>변동비</h2><p class="sub">이번 달 ' + won(c.variable) + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="variable" aria-label="변동비 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (m.variable.length ? m.variable.map(variableRow).join('') : emptyBox('변동비가 없어요', '부모님 생신·명절·경조사를 적어 두세요')) + '</div>' +
    '</section>' +

    '<section class="sec">' +
      '<div class="sech"><div><h2>저축 · 투자</h2><p class="sub">이번 달 ' + won(c.saving) + ' · 수입의 ' + (c.income > 0 ? c.saveRate.toFixed(1) : 0) + '%</p></div>' +
        '<button class="plus" data-act="add" data-kind="saving" aria-label="저축 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (m.savings.length ? m.savings.map(savingRow).join('') : emptyBox('저축·투자가 없어요', '적금·청약·ETF를 추가해 보세요')) + '</div>' +
    '</section>' +

    '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>순자산</h2><p class="sub">총 자산 − 총 부채</p></div><span class="side">대출 ' + net.debtCount + '건</span></div>' +
      '<div class="bignum"><b class="' + (net.net < 0 ? 'over' : '') + '">' + num(net.net) + '</b><span>원</span></div>' +
      '<div class="nw">' +
        '<div class="nwrow"><span>총 자산</span><b>' + won(net.assets) + '</b></div>' +
        '<div class="nwrow debt"><span>총 부채</span><b>−' + num(net.debts) + '원</b></div>' +
        '<div class="nwrow debt"><span>월 상환 합계</span><b>' + won(net.monthly) + '</b></div>' +
      '</div>' +
    '</div></section>' +

    '<section class="sec">' +
      '<div class="sech"><div><h2>대출</h2><p class="sub">잔액 ' + won(net.debts) + ' · 월 ' + won(net.monthly) + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="debt" aria-label="대출 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (state.net.debts.length ? state.net.debts.map(debtRow).join('') : emptyBox('등록된 대출이 없어요', '대출 잔액과 월 상환액을 적어 두세요')) + '</div>' +
    '</section>' +

    '<section class="sec">' +
      '<div class="sech"><div><h2>자산</h2><p class="sub">합계 ' + won(net.assets) + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="asset" aria-label="자산 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (state.net.assets.length ? state.net.assets.map(assetRow).join('') : emptyBox('등록된 자산이 없어요', '예금·청약·투자 잔액을 적어 두세요')) + '</div>' +
    '</section>';
  }

  var VIEWS = { home: viewHome, income: viewIncomeFixed, living: viewLiving, assets: viewAssets };

  /* ── 렌더 ─────────────────────────────────────────────────────────────── */
  function renderHeader() {
    var p = ui.month.split('-');
    var cur = ui.month === todayKey();
    el.hdr.innerHTML =
      '<div class="hdr-top">' +
        '<img class="mark" src="./assets/budget-mark.png?v=2" alt="SSpay" width="32" height="32" decoding="async">' +
        '<div class="brand"><h1>SSpay</h1><p>둘이 함께 쓰는 돈</p></div>' +
        '<button class="gear" data-act="settings" aria-label="설정">' + ICON.tune + '</button>' +
      '</div>' +
      '<div class="monthbar">' +
        '<button class="mnav" data-act="prev" aria-label="이전 달">' + ICON.left + '</button>' +
        '<div class="mlabel">' + Number(p[0]) + '년 ' + Number(p[1]) + '월' +
          (cur ? '' : '<button class="mchip" data-act="thisMonth">이번 달</button>') + '</div>' +
        '<button class="mnav" data-act="next" aria-label="다음 달">' + ICON.right + '</button>' +
      '</div>';
  }

  function renderTabbar() {
    var tabs = [
      { k: 'home', l: '홈', i: ICON.home },
      { k: 'income', l: '수입·고정', i: ICON.wallet },
      { k: 'living', l: '생활비', i: ICON.bag },
      { k: 'assets', l: '변동·자산', i: ICON.chart }
    ];
    el.tabbar.innerHTML = tabs.map(function (t) {
      var on = ui.tab === t.k;
      return '<button class="tab' + (on ? ' on' : '') + '" data-act="tab" data-tab="' + t.k + '"' + (on ? ' aria-current="page"' : '') + '>' +
        t.i + '<span>' + t.l + '</span></button>';
    }).join('');
  }

  function paint(opts) {
    opts = opts || {};
    renderHeader();
    renderTabbar();
    var view = el.view;
    var top = typeof opts.top === 'number' ? opts.top : view.scrollTop;
    view.innerHTML = VIEWS[ui.tab]();
    view.scrollTop = top;
  }

  /* ── 토스트 ───────────────────────────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.toggle('top', el.sheetRoot.classList.contains('open'));
    el.toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('on'); }, 2400);
  }

  /* ── 시트 ─────────────────────────────────────────────────────────────── */
  function openSheet(html, meta) {
    el.sheet.innerHTML = html;
    el.sheetRoot.classList.add('open');
    el.sheetRoot.setAttribute('aria-hidden', 'false');
    ui.sheetMeta = meta || {};
    var body = $('.sheet-body', el.sheet);
    if (body) body.scrollTop = 0;
  }
  function closeSheet() {
    el.sheetRoot.classList.remove('open');
    el.sheetRoot.setAttribute('aria-hidden', 'true');
    ui.form = null;
    ui.sheetMeta = null;
    delArmed = false;
    restoreArmed = 0;
    authBusy = false;
  }
  function sheetHead(title, sub) {
    return '<div class="grab"></div><div class="sheet-hd"><div><h3 id="sheetTitle">' + esc(title) + '</h3>' +
      (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div>' +
      '<button class="x" data-act="close" aria-label="닫기">' + ICON.close + '</button></div>';
  }

  /* ── 입력 필드 ────────────────────────────────────────────────────────── */
  function fieldHTML(f, value) {
    if (f.t === 'pick') {
      return '<div class="field"><label>' + esc(f.l) + '</label><div class="chips">' +
        f.opts.map(function (o) {
          return '<button type="button" class="chip' + (o.v === value ? ' on' : '') + '" data-act="pick" data-key="' + f.k + '" data-val="' + o.v + '">' + esc(o.l) + '</button>';
        }).join('') + '</div></div>';
    }
    if (f.t === 'money') {
      return '<div class="field"><label>' + esc(f.l) + '</label>' +
        '<input class="inp money" data-k="' + f.k + '" data-money="1" inputmode="numeric" autocomplete="off" placeholder="0" value="' + (value ? num(value) : '') + '"></div>';
    }
    if (f.t === 'area') {
      return '<div class="field"><label>' + esc(f.l) + '</label>' +
        '<textarea class="inp" data-k="' + f.k + '" rows="2" maxlength="80" placeholder="' + esc(f.ph || '') + '">' + esc(value || '') + '</textarea></div>';
    }
    return '<div class="field"><label>' + esc(f.l) + '</label>' +
      '<input class="inp" data-k="' + f.k + '" inputmode="' + (f.numeric ? 'decimal' : 'text') + '" autocomplete="off" placeholder="' + esc(f.ph || '') + '" value="' + esc(value || '') + '"></div>';
  }

  var ITEM_CONF = {
    income: {
      title: '수입 추가', editTitle: '수입 수정', sub: '이번 달 들어온 돈', list: 'incomes', local: true,
      defaults: function () { return { name: '', amount: 0, owner: 'me', kind: 'salary' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 성원 월급' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'owner', l: '대상', t: 'pick', opts: OWNER_OPTS },
        { k: 'kind', l: '종류', t: 'pick', opts: optsOf('income') }
      ],
      needName: true, needAmount: 'amount'
    },
    fixed: {
      title: '고정비 추가', editTitle: '고정비 수정', sub: '매달 나가는 돈', list: 'fixed', local: true,
      defaults: function () { return { name: '', amount: 0, cat: 'housing', owner: 'joint', paid: false }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 월세' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'cat', l: '분류', t: 'pick', opts: optsOf('fixed') },
        { k: 'owner', l: '담당', t: 'pick', opts: OWNER_OPTS }
      ],
      needName: true, needAmount: 'amount'
    },
    living: {
      title: '생활비 추가', editTitle: '생활비 수정', sub: '이번 달 쓴 돈', list: 'living', local: true,
      defaults: function () { return { name: '', amount: 0, cat: 'food', owner: 'me', note: '' }; },
      fields: [
        { k: 'name', l: '내용', t: 'text', ph: '예: 이마트 장보기' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'cat', l: '분류', t: 'pick', opts: optsOf('living') },
        { k: 'owner', l: '쓴 사람', t: 'pick', opts: OWNER_OPTS },
        { k: 'note', l: '메모 (선택)', t: 'text', ph: '예: 주말 장보기' }
      ],
      needName: true, needAmount: 'amount'
    },
    variable: {
      title: '변동비 추가', editTitle: '변동비 수정', sub: '비정기 지출', list: 'variable', local: true,
      defaults: function () { return { name: '', amount: 0, cat: 'family' }; },
      fields: [
        { k: 'name', l: '내용', t: 'text', ph: '예: 부모님 생신' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'cat', l: '분류', t: 'pick', opts: optsOf('variable') }
      ],
      needName: true, needAmount: 'amount'
    },
    saving: {
      title: '저축·투자 추가', editTitle: '저축·투자 수정', sub: '모으는 돈', list: 'savings', local: true,
      defaults: function () { return { name: '', amount: 0, kind: 'save', owner: 'joint' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 적금' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'kind', l: '종류', t: 'pick', opts: optsOf('saving') },
        { k: 'owner', l: '대상', t: 'pick', opts: OWNER_OPTS }
      ],
      needName: true, needAmount: 'amount'
    },
    debt: {
      title: '대출 추가', editTitle: '대출 수정', sub: '잔액과 월 상환액', list: 'debts', local: false,
      defaults: function () { return { name: '', balance: 0, monthly: 0, rate: '' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 신용대출' },
        { k: 'balance', l: '남은 잔액', t: 'money' },
        { k: 'monthly', l: '월 상환액', t: 'money' },
        { k: 'rate', l: '금리 (선택)', t: 'text', ph: '예: 5.4', numeric: true }
      ],
      needName: true, needAmount: 'balance'
    },
    asset: {
      title: '자산 추가', editTitle: '자산 수정', sub: '지금 있는 돈', list: 'assets', local: false,
      defaults: function () { return { name: '', amount: 0, kind: 'deposit' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 예금' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'kind', l: '종류', t: 'pick', opts: optsOf('asset') }
      ],
      needName: true, needAmount: 'amount'
    }
  };

  function storeFor(conf) { return conf.local ? state.months[ui.month] : state.net; }

  function openItem(kind, id) {
    var conf = ITEM_CONF[kind];
    if (!conf) return;
    ensureMonth(ui.month);
    var list = storeFor(conf)[conf.list];
    var cur = id ? list.filter(function (x) { return x.id === id; })[0] : null;
    var v = cur ? Object.assign({}, cur) : conf.defaults();
    ui.form = { kind: kind, id: id || null, values: v };
    delArmed = false;

    var body = conf.fields.map(function (f) { return fieldHTML(f, v[f.k]); }).join('');
    openSheet(
      sheetHead(cur ? conf.editTitle : conf.title, cur ? '내용을 고쳐 저장하세요' : conf.sub) +
      '<div class="sheet-body">' + body +
        '<p class="err" id="formErr" hidden></p>' +
        '<div class="formbtns">' +
          '<button class="btn ghost" data-act="close">취소</button>' +
          '<button class="btn primary" data-act="saveItem">' + (cur ? '저장' : '추가') + '</button>' +
        '</div>' +
        (cur ? '<button class="delbtn" data-act="delItem">삭제</button>' : '') +
      '</div>',
      { type: 'item' }
    );
  }

  function formError(msg) {
    var box = $('#formErr');
    if (!box) return;
    if (!msg) { box.hidden = true; box.textContent = ''; return; }
    box.hidden = false;
    box.textContent = msg;
    box.scrollIntoView({ block: 'nearest' });
  }

  function saveItem() {
    var f = ui.form;
    if (!f || !f.kind) return;
    var conf = ITEM_CONF[f.kind];
    var vals = Object.assign({}, f.values);
    $$('[data-k]', el.sheet).forEach(function (inp) {
      vals[inp.dataset.k] = inp.dataset.money === '1' ? parseMoney(inp.value) : String(inp.value).trim();
    });
    if (conf.needName && !vals.name) { formError('이름을 입력해 주세요.'); return; }
    if (conf.needAmount && !(Number(vals[conf.needAmount]) > 0)) { formError('금액을 입력해 주세요.'); return; }
    if (f.kind === 'debt') {
      vals.balance = Number(vals.balance) || 0;
      vals.monthly = Number(vals.monthly) || 0;
      vals.rate = String(vals.rate || '').trim();
    }
    var store = storeFor(conf);
    var list = store[conf.list];
    if (f.id) {
      var it = list.filter(function (x) { return x.id === f.id; })[0];
      if (!it) { closeSheet(); return; }
      Object.assign(it, vals);
    } else {
      list.push(Object.assign({ id: uid(), createdAt: Date.now() }, vals));
    }
    touch(); save(); paint(); closeSheet();
    toast(f.id ? '수정했어요' : '추가했어요');
  }

  /* ── 예산·메모 시트 ───────────────────────────────────────────────────── */
  function openBudget() {
    var m = state.months[ui.month];
    ui.form = { kind: 'budget', values: {} };
    openSheet(
      sheetHead('생활비 예산', monthLabel(ui.month) + ' 기준') +
      '<div class="sheet-body">' +
        '<div class="field"><label>이번 달 생활비 예산</label>' +
          '<input class="inp money" id="budgetInput" data-money="1" inputmode="numeric" placeholder="0" value="' + (m.budget ? num(m.budget) : '') + '"></div>' +
        '<p class="hint">식비·관리비·병원비·교통·생활용품을 모두 여기서 씁니다. 다음 달로 넘어가면 이 예산이 이어져요.</p>' +
        '<p class="err" id="formErr" hidden></p>' +
        '<div class="formbtns"><button class="btn ghost" data-act="close">취소</button>' +
        '<button class="btn primary" data-act="saveBudget">저장</button></div>' +
      '</div>',
      { type: 'budget' }
    );
  }
  function saveBudget() {
    var v = parseMoney($('#budgetInput').value);
    if (!v) { formError('예산을 입력해 주세요.'); return; }
    ensureMonth(ui.month).budget = v;
    touch(); save(); paint(); closeSheet();
    toast('예산을 ' + won(v) + '으로 정했어요');
  }

  function openMemo() {
    var m = state.months[ui.month];
    ui.form = { kind: 'memo', values: {} };
    openSheet(
      sheetHead('이번 달 메모', '초과·지출 사유를 한 줄로') +
      '<div class="sheet-body">' +
        '<div class="field"><label>메모</label>' +
          '<textarea class="inp" id="memoInput" rows="2" maxlength="80" placeholder="예: 치과 치료 32만 원이 예정에 없었어요">' + esc(m.memo || '') + '</textarea></div>' +
        '<p class="hint">예산을 넘겼을 때 홈 화면에 사유로 보여요. 비워 두면 표시하지 않아요.</p>' +
        '<div class="formbtns"><button class="btn ghost" data-act="close">취소</button>' +
        '<button class="btn primary" data-act="saveMemo">저장</button></div>' +
      '</div>',
      { type: 'memo' }
    );
  }
  function saveMemo() {
    var t = String($('#memoInput').value || '').trim().slice(0, 80);
    ensureMonth(ui.month).memo = t;
    touch(); save(); paint(); closeSheet();
    toast(t ? '메모를 저장했어요' : '메모를 비웠어요');
  }

  /* ── 설정 시트 ────────────────────────────────────────────────────────── */
  function syncLabel() {
    if (Cloud.status === 'ok') return '동기화됨' + (Cloud.lastSync ? ' · ' + timeAgo(Cloud.lastSync) : '');
    if (Cloud.status === 'syncing') return '동기화 중…';
    if (Cloud.status === 'err') return '동기화 오류';
    if (Cloud.status === 'loading') return '연결 중…';
    return '로그인 전 · 이 기기에만 저장';
  }
  function syncClass() {
    if (Cloud.status === 'ok') return 'ok';
    if (Cloud.status === 'err') return 'err';
    if (Cloud.status === 'syncing' || Cloud.status === 'loading') return 'syncing';
    return '';
  }

  function openSettings() {
    ui.form = { kind: 'settings', values: {} };
    renderSettings();
  }

  function renderSettings() {
    var u = Cloud.user;
    var account;
    if (u) {
      account = '<div class="acct"><div class="av">' + esc((u.email || '?').slice(0, 1)) + '</div>' +
          '<div class="who"><b>' + esc(u.email || u.displayName || '로그인됨') + '</b><span>둘의 가계부에 연결됐어요</span></div></div>' +
        '<div class="sync ' + syncClass() + '"><i></i>' + esc(syncLabel()) + '</div>' +
        (Cloud.err ? '<p class="err">' + esc(Cloud.err) + '</p>' : '') +
        '<div class="rowbtns"><button class="btn ghost sm" data-act="syncNow">지금 동기화</button>' +
        '<button class="btn ghost sm" data-act="logout">로그아웃</button></div>';
    } else {
      account = '<p class="hint" style="margin:0 0 12px">로그인하면 아내분과 같은 가계부를 함께 쓰고, 기기를 바꿔도 그대로 이어져요.</p>' +
        '<button class="gbtn" data-act="loginGoogle">' + ICON.google + 'Google로 로그인</button>' +
        '<div class="gapline">또는 이메일</div>' +
        '<div class="field" style="margin-top:12px"><input class="mini-inp" id="authEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="이메일"></div>' +
        '<div class="field" style="margin-top:8px"><input class="mini-inp" id="authPw" type="password" autocomplete="current-password" placeholder="비밀번호 (6자 이상)"></div>' +
        '<p class="err" id="authErr" hidden></p>' +
        '<div class="rowbtns"><button class="btn ghost sm" data-act="signupEmail">회원가입</button>' +
        '<button class="btn primary sm" data-act="loginEmail">로그인</button></div>' +
        '<p class="hint">이메일 로그인은 Firebase 콘솔에서 이메일/비밀번호 방식을 켠 뒤 쓸 수 있어요. 로그인 전 기록은 이 기기에만 저장돼요.</p>';
    }

    openSheet(
      sheetHead('설정', '계정 · 동기화 · 데이터') +
      '<div class="sheet-body">' +
        '<div class="set-sec"><h4>계정</h4><div class="set-card">' + account + '</div></div>' +
        '<div class="set-sec"><h4>데이터</h4><div class="set-card" style="padding:12px">' +
          '<button class="danger-link" data-act="clearSample">예시 데이터 비우기<span>샘플을 지우고 빈 가계부로 시작해요</span></button>' +
          '<button class="danger-link" data-act="restoreSample" style="margin-top:8px">예시 데이터 다시 넣기<span>' +
            (state.meta.sample ? '지금 예시 데이터를 처음 상태로 되돌려요' : '지금 기록을 지우고 예시 데이터를 처음 상태로 넣어요') +
          '</span></button>' +
          '<p class="hint">기록은 이 기기에 저장되고, 로그인하면 클라우드에도 함께 저장돼요. 예시 데이터는 둘의 가계부에 올라가지 않아요.</p>' +
        '</div></div>' +
        '<p class="about">SSpay v' + APP_VERSION + ' · 부부 공유 가계부</p>' +
      '</div>',
      { type: 'settings' }
    );
  }

  /* ── 이벤트 ───────────────────────────────────────────────────────────── */
  var delArmed = false;
  var clearArmed = 0;
  var restoreArmed = 0;
  var authBusy = false;

  function moveMonth(delta) {
    ui.month = shiftMonth(ui.month, delta);
    ensureMonth(ui.month);
    save();
    paint({ top: 0 });
  }

  function copyPrevFixed() {
    var k = shiftMonth(ui.month, -1);
    var src = null;
    for (var i = 0; i < 12; i++) {
      if (state.months[k] && state.months[k].fixed.length) { src = state.months[k]; break; }
      k = shiftMonth(k, -1);
    }
    if (!src) { toast('불러올 전월 고정비가 없어요'); return; }
    var m = ensureMonth(ui.month);
    var have = {};
    m.fixed.forEach(function (x) { have[x.name] = true; });
    var added = 0;
    src.fixed.forEach(function (x) {
      if (have[x.name]) return;
      m.fixed.push({ id: uid(), name: x.name, amount: x.amount, cat: x.cat, owner: x.owner, paid: false, createdAt: Date.now() });
      added++;
    });
    if (!added) { toast('이미 이번 달 고정비가 모두 있어요'); return; }
    touch(); save(); paint();
    toast(monthLabel(k) + ' 고정비 ' + added + '건을 불러왔어요');
  }

  function handleClick(e) {
    var target = e.target.closest('[data-act]');
    if (!target) {
      if (e.target.classList && e.target.classList.contains('sheet-root')) closeSheet();
      return;
    }
    var act = target.getAttribute('data-act');
    switch (act) {
      case 'tab':
        ui.tab = target.getAttribute('data-tab');
        paint({ top: 0 });
        return;
      case 'prev': moveMonth(-1); return;
      case 'next': moveMonth(1); return;
      case 'thisMonth':
        ui.month = todayKey(); ensureMonth(ui.month); save(); paint({ top: 0 }); return;
      case 'settings': openSettings(); return;
      case 'close': closeSheet(); return;
      case 'add': openItem(target.getAttribute('data-kind')); return;
      case 'edit': openItem(target.getAttribute('data-kind'), target.getAttribute('data-id')); return;
      case 'pick': {
        if (!ui.form) return;
        var key = target.getAttribute('data-key');
        var val = target.getAttribute('data-val');
        ui.form.values[key] = val;
        $$('.chip[data-key="' + key + '"]', el.sheet).forEach(function (c) {
          c.classList.toggle('on', c.getAttribute('data-val') === val);
        });
        return;
      }
      case 'paid': {
        var m = ensureMonth(ui.month);
        var it = m.fixed.filter(function (x) { return x.id === target.getAttribute('data-id'); })[0];
        if (!it) return;
        it.paid = !it.paid;
        touch(); save(); paint();
        toast(it.name + (it.paid ? ' 납부 완료' : ' 납부 취소'));
        return;
      }
      case 'saveItem': saveItem(); return;
      case 'delItem': {
        if (!ui.form || !ui.form.id) return;
        if (!delArmed) {
          delArmed = true;
          target.textContent = '한 번 더 누르면 삭제돼요';
          target.style.background = 'var(--fail-soft)';
          return;
        }
        deleteCurrent();
        return;
      }
      case 'budget': openBudget(); return;
      case 'saveBudget': saveBudget(); return;
      case 'memo': openMemo(); return;
      case 'saveMemo': saveMemo(); return;
      case 'copyFixed': copyPrevFixed(); return;
      case 'clearSample': {
        if (Date.now() - clearArmed > 3000) {
          clearArmed = Date.now();
          toast('한 번 더 누르면 예시 데이터를 지워요');
          return;
        }
        clearArmed = 0;
        var clearIt = async function () {
          if (Cloud.user && Cloud.ref) {
            var loaded = await Cloud.pullRemote();
            if (loaded) { closeSheet(); toast('클라우드 가계부를 불러왔어요'); return; }
          }
          state = emptyState();
          save(); paint({ top: 0 }); closeSheet();
          toast('빈 가계부로 시작해요');
        };
        clearIt();
        return;
      }
      case 'restoreSample': restoreSample(); return;
      case 'syncNow': Cloud.syncNow(); return;
      case 'logout': doLogout(); return;
      case 'loginGoogle': doGoogle(); return;
      case 'loginEmail': doEmail('login'); return;
      case 'signupEmail': doEmail('signup'); return;
      default: return;
    }
  }

  /* 예시 데이터 다시 넣기 — 지금 기록을 덮을 수 있으니 두 번 눌러 확인한다 */
  function isEmptyLedger() {
    var net = state.net || {};
    if (arr(net.debts).length || arr(net.assets).length) return false;
    var keys = Object.keys(state.months || {});
    for (var i = 0; i < keys.length; i++) {
      var m = state.months[keys[i]];
      if (!m) continue;
      if (Number(m.budget) || m.memo) return false;
      if (m.incomes.length || m.fixed.length || m.living.length || m.variable.length || m.savings.length) return false;
    }
    return true;
  }

  function applySample() {
    state = seedState();
    ui.tab = 'home';
    ui.month = todayKey();
    ensureMonth(ui.month);
    saveLocal();
    paint({ top: 0 });
    closeSheet();
    toast('예시 데이터를 다시 넣었어요');
  }

  function restoreSample() {
    if (!state.meta.sample && !isEmptyLedger()) {
      if (Date.now() - restoreArmed > 3000) {
        restoreArmed = Date.now();
        toast('한 번 더 누르면 지금 기록이 예시 데이터로 바뀌어요');
        return;
      }
    }
    restoreArmed = 0;
    if (Cloud.user) {
      // 둘의 가계부에 이미 기록이 있으면 예시 데이터로 덮지 않는다.
      Cloud.pullRemote().then(function (had) {
        if (had && !isEmptyLedger()) {
          toast('둘의 가계부에 기록이 있어서 예시 데이터를 넣지 않았어요');
          return;
        }
        applySample();
      }).catch(function () {
        toast('가계부를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요');
      });
      return;
    }
    applySample();
  }

  function deleteCurrent() {
    var f = ui.form;
    var conf = ITEM_CONF[f.kind];
    var store = storeFor(conf);
    store[conf.list] = store[conf.list].filter(function (x) { return x.id !== f.id; });
    touch(); save(); paint(); closeSheet();
    toast('삭제했어요');
  }

  /* ── 인증 ─────────────────────────────────────────────────────────────── */
  var AUTH_ERR = {
    'auth/invalid-email': '이메일 형식이 맞지 않아요.',
    'auth/missing-password': '비밀번호를 입력해 주세요.',
    'auth/wrong-password': '비밀번호가 맞지 않아요.',
    'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/invalid-login-credentials': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/user-not-found': '이 메일로 가입된 계정이 없어요. 회원가입을 해 주세요.',
    'auth/email-already-in-use': '이미 가입된 이메일이에요. 로그인해 주세요.',
    'auth/weak-password': '비밀번호는 6자 이상으로 정해 주세요.',
    'auth/too-many-requests': '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.',
    'auth/operation-not-allowed': 'Firebase 콘솔에서 이메일/비밀번호 로그인을 켜야 해요.',
    'auth/popup-blocked': '팝업이 막혔어요. 다시 눌러 주세요.',
    'auth/popup-closed-by-user': '로그인 창이 닫혔어요.',
    'auth/unauthorized-domain': '이 주소는 Firebase 승인된 도메인이 아니에요.',
    'auth/network-request-failed': '네트워크 연결을 확인해 주세요.'
  };
  function authMessage(e) {
    var code = (e && e.code) || '';
    if (AUTH_ERR[code]) return AUTH_ERR[code];
    var msg = (e && e.message) || '';
    if (/불러오지 못했/.test(msg)) return '동기화 모듈을 불러오지 못했어요. 네트워크를 확인해 주세요.';
    if (/network|offline|Failed to fetch/i.test(msg)) return '네트워크 연결을 확인해 주세요.';
    return msg || '로그인하지 못했어요.';
  }
  function showAuthError(msg) {
    var box = $('#authErr');
    if (box) { box.hidden = false; box.textContent = msg; }
    else toast(msg);
  }

  function authValues() {
    var email = ($('#authEmail') || {}).value || '';
    var pw = ($('#authPw') || {}).value || '';
    return { email: String(email).trim(), pw: String(pw) };
  }

  async function doEmail(mode) {
    var v = authValues();
    if (!v.email) { showAuthError('이메일을 입력해 주세요.'); return; }
    if (!v.pw || v.pw.length < 6) { showAuthError('비밀번호는 6자 이상 입력해 주세요.'); return; }
    if (authBusy) return;
    authBusy = true;
    try {
      await Cloud.ensure();
      if (mode === 'signup') await Cloud.auth.createUserWithEmailAndPassword(v.email, v.pw);
      else await Cloud.auth.signInWithEmailAndPassword(v.email, v.pw);
      authBusy = false;
      if (ui.sheetMeta && ui.sheetMeta.type === 'settings') renderSettings();
      toast(mode === 'signup' ? '가입했어요. 이제 둘이 함께 써요' : '로그인했어요');
    } catch (e) {
      authBusy = false;
      showAuthError(authMessage(e));
    }
  }

  async function doGoogle() {
    if (authBusy) return;
    authBusy = true;
    try {
      await Cloud.ensure();
      var provider = new firebase.auth.GoogleAuthProvider();
      var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
      var mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      if (standalone || mobile) {
        await Cloud.auth.signInWithRedirect(provider);
      } else {
        await Cloud.auth.signInWithPopup(provider);
      }
      authBusy = false;
    } catch (e) {
      authBusy = false;
      showAuthError(authMessage(e));
    }
  }

  async function doLogout() {
    try {
      if (Cloud.auth) await Cloud.auth.signOut();
      toast('로그아웃했어요. 이 기기 기록은 그대로 있어요');
      if (ui.sheetMeta && ui.sheetMeta.type === 'settings') renderSettings();
    } catch (e) { toast('로그아웃하지 못했어요'); }
  }

  /* ── Firestore 동기화 ─────────────────────────────────────────────────── */
  var FB_CFG = {
    apiKey: 'AIzaSyCzPzG3UVqyFgHyTXKSFDOQc-UQeJVs_5o',
    authDomain: 'fitlog-sante.firebaseapp.com',
    projectId: 'fitlog-sante',
    storageBucket: 'fitlog-sante.firebasestorage.app',
    messagingSenderId: '461693892009',
    appId: '1:461693892009:web:8857a21d817e38bd96c0b8'
  };
  var FB_SDK = 'https://www.gstatic.com/firebasejs/10.12.5/';

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('스크립트를 불러오지 못했어요')); };
      document.head.appendChild(s);
    });
  }

  var Cloud = {
    status: 'off', err: '', user: null, auth: null, db: null, ref: null,
    loading: null, timer: null, unsub: null, lastSync: 0, startedFor: null,

    setStatus: function (s, err) {
      this.status = s;
      this.err = err || '';
      if (ui.sheetMeta && ui.sheetMeta.type === 'settings' && el.sheetRoot.classList.contains('open')) {
        var node = $('.sync');
        if (node) {
          node.className = 'sync ' + syncClass();
          node.innerHTML = '<i></i>' + esc(syncLabel());
          var ebox = $('.set-card .err');
          if (this.err) {
            if (ebox) ebox.textContent = this.err;
            else {
              var p = document.createElement('p'); p.className = 'err'; p.textContent = this.err;
              node.parentNode.insertBefore(p, node.nextSibling);
            }
          } else if (ebox) { ebox.remove(); }
        }
      }
    },

    ensure: function () {
      var self = this;
      if (self.auth) return Promise.resolve(self);
      if (self.loading) return self.loading;
      self.setStatus('loading');
      self.loading = loadScript(FB_SDK + 'firebase-app-compat.js')
        .then(function () { return loadScript(FB_SDK + 'firebase-auth-compat.js'); })
        .then(function () { return loadScript(FB_SDK + 'firebase-firestore-compat.js'); })
        .then(function () {
          if (!window.firebase) throw new Error('동기화 모듈을 불러오지 못했어요');
          if (!firebase.apps.length) firebase.initializeApp(FB_CFG);
          self.auth = firebase.auth();
          self.db = firebase.firestore();
          try { self.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL); } catch (e) { /* 무시 */ }
          self.auth.onAuthStateChanged(function (u) { self.onUser(u); });
          return self;
        })
        .catch(function (e) {
          self.setStatus('err', '연결하지 못했어요. 네트워크를 확인해 주세요.');
          self.loading = null;
          throw e;
        });
      return self.loading;
    },

    onUser: function (u) {
      this.user = u || null;
      if (u) {
        this.setStatus('syncing');
        this.start();
      } else {
        this.stop();
        this.setStatus('off');
      }
      if (ui.sheetMeta && ui.sheetMeta.type === 'settings' && el.sheetRoot.classList.contains('open')) renderSettings();
    },

    start: async function () {
      if (!this.user) return;
      if (this.startedFor === this.user.uid) return;
      this.startedFor = this.user.uid;
      try {
        this.ref = this.db.collection('budgets').doc('couple-main');
        var snap = await this.ref.get();
        if (snap.exists && snap.data() && snap.data().payload) {
          var d = snap.data();
          var remote = null;
          try { remote = JSON.parse(d.payload); } catch (e) { remote = null; }
          if (remote && remote.months && (state.meta.sample || (d.updatedAt || 0) > (state.meta.updatedAt || 0))) {
            state = normalize(remote);
            state.meta.updatedAt = d.updatedAt || Date.now();
            saveLocal();
            paint({ top: 0 });
            toast('클라우드 가계부를 불러왔어요');
          } else {
            await this.push(true);
          }
        } else {
          await this.push(true);
        }
        this.listen();
        this.setStatus('ok');
        this.lastSync = Date.now();
      } catch (e) {
        this.fail(e);
      }
    },

    pullRemote: async function () {
      if (!this.ref) return false;
      try {
        var snap = await this.ref.get();
        if (!snap.exists) return false;
        var d = snap.data() || {};
        if (!d.payload) return false;
        var remote = null;
        try { remote = JSON.parse(d.payload); } catch (e) { return false; }
        if (!remote || !remote.months) return false;
        state = normalize(remote);
        state.meta.updatedAt = d.updatedAt || Date.now();
        state.meta.sample = false;
        saveLocal();
        paint({ top: 0 });
        return true;
      } catch (e) { this.fail(e); return false; }
    },

    syncNow: async function () {
      if (!this.user) { openSettings(); return; }
      try {
        await this.ensure();
        if (!this.ref) await this.start();
        await this.push(true);
        toast('동기화했어요');
      } catch (e) { this.fail(e); toast('동기화하지 못했어요'); }
    },

    push: function (immediate) {
      var self = this;
      if (!self.ref || !self.user) return Promise.resolve();
      if (state.meta.sample) return Promise.resolve();   // 예시 데이터는 공유 가계부를 덮지 않는다
      clearTimeout(self.timer);
      var run = async function () {
        if (!self.ref || !self.user) return;
        try {
          self.setStatus('syncing');
          await self.ref.set({
            payload: JSON.stringify(state),
            updatedAt: state.meta.updatedAt || Date.now(),
            updatedBy: self.user.email || self.user.uid,
            app: 'couple-budget',
            v: 1
          }, { merge: true });
          self.lastSync = Date.now();
          self.setStatus('ok');
          if (ui.sheetMeta && ui.sheetMeta.type === 'settings' && el.sheetRoot.classList.contains('open')) renderSettings();
        } catch (e) { self.fail(e); }
      };
      if (immediate) return run();
      self.timer = setTimeout(run, 900);
      return Promise.resolve();
    },

    listen: function () {
      var self = this;
      if (self.unsub) self.unsub();
      if (!self.ref) return;
      self.unsub = self.ref.onSnapshot(function (snap) {
        if (!snap.exists) return;
        var d = snap.data() || {};
        if ((d.updatedAt || 0) <= (state.meta.updatedAt || 0) || !d.payload) return;
        var remote = null;
        try { remote = JSON.parse(d.payload); } catch (e) { return; }
        if (!remote || !remote.months) return;
        state = normalize(remote);
        state.meta.updatedAt = d.updatedAt;
        saveLocal();
        paint();
        toast('배우자의 변경이 반영됐어요');
      }, function (err) { self.fail(err); });
    },

    stop: function () {
      if (this.unsub) { try { this.unsub(); } catch (e) {} }
      this.unsub = null;
      this.ref = null;
      this.startedFor = null;
      clearTimeout(this.timer);
    },

    fail: function (e) {
      var code = (e && (e.code || e.message)) || '';
      var msg;
      if (/permission-denied|insufficient permissions/i.test(code)) {
        msg = 'Firestore 권한이 없어요. 보안 규칙에 budgets 경로를 추가해 주세요.';
      } else if (/offline|unavailable|network|failed to get document/i.test(code)) {
        msg = '오프라인이에요. 연결되면 다시 저장돼요.';
      } else if (/api-key|invalid-api/i.test(code)) {
        msg = 'Firebase 설정을 확인해 주세요.';
      } else {
        msg = '동기화에 실패했어요.';
      }
      this.setStatus('err', msg);
      if (window.console && console.warn) console.warn('[cloud]', e);
    }
  };

  /* ── 이벤트 등록 ──────────────────────────────────────────────────────── */
  document.addEventListener('click', handleClick);

  document.addEventListener('input', function (e) {
    var inp = e.target;
    if (inp && inp.getAttribute && inp.getAttribute('data-money') === '1') {
      var digits = String(inp.value || '').replace(/[^\d]/g, '').slice(0, 12);
      var caretEnd = digits.length;
      inp.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      if (typeof inp.setSelectionRange === 'function') {
        try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (err) { /* noop */ }
      }
      return;
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && el.sheetRoot.classList.contains('open')) { closeSheet(); return; }
    if (e.key === 'Enter' && e.target && (e.target.id === 'authPw' || e.target.id === 'authEmail')) {
      e.preventDefault();
      doEmail('login');
    }
  });

  /* ── 시작 ─────────────────────────────────────────────────────────────── */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시 없이 동작 */ });
    });
  }

  function boot() {
    el.hdr = $('#hdr'); el.view = $('#view'); el.tabbar = $('#tabbar');
    el.sheetRoot = $('#sheetRoot'); el.sheet = $('#sheet'); el.toast = $('#toast');

    state = loadState() || seedState();
    if (!state.months[todayKey()]) ensureMonth(todayKey());
    ui.month = todayKey();
    ui.tab = 'home';
    paint({ top: 0 });
    saveLocal();
    registerSW();

    // 이전에 로그인한 적이 있으면 조용히 세션 복구를 시도한다.
    setTimeout(function () {
      try {
        var keys = Object.keys(localStorage);
        var has = keys.some(function (k) { return k.indexOf('firebase:authUser:') === 0; });
        if (has) Cloud.ensure().catch(function () {});
      } catch (e) { /* 무시 */ }
    }, 800);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 테스트/디버그용 (앱 동작에는 영향 없음)
  window.__budget = { get state() { return state; }, Cloud: Cloud, paint: paint };
})();
