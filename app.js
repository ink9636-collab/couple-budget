/* ==========================================================================
   SSpay v1.1.11
   부부 공유 월간 현금흐름·자산 관리 가계부
   - 생활비는 고정비(기본 생활비)에 포함, 넘긴 만큼만 변동비(생활비 추가)에 기록
   - v1.1.1: 고정비 납부 체크·진행률 제거, 항목마다 세부 내역(memo) 한 줄 표시
   - v1.1.2: 투자 자산의 투자금(principal)과 수익률(%) · 분석 탭 투자 수익 요약
   - v1.1.5: 이월금(carry) · 주 계좌(결혼통장) 자동 ±연동
   - v1.1.6: 고정비·변동비 ↔ 대출(targetDebtId) 상환·이자 연동, 자산·대출 월별 히스토리
   - v1.1.8: 대출 안의 사용처 내역(uses) · 날짜순 상환·이자 내역(ledger)과 시작 잔액(baseBalance)
   - v1.1.9: 사용처는 내용·금액·비고 3개만, 상환 내역은 상환(−)/사용(+) 두 가지로 단순화
   - v1.1.10: 상환·사용 내역의 ± 표기와 배지·금액 색을 맞바꿈 — 상환은 +(주황), 사용은 −(파랑). 잔액 계산은 그대로
   - v1.1.11: 주 계좌(결혼통장)의 `연결된 월별 내역`에 잔액을 움직인 수입·고정비·변동비·저축을 모두 표시
   - 탭: 홈 · 수입·고정 · 변동·자산 · 분석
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
  /* v1.1.2: 수익률은 부호를 붙여 보여 준다. (+24.0% / −8.3%) */
  function signedPct(v) {
    if (!isFinite(v)) return '';
    if (!v) return '0.0%';
    var a = Math.abs(v);
    var n = a >= 999.95 ? num(Math.round(a)) : (a >= 100 ? a.toFixed(0) : a.toFixed(1));
    return (v > 0 ? '+' : '−') + n + '%';
  }
  function signedMoney(v) {
    if (!v) return '0원';
    return (v > 0 ? '+' : '−') + num(Math.abs(v)) + '원';
  }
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
  var OWNER = { me: '성원', wife: '소영', joint: '공동' };
  var OWNER_OPTS = [{ v: 'me', l: '성원' }, { v: 'wife', l: '소영' }, { v: 'joint', l: '공동' }];
  var CATS = {
    income: { salary: '급여', extra: '부수입', carry: '이월금', etc: '기타' },
    fixed: { living: '생활비', housing: '주거', util: '관리비', telecom: '통신', sub: '구독', insurance: '보험', loan: '대출 상환', etc: '기타' },
    /* v1.1.0에서 생활비 탭은 없어졌지만, 예전 기록 라벨을 읽기 위해 남겨 둔다. */
    living: { food: '식비', util: '관리비', medical: '병원비', transit: '교통', supply: '생활용품', etc: '기타' },
    variable: { living: '생활비 추가', event: '경조사', family: '생신·명절', gift: '선물', travel: '여행', etc: '기타' },
    saving: { save: '적금', housing: '청약', invest: '주식·ETF', pension: '연금', etc: '기타' },
    asset: { deposit: '예금', housing: '청약', invest: '투자', pension: '연금', etc: '기타' }
  };
  function catLabel(kind, v) { return (CATS[kind] && CATS[kind][v]) || '기타'; }
  function optsOf(kind) { return Object.keys(CATS[kind]).map(function (k) { return { v: k, l: CATS[kind][k] }; }); }
  function ownerLabel(v) { return OWNER[v] || '공동'; }

  /* v1.1.6: 고정비·변동비를 대출에 연결할 때의 반영 방식.
     principal = 원금 상환(잔액 −) · interest_add = 마통 이자(잔액 +) · interest_only = 일반 이자(잔액 유지·기록만) */
  var DEBT_EFFECT = {
    principal: { l: '원금 상환 (잔액 −)', short: '원금 상환' },
    interest_add: { l: '마통 이자 (잔액 +)', short: '이자+' },
    interest_only: { l: '일반 이자 (잔액 유지)', short: '이자' }
  };
  function debtEffectLabel(v) { return (DEBT_EFFECT[v] || DEBT_EFFECT.principal).l; }
  function debtEffectShort(v) { return (DEBT_EFFECT[v] || DEBT_EFFECT.principal).short; }

  /* ── 상태 ─────────────────────────────────────────────────────────────── */
  var LS_KEY = 'coupleBudget.state.v1';
  var APP_VERSION = '1.1.11';
  var AXIS_COL = { income: '#0F1729', fixed: '#94A3B8', variable: '#F2B26B', saving: '#6E8FE8' };
  var state = null;
  /* v1.1.4: 홈 순자산 카드의 `대출 포함` 토글. 끄면(기본) 대출을 빼고 총 자산만 보여 준다. */
  var ui = { tab: 'home', month: todayKey(), form: null, includeDebt: false };

  var el = {};

  function arr(v) { return Array.isArray(v) ? v : []; }

  /* v1.1.6: history 배열 방어 보존 — { ym, amount|balance, principal, at } 이고
     달(ym)마다 마지막 값 하나만 남긴다. 깨진 항목은 버리고 오래된 달부터 정렬한다. */
  function normHistory(v) {
    var byYm = {};
    arr(v).forEach(function (h) {
      if (!h || typeof h !== 'object') return;
      var ym = typeof h.ym === 'string' ? h.ym : '';
      if (!/^\d{4}-\d{2}$/.test(ym)) return;
      var e = { ym: ym, at: Number(h.at) || 0 };
      if ('amount' in h) e.amount = Math.max(0, Number(h.amount) || 0);
      if ('principal' in h) e.principal = Math.max(0, Number(h.principal) || 0);
      if ('balance' in h) e.balance = Math.max(0, Number(h.balance) || 0);
      byYm[ym] = e;
    });
    return Object.keys(byYm).sort().map(function (k) { return byYm[k]; });
  }

  /* v1.1.8: 대출 하나 안의 사용처 내역(uses) · 상환 전 시작 잔액(baseBalance) ·
     날짜순 상환/사용 내역(ledger). 클라우드에서 내려온 값이 깨져 있어도 앱이 죽지 않게
     형태를 맞춰 보존한다(모르는 값은 버리지 않고 이름·비고는 그대로 둔다).
     v1.1.9: 화면에는 내용·금액·비고만 쓰지만, 예전에 저장된 금리·월 이자·상환일 값은 지우지 않고 그대로 둔다. */
  function normUse(u) {
    if (!u || typeof u !== 'object') return null;
    return {
      id: (typeof u.id === 'string' && u.id) ? u.id : uid(),
      name: typeof u.name === 'string' ? u.name : '',
      amount: Math.max(0, Math.round(Number(u.amount) || 0)),
      rate: u.rate == null ? '' : String(u.rate),
      monthly: Math.max(0, Math.round(Number(u.monthly) || 0)),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(u.dueDate || '')) ? String(u.dueDate) : '',
      memo: typeof u.memo === 'string' ? u.memo : ''
    };
  }
  function normUses(v) { return arr(v).map(normUse).filter(Boolean); }
  /* 날짜 오름차순(같은 날은 입력 순서) — 표와 계산이 늘 같은 순서를 쓰도록 한 곳에서 정한다. */
  function ledgerCompare(a, b) {
    var ad = a.date || '9999-99-99', bd = b.date || '9999-99-99';
    if (ad !== bd) return ad < bd ? -1 : 1;
    if ((Number(a.at) || 0) !== (Number(b.at) || 0)) return (Number(a.at) || 0) - (Number(b.at) || 0);
    return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
  }
  function normLedgerRow(e) {
    if (!e || typeof e !== 'object') return null;
    var amt = Math.max(0, Math.round(Number(e.amount) || 0));
    if (!amt) return null;
    var d = String(e.date || '');
    return {
      id: (typeof e.id === 'string' && e.id) ? e.id : uid(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '',
      type: e.type === 'repay' ? 'repay' : 'use',
      amount: amt,
      memo: typeof e.memo === 'string' ? e.memo : '',
      at: Number(e.at) || 0
    };
  }
  function normLedger(v) { return arr(v).map(normLedgerRow).filter(Boolean).sort(ledgerCompare); }

  function normItem(x) {
    var o = Object.assign({}, x);
    o.id = o.id || uid();
    o.name = typeof o.name === 'string' ? o.name : '';
    if ('amount' in o) o.amount = Number(o.amount) || 0;
    if ('balance' in o) o.balance = Number(o.balance) || 0;
    if ('monthly' in o) o.monthly = Number(o.monthly) || 0;
    o.memo = typeof o.memo === 'string' ? o.memo : '';
    /* v1.1.2: 투자금(principal)은 숫자로만 보존하고 음수·문자는 0으로 막는다. */
    if ('principal' in o) o.principal = Math.max(0, Number(o.principal) || 0);
    /* v1.1.2: 저축·투자에 연결한 자산 id(없으면 빈 문자열) */
    o.targetAssetId = typeof o.targetAssetId === 'string' ? o.targetAssetId : '';
    /* v1.1.6: 고정비·변동비에 연결한 대출 id와 반영 방식(원금 상환·마통 이자·일반 이자) */
    o.targetDebtId = typeof o.targetDebtId === 'string' ? o.targetDebtId : '';
    o.debtEffect = DEBT_EFFECT[o.debtEffect] ? o.debtEffect : 'principal';
    /* v1.1.6: 저축·투자의 구분 — deposit(입금·매수, 기본) / withdraw(회수·매도) */
    o.flow = o.flow === 'withdraw' ? 'withdraw' : 'deposit';
    /* v1.1.6: 자산·대출의 월별 스냅샷(ym별 마지막 값만 남긴다) */
    o.history = normHistory(o.history);
    /* v1.1.8: 대출의 사용처·시작 잔액·날짜순 상환/이자 내역은 클라우드 저장·복원에서 유실되지 않게 보존 */
    if ('uses' in o) o.uses = normUses(o.uses);
    if ('ledger' in o) o.ledger = normLedger(o.ledger);
    if ('baseBalance' in o) {
      var bb = Number(o.baseBalance);
      if (o.baseBalance == null || o.baseBalance === '' || !isFinite(bb)) delete o.baseBalance;
      else o.baseBalance = Math.max(0, Math.round(bb));
    }
    /* v1.1.1: 납부 체크를 화면에서 없앴지만, 예전 저장 데이터의 paid 값은 그대로 보존한다. */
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
    s.net.assets = arr(s.net.assets).map(function (a) {
      var o = normItem(a);
      o.principal = Math.max(0, Number(o.principal) || 0);
      return o;
    });
    s.months = (s.months && typeof s.months === 'object') ? s.months : {};
    Object.keys(s.months).forEach(function (k) {
      var m = s.months[k] || {};
      var fixed = arr(m.fixed).map(normItem);
      // v1.1.0: 생활비 탭이 없어져도 예전 기록이 사라지지 않도록 고정비(생활비)로 옮긴다.
      arr(m.living).map(normItem).forEach(function (x) {
        fixed.push(Object.assign({}, x, { cat: 'living' }));
      });
      s.months[k] = {
        budget: Number(m.budget) || 0,
        memo: typeof m.memo === 'string' ? m.memo : '',
        incomes: arr(m.incomes).map(normItem),
        fixed: fixed,
        living: [],
        variable: arr(m.variable).map(normItem),
        savings: arr(m.savings).map(normItem)
      };
    });
    s.v = 2;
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

  function emptyState() {
    /* v1.1.2: 예시 데이터 없이 빈 가계부로 시작한다.
       updatedAt 0 = 이 기기에서 아직 아무것도 고치지 않은 상태 →
       로그인하면 클라우드 기록을 먼저 받아오고, 빈 가계부로 덮어쓰지 않는다. */
    var s = normalize({ v: 1, meta: { updatedAt: 0, sample: false }, months: {}, net: { debts: [], assets: [] } });
    s.months[ui.month] = emptyMonth();
    return s;
  }

  /* ── 계산 ─────────────────────────────────────────────────────────────── */
  function calc(m) {
    m = m || emptyMonth();
    /* v1.1.5: 이월금(kind 'carry')은 이번 달 번 돈이 아니라 지난달에서 넘어온 돈이다.
       그래서 수입 통계(수입 합계·저축률·4대 축·분석)에서는 빼고, `남은 돈`에만 더한다. */
    var income = 0, carry = 0;
    (m.incomes || []).forEach(function (x) {
      var v = Number(x.amount) || 0;
      if (x.kind === 'carry') carry += v;
      else income += v;
    });
    var fixed = sumBy(m.fixed, 'amount');
    var variable = sumBy(m.variable, 'amount');
    /* v1.1.6: 저축·투자는 입금·매수(deposit) +, 회수·매도(withdraw) − 로 합산한다.
       회수한 달은 내보내는 돈이 줄어드는 것이라 `남은 돈`이 그만큼 늘어난다. */
    var saving = m.savings.reduce(function (s, x) {
      var v = Number(x.amount) || 0;
      return s + (x.flow === 'withdraw' ? -v : v);
    }, 0);
    var livingExtra = m.variable.reduce(function (s, x) { return s + (x.cat === 'living' ? x.amount : 0); }, 0);
    var spend = fixed + variable;
    var outflow = spend + saving;
    return {
      income: income, fixed: fixed,
      variable: variable, saving: saving, livingExtra: livingExtra,
      carry: carry,
      spend: spend, outflow: outflow, left: income + carry - outflow,
      saveRate: income > 0 ? (saving / income) * 100 : 0,
      spendRate: income > 0 ? (spend / income) * 100 : 0
    };
  }

  function netTotals() {
    var assets = sumBy(state.net.assets, 'amount');
    var debts = sumBy(state.net.debts, 'balance');
    var monthly = sumBy(state.net.debts, 'monthly');
    return { assets: assets, debts: debts, monthly: monthly, net: assets - debts, debtCount: state.net.debts.length };
  }

  /* v1.1.2: 투자금(principal)이 있는 투자 자산만 모아 평가 손익을 계산한다. */
  function investStat(x) {
    var p = Number(x.principal) > 0 ? Number(x.principal) : 0;
    var now = Number(x.amount) || 0;
    var diff = now - p;
    return {
      principal: p, now: now, diff: diff,
      pct: p > 0 ? (diff / p) * 100 : 0,
      dir: diff > 0 ? 'up' : (diff < 0 ? 'down' : 'flat')
    };
  }
  function investTotals() {
    var list = arr(state.net.assets).filter(function (a) {
      return a.kind === 'invest' && Number(a.principal) > 0;
    });
    var principal = 0, now = 0;
    list.forEach(function (a) { principal += Number(a.principal) || 0; now += Number(a.amount) || 0; });
    var diff = now - principal;
    return {
      list: list, count: list.length, principal: principal, now: now, diff: diff,
      pct: principal > 0 ? (diff / principal) * 100 : 0,
      dir: diff > 0 ? 'up' : (diff < 0 ? 'down' : 'flat')
    };
  }

  function linkedAsset(id) {
    if (!id) return null;
    return arr(state.net.assets).filter(function (a) { return a.id === id; })[0] || null;
  }
  /* 저축·투자와 연결된 자산의 잔액을 같은 차액만큼 움직인다. 투자 자산이면 투자금도 함께. */
  function shiftAsset(assetId, delta) {
    var a = linkedAsset(assetId);
    if (!a || !delta) return false;
    a.amount = Math.max(0, (Number(a.amount) || 0) + delta);
    if (a.kind === 'invest' && Number(a.principal) > 0) {
      a.principal = Math.max(0, (Number(a.principal) || 0) + delta);
    }
    return true;
  }
  function assetName(id) {
    var a = linkedAsset(id);
    return a ? (a.name || '이름 없음') : '';
  }

  /* v1.1.6: 대출 연결 — 고정비·변동비가 연결한 대출 잔액에 미치는 차액.
     반환값은 { 대출id: 차액 } 이고, interest_only는 잔액을 움직이지 않아 빈 객체다. */
  function linkedDebt(id) {
    if (!id) return null;
    return arr(state.net.debts).filter(function (d) { return d.id === id; })[0] || null;
  }
  function debtName(id) {
    var d = linkedDebt(id);
    return d ? (d.name || '이름 없는 대출') : '';
  }
  /* '연결할 대출' 칩: 연결 안 함 + 지금 등록된 대출 */
  function debtLinkOpts() {
    var opts = [{ v: '', l: '연결 안 함' }];
    arr(state.net.debts).forEach(function (d) {
      opts.push({ v: d.id, l: d.name || '이름 없는 대출' });
    });
    return opts;
  }
  function itemDebtDelta(kind, x) {
    var out = {};
    if (!x) return out;
    if (kind !== 'fixed' && kind !== 'variable') return out;
    var id = String(x.targetDebtId || '');
    var amt = Number(x.amount) || 0;
    if (!id || !amt) return out;
    if (x.debtEffect === 'interest_add') out[id] = amt;
    else if (x.debtEffect === 'interest_only') { /* 잔액 유지: 목록에만 기록한다 */ }
    else out[id] = -amt;
    return out;
  }
  /* 저장 전·후의 대출 영향을 비교해 달라진 만큼만 잔액에 적용한다. */
  function applyDebtDeltas(before, after) {
    var ids = Object.keys(before || {});
    Object.keys(after || {}).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    var touched = [];
    ids.forEach(function (id) {
      var d = ((after || {})[id] || 0) - ((before || {})[id] || 0);
      if (!d) return;
      var t = arr(state.net.debts).filter(function (x) { return x.id === id; })[0];
      if (!t) return;
      t.balance = Math.max(0, (Number(t.balance) || 0) + d);
      recordSnapshot('debt', t);
      touched.push(t.name || '대출');
    });
    return touched;
  }

  /* v1.1.6: 자산·대출의 이번 달 스냅샷을 history에 남긴다(같은 달은 최신값으로 갱신). */
  function recordSnapshot(kind, item, ym) {
    if (!item) return;
    var key = String(ym || ui.month || todayKey());
    if (!/^\d{4}-\d{2}$/.test(key)) key = todayKey();
    if (!Array.isArray(item.history)) item.history = [];
    var e = { ym: key, at: Date.now() };
    if (kind === 'asset') {
      e.amount = Math.max(0, Number(item.amount) || 0);
      e.principal = Math.max(0, Number(item.principal) || 0);
    } else {
      e.balance = Math.max(0, Number(item.balance) || 0);
    }
    var hit = -1;
    for (var i = 0; i < item.history.length; i++) {
      if (item.history[i] && item.history[i].ym === key) hit = i;
    }
    if (hit >= 0) item.history[hit] = Object.assign({}, item.history[hit], e);
    else item.history.push(e);
    item.history.sort(function (a, b) { return a.ym < b.ym ? -1 : (a.ym > b.ym ? 1 : 0); });
  }

  /* v1.1.5: 주 계좌(결혼통장) — 급여는 +, 고정비·변동비·저축은 − 로 잔액이 따라 움직인다.
     `net.mainAssetId`를 정한 적이 없으면 이름에 '결혼통장'이 들어간 첫 자산을 주 계좌로 본다.
     `mainAssetId: ''`는 사용자가 연동을 꺼 둔 상태다. */
  function mainAsset() {
    var assets = arr(state.net.assets);
    var id = state.net.mainAssetId;
    if (typeof id === 'string') {
      if (!id) return null;
      return assets.filter(function (a) { return a.id === id; })[0] || null;
    }
    return assets.filter(function (a) { return String(a.name || '').indexOf('결혼통장') >= 0; })[0] || null;
  }
  function mainAssetId() { var a = mainAsset(); return a ? a.id : ''; }
  function isMainAsset(id) { return !!id && id === mainAssetId(); }
  /* 항목 하나가 자산 잔액에 미치는 금액(부호 포함).
     수입은 주 계좌 +, 고정비·변동비·저축은 주 계좌 −, 저축에 연결한 자산은 +.
     이월금(kind 'carry')은 이미 통장에 있던 돈이라 주 계좌를 움직이지 않는다. */
  function itemAssetDelta(kind, x, mainId) {
    var out = {};
    if (!x) return out;
    var amt = Number(x.amount) || 0;
    if (!amt) return out;
    if (kind === 'income') {
      if (x.kind !== 'carry' && mainId) out[mainId] = amt;
    } else if (kind === 'fixed' || kind === 'variable') {
      if (mainId) out[mainId] = -amt;
    } else if (kind === 'saving') {
      /* v1.1.6: 입금·매수는 주 계좌 −/연결 자산 +, 회수·매도는 그 반대. */
      var sign = x.flow === 'withdraw' ? 1 : -1;
      if (mainId) out[mainId] = sign * amt;
      var t = String(x.targetAssetId || '');
      if (t) out[t] = (out[t] || 0) - sign * amt;   /* 주 계좌와 같으면 서로 상쇄된다 */
    }
    return out;
  }
  /* 저장 전·후의 영향을 비교해 달라진 만큼만 자산 잔액에 적용한다. */
  function applyAssetDeltas(before, after) {
    var ids = Object.keys(before || {});
    Object.keys(after || {}).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    var touched = [];
    ids.forEach(function (id) {
      var d = ((after || {})[id] || 0) - ((before || {})[id] || 0);
      if (!d) return;
      var a = arr(state.net.assets).filter(function (x) { return x.id === id; })[0];
      if (!a) return;
      a.amount = Math.max(0, (Number(a.amount) || 0) + d);
      /* v1.1.6: 투자 자산(투자금 > 0)은 입금·매수/회수·매도만큼 투자금도 함께 움직인다. */
      if (Number(a.principal) > 0) a.principal = Math.max(0, (Number(a.principal) || 0) + d);
      recordSnapshot('asset', a);
      touched.push(a.name || '자산');
    });
    return touched;
  }

  function monthSummary(key) {
    var m = state.months[key];
    var c = calc(m || emptyMonth());
    return { key: key, calc: c, filled: !!(c.income || c.carry || c.fixed || c.variable || c.saving) };
  }

  /* ── 공통 조각 ────────────────────────────────────────────────────────── */
  function emptyBox(title, sub) {
    return '<div class="empty"><b>' + esc(title) + '</b>' + (sub ? esc(sub) : '') + '</div>';
  }
  function ownerTag(owner) {
    return '<span class="tag ' + (owner || 'joint') + '">' + ownerLabel(owner) + '</span>';
  }
  /* 항목 이름 아래 한 줄로 보이는 세부 내역(이체 계좌·구성 등) */
  function memoLine(x) {
    var s = String(x.memo == null ? '' : x.memo).trim();
    return s ? '<span class="mem">' + esc(s) + '</span>' : '';
  }
  function catTag(kind, v) {
    return '<span class="tag">' + catLabel(kind, v) + '</span>';
  }
  /* v1.1.6: 고정비·변동비가 대출에 연결됐을 때 행에 붙는 `↔ 대출명 · 이자+` 태그 */
  function debtTag(x) {
    var d = linkedDebt(x && x.targetDebtId);
    if (!d) return '';
    var label = d.name || '대출';
    if (x.debtEffect !== 'interest_only') label += ' · ' + debtEffectShort(x.debtEffect);
    return '<span class="tag linktag debt">↔ ' + esc(label) + '</span>';
  }
  function rowIcon(name) { return '<span class="ico">' + ICON[name] + '</span>'; }

  /* ── 뷰: 홈 ───────────────────────────────────────────────────────────── */
  function heroHTML(c) {
    var neg = c.left < 0;
    var carries = c.carry > 0;
    var basis = c.income + (c.carry || 0);
    /* v1.1.5: 이월금이 있으면 `수입의 N%`가 아니라 이월금까지 합친 돈을 기준으로 보여 준다. */
    var sub;
    if (neg) {
      sub = carries
        ? '이월금까지 써도 ' + won(-c.left) + '만큼 모자라요'
        : '쓰고 모은 돈이 수입보다 ' + won(-c.left) + ' 많아요';
    } else if (c.income > 0) {
      sub = (carries ? '이월 포함 수입의 ' : '수입의 ') + pctText(c.left, carries ? basis : c.income) + '가 남았어요';
    } else if (carries) {
      sub = '이월 ' + won(c.carry) + ' 포함 기준';
    } else {
      sub = '이번 달 수입을 넣어 주세요';
    }
    return '<section class="hero">' +
      '<div class="hero-k">' + monthLabel(ui.month) + ' 남은 돈</div>' +
      '<div class="hero-amt' + (neg ? ' neg' : '') + '"><b>' + num(c.left) + '</b><span>원</span></div>' +
      '<div class="hero-sub">' + sub + '</div>' +
      '<div class="hero-row">' +
        '<div class="c"><div class="k">수입</div><div class="v">' + num(c.income) + '</div>' +
          (carries ? '<div class="k2">이월 ' + won(c.carry) + '</div>' : '') + '</div>' +
        '<div class="c"><div class="k">지출</div><div class="v">' + num(c.spend) + '</div></div>' +
        '<div class="c"><div class="k">저축률</div><div class="v lime">' + (c.income > 0 ? c.saveRate.toFixed(1) : '0') + '%</div></div>' +
      '</div>' +
    '</section>';
  }

  function axesHTML(c) {
    var base = c.income > 0 ? c.income : 1;
    var list = [
      { n: '수입', v: c.income, col: AXIS_COL.income, w: c.income > 0 ? 100 : 0, note: '' },
      { n: '고정비', v: c.fixed, col: AXIS_COL.fixed, w: ratio(c.fixed, base), note: '생활비 포함' },
      { n: '변동비', v: c.variable, col: AXIS_COL.variable, w: ratio(c.variable, base), note: '' },
      { n: '저축·투자', v: c.saving, col: AXIS_COL.saving, w: ratio(c.saving, base), note: '' }
    ];
    var rows = list.map(function (a) {
      return '<div class="axis">' +
        '<div class="axis-top"><span class="axis-name"><i class="dot" style="background:' + a.col + '"></i>' + a.n +
          (a.note ? '<em class="axis-note">' + a.note + '</em>' : '') + '</span>' +
        '<span class="axis-val">' + num(a.v) + '<em>' + Math.round(a.w) + '%</em></span></div>' +
        '<div class="bar"><i style="width:' + Math.max(a.w, a.v > 0 ? 2 : 0) + '%;background:' + a.col + '"></i></div>' +
      '</div>';
    }).join('');
    return '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>4대 축</h2><p class="sub">수입 대비 비중 · 남은 돈 = ' +
        (c.carry > 0 ? '수입 + 이월금' : '수입') + ' − 고정비 − 변동비 − 저축</p></div></div>' +
      rows + '</div></section>';
  }

  function variableCardHTML(m, c) {
    var rows = m.variable.slice(0, 6);
    var more = m.variable.length - rows.length;
    return '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>이번 달 변동비</h2><p class="sub">' +
        (m.variable.length ? m.variable.length + '건 · ' + won(c.variable) : '생활비를 넘긴 만큼만 여기에 적어요') +
        '</p></div>' +
        '<button class="link" data-act="tab" data-tab="assets">전체</button></div>' +
      (m.variable.length
        ? rows.map(variableRow).join('') + (more > 0 ? '<div class="morenote">외 ' + more + '건 더 있어요</div>' : '')
        : emptyBox('이번 달 변동비가 없어요', '경조사·생활비 추가가 생기면 적어 두세요')) +
      '</div></section>';
  }

  /* v1.1.4: 기본은 대출을 빼고 총 자산만. 헤더의 `대출 포함` 토글을 켜면 부채·순자산까지 보여 준다. */
  function netCardHTML(net) {
    var on = !!ui.includeDebt;
    var sub = on
      ? '대출 포함 · 월 상환 ' + won(net.monthly)
      : '대출 제외 기준 · 대출 ' + net.debtCount + '건';
    var rows = on
      ? '<div class="nwrow"><span>총 자산</span><b>' + won(net.assets) + '</b></div>' +
        '<div class="nwrow debt"><span>총 부채</span><b>−' + num(net.debts) + '원</b></div>' +
        '<div class="nwrow total"><span>순자산</span><b class="' + (net.net < 0 ? 'neg' : '') + '">' + num(net.net) + '원</b></div>'
      : '<div class="nwrow total"><span>총 자산</span><b class="' + (net.assets < 0 ? 'neg' : '') + '">' + num(net.assets) + '원</b></div>';
    return '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>순자산</h2><p class="sub">' + sub + '</p></div>' +
        '<div class="chead-tools">' +
          '<button class="pill' + (on ? ' on' : '') + '" data-act="toggleDebt" aria-pressed="' + (on ? 'true' : 'false') + '">' +
            (on ? '대출 포함 중' : '대출 포함') + '</button>' +
          '<button class="link" data-act="tab" data-tab="assets">관리</button>' +
        '</div></div>' +
      '<div class="nw">' + rows + '</div>' +
    '</div></section>';
  }

  function startCardHTML() {
    return '<section class="sec"><div class="card startcard">' +
      '<h2>이번 달을 채워 볼까요?</h2>' +
      '<p class="sub">수입과 고정비를 넣으면 남은 돈과 저축률을 계산해 드려요.</p>' +
      '<div class="quick">' +
        '<button class="btn primary" data-act="add" data-kind="income">' + ICON.in + '수입 추가</button>' +
        '<button class="btn ghost" data-act="add" data-kind="fixed">' + ICON.card + '고정비 추가</button>' +
      '</div>' +
      '<p class="hint">기본 생활비도 고정비에 넣어요. 넘긴 만큼만 변동비에 적으면 돼요.</p>' +
    '</div></section>';
  }

  function viewHome() {
    var m = state.months[ui.month];
    var c = calc(m);
    var net = netTotals();
    var blank = !c.income && !c.carry && !c.fixed && !c.variable && !c.saving &&
      !state.net.debts.length && !state.net.assets.length;
    if (blank) return heroHTML(c) + startCardHTML();
    return heroHTML(c) +
      axesHTML(c) +
      variableCardHTML(m, c) +
      netCardHTML(net);
  }

  /* ── 뷰: 수입·고정 ────────────────────────────────────────────────────── */
  function incomeRow(x) {
    return '<button class="row" data-act="edit" data-kind="income" data-id="' + x.id + '">' +
      rowIcon('in') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span>' + memoLine(x) +
        '<span class="s">' + ownerTag(x.owner) + catTag('income', x.kind) + '</span></span>' +
      '<span class="amt pos">+' + num(x.amount) + '</span>' +
    '</button>';
  }
  function fixedRow(x) {
    return '<button class="row" data-act="edit" data-kind="fixed" data-id="' + x.id + '">' +
      rowIcon('card') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span>' + memoLine(x) +
        '<span class="s">' + catTag('fixed', x.cat) + ownerTag(x.owner) + debtTag(x) + '</span></span>' +
      '<span class="amt">' + num(x.amount) + '</span>' +
    '</button>';
  }

  function viewIncomeFixed() {
    var m = state.months[ui.month];
    var c = calc(m);
    return '<section class="sec">' +
      '<div class="sech"><div><h2>수입</h2><p class="sub">이번 달 합계 ' + won(c.income) +
        (c.carry > 0 ? '<em class="carrynote">이월 ' + won(c.carry) + '</em>' : '') + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="income" aria-label="수입 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (m.incomes.length ? m.incomes.map(incomeRow).join('') : emptyBox('아직 수입이 없어요', '월급·부수입을 추가해 보세요')) + '</div>' +
    '</section>' +

    '<section class="sec">' +
      '<div class="sech"><div><h2>고정비</h2><p class="sub">월 자동이체 합계 ' + won(c.fixed) + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="fixed" aria-label="고정비 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' +
        (m.fixed.length ? m.fixed.map(fixedRow).join('') : emptyBox('고정비가 비어 있어요', '월세·통신·기본 생활비를 넣어 두세요')) +
      '</div>' +
      '<p class="note">매달 빠져나가는 금액을 적어 두는 곳입니다. 기본 생활비도 여기 고정비로 넣고, 넘긴 만큼만 <b>변동·자산</b> 탭의 <b>생활비 추가</b>로 적습니다.</p>' +
      '<button class="btn ghost block" data-act="copyFixed" style="margin-top:10px">' + ICON.copy + '전월 고정비 불러오기</button>' +
    '</section>';
  }

  /* 자산 섹션 부제: 투자 수익률이 있으면 함께 적는다 */
  function invSub() {
    var inv = investTotals();
    return inv.count ? ' · 투자 ' + signedPct(inv.pct) : '';
  }

  /* ── 뷰: 변동·자산 ────────────────────────────────────────────────────── */
  function variableRow(x) {
    return '<button class="row" data-act="edit" data-kind="variable" data-id="' + x.id + '">' +
      rowIcon('bag') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span>' + memoLine(x) +
        '<span class="s">' + catTag('variable', x.cat) + debtTag(x) + '</span></span>' +
      '<span class="amt neg">−' + num(x.amount) + '</span>' +
    '</button>';
  }
  function savingRow(x) {
    var link = x.targetAssetId ? assetName(x.targetAssetId) : '';
    var out = x.flow === 'withdraw';
    return '<button class="row" data-act="edit" data-kind="saving" data-id="' + x.id + '">' +
      rowIcon('bank') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span>' + memoLine(x) +
        '<span class="s">' + catTag('saving', x.kind) +
          (out ? '<span class="tag flowout">회수·매도</span>' : '') +
          ownerTag(x.owner) +
          (link ? '<span class="tag linktag">↔ ' + esc(link) + '</span>' : '') + '</span></span>' +
      '<span class="amt' + (out ? ' pos' : '') + '">' + (out ? '+' : '') + num(x.amount) + '</span>' +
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
    var st = x.kind === 'invest' ? investStat(x) : null;
    var inv = (st && st.principal > 0)
      ? '<span class="inv ' + st.dir + '">투자금 ' + num(st.principal) + ' · ' + signedPct(st.pct) + '</span>'
      : '';
    return '<button class="row" data-act="edit" data-kind="asset" data-id="' + x.id + '">' +
      rowIcon('bank') +
      '<span class="tx"><span class="t">' + esc(x.name) + '</span>' + inv + memoLine(x) +
        '<span class="s">' + catTag('asset', x.kind) + '</span></span>' +
      '<span class="amt">' + num(x.amount) + '</span>' +
    '</button>';
  }

  function viewAssets() {
    var m = state.months[ui.month];
    var c = calc(m);
    var net = netTotals();
    var extra = c.livingExtra;
    return '<section class="sec">' +
      '<div class="sech"><div><h2>변동비</h2><p class="sub">이번 달 ' + won(c.variable) + (extra ? ' · 생활비 추가 ' + won(extra) : '') + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="variable" aria-label="변동비 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (m.variable.length ? m.variable.map(variableRow).join('') : emptyBox('변동비가 없어요', '생활비를 넘겼거나 경조사가 있을 때 적어 두세요')) + '</div>' +
      '<p class="note">기본 생활비는 고정비에 있으니, 여기에는 이번 달 넘긴 생활비와 경조사만 적습니다.</p>' +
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
      '<div class="sech"><div><h2>자산</h2><p class="sub">합계 ' + won(net.assets) + invSub() + '</p></div>' +
        '<button class="plus" data-act="add" data-kind="asset" aria-label="자산 추가">' + ICON.plus + '</button></div>' +
      '<div class="card">' + (state.net.assets.length ? state.net.assets.map(assetRow).join('') : emptyBox('등록된 자산이 없어요', '예금·청약·투자 잔액을 적어 두세요')) + '</div>' +
    '</section>';
  }

  /* ── 뷰: 분석 ─────────────────────────────────────────────────────────── */
  function fmtWan(v) {
    if (!v) return '0';
    var w = Math.round((v / 10000) * 10) / 10;
    return (w % 1 === 0 ? num(w) : w.toFixed(1)) + '만';
  }
  function niceTop(v) {
    if (!(v > 0)) return 1000000;
    var mag = Math.pow(10, Math.floor(Math.log10(v)));
    var n = v / mag;
    var cands = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    var m = 10;
    for (var i = 0; i < cands.length; i++) {
      if (n <= cands[i]) { m = cands[i]; break; }
    }
    return m * mag;
  }
  function legendHTML(items) {
    return '<div class="legend">' + items.map(function (it) {
      return '<span><i style="background:' + it.c + '"></i>' + it.n + '</span>';
    }).join('') + '</div>';
  }
  function shareRowHTML(name, amount, pctv, color) {
    return '<div class="share"><span class="n"><i class="dot" style="background:' + (color || AXIS_COL.income) + '"></i>' + esc(name) + '</span>' +
      '<span class="v">' + num(amount) + '원<em>' + pctv + '%</em></span></div>';
  }

  function trendChartSVG(rows) {
    var W = 320, H = 168, padL = 34, padR = 4, padT = 12, padB = 24;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var max = 0;
    rows.forEach(function (r) {
      max = Math.max(max, r.income, r.fixed + r.variable, r.saving);
    });
    var top = niceTop(max);
    var base = padT + plotH;
    var g = plotW / rows.length;
    var bw = Math.min(14, Math.max(7, g * 0.2));
    var gap = 3;
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="최근 ' + rows.length + '개월 수입·지출·저축 추이">';
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + plotH * (1 - f);
      s += '<line class="ch-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>';
      s += '<text class="ch-t" x="' + (padL - 7) + '" y="' + (y + 3.2).toFixed(1) + '" text-anchor="end">' + fmtWan(top * f) + '</text>';
    });
    rows.forEach(function (r, i) {
      var cx = padL + g * (i + 0.5);
      var x0 = cx - (bw * 3 + gap * 2) / 2;
      var hIn = r.income > 0 ? Math.max(2, (r.income / top) * plotH) : 0;
      if (hIn) {
        s += '<rect x="' + x0.toFixed(1) + '" y="' + (base - hIn).toFixed(1) + '" width="' + bw + '" height="' + hIn.toFixed(1) + '" rx="3" fill="' + AXIS_COL.income + '"/>';
      }
      var xf = x0 + bw + gap;
      var hf = r.fixed > 0 ? Math.max(1.5, (r.fixed / top) * plotH) : 0;
      var hv = r.variable > 0 ? Math.max(1.5, (r.variable / top) * plotH) : 0;
      if (hf) {
        s += '<rect x="' + xf.toFixed(1) + '" y="' + (base - hf).toFixed(1) + '" width="' + bw + '" height="' + hf.toFixed(1) + '" rx="' + (hv ? 0 : 3) + '" fill="' + AXIS_COL.fixed + '"/>';
      }
      if (hv) {
        s += '<rect x="' + xf.toFixed(1) + '" y="' + (base - hf - hv - (hf ? 1.5 : 0)).toFixed(1) + '" width="' + bw + '" height="' + hv.toFixed(1) + '" rx="3" fill="' + AXIS_COL.variable + '"/>';
      }
      var hs = r.saving > 0 ? Math.max(2, (r.saving / top) * plotH) : 0;
      if (hs) {
        s += '<rect x="' + (xf + bw + gap).toFixed(1) + '" y="' + (base - hs).toFixed(1) + '" width="' + bw + '" height="' + hs.toFixed(1) + '" rx="3" fill="' + AXIS_COL.saving + '"/>';
      }
      s += '<text class="ch-x' + (r.cur ? ' on' : '') + '" x="' + cx.toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle">' + r.label + '</text>';
    });
    return s + '</svg>';
  }

  function summaryCardHTML(c) {
    var prev = state.months[shiftMonth(ui.month, -1)];
    var pc = prev ? calc(prev) : null;
    var hasPrev = !!(pc && (pc.income || pc.spend || pc.saving));
    function delta(now, before) {
      if (!hasPrev) return '지난달 기록 없음';
      var v = now - before;
      if (!v) return '지난달과 같아요';
      return '지난달보다 ' + (v > 0 ? '+' : '−') + num(Math.abs(v)) + '원';
    }
    function cell(k, value, foot, cls) {
      return '<div class="kpi"><span class="k">' + k + '</span>' +
        '<b' + (cls ? ' class="' + cls + '"' : '') + '>' + value + '<small>원</small></b>' +
        '<span class="d">' + foot + '</span></div>';
    }
    return '<section class="sec"><div class="card">' +
      '<div class="chead"><div><h2>이번 달 요약</h2><p class="sub">' + monthLabel(ui.month) + ' · 지난달과 비교</p></div></div>' +
      '<div class="kpis">' +
        cell('수입', num(c.income), delta(c.income, hasPrev ? pc.income : 0)) +
        cell('지출', num(c.spend), delta(c.spend, hasPrev ? pc.spend : 0)) +
        cell('저축·투자', num(c.saving), c.income > 0 ? '저축률 ' + c.saveRate.toFixed(1) + '%' : '이번 달 수입을 넣어 주세요') +
        cell('남은 돈', num(c.left),
          c.carry > 0
            ? ((c.income > 0 ? '이월 포함 수입의 ' + pctText(c.left, c.income + c.carry) : '이월 ' + won(c.carry) + ' 포함'))
            : (c.income > 0 ? '수입의 ' + pctText(c.left, c.income) : '수입 − 지출 − 저축'),
          c.left < 0 ? 'neg' : '') +
      '</div>' +
      '<p class="note">남은 돈 = ' + (c.carry > 0 ? '수입 + 이월금' : '수입') + ' − (고정비 + 변동비 + 저축·투자)</p>' +
    '</div></section>';
  }

  function trendSection() {
    var rows = [];
    var any = false;
    for (var i = 3; i >= 0; i--) {
      var k = shiftMonth(ui.month, -i);
      var c = calc(state.months[k] || emptyMonth());
      if (c.income || c.spend || c.saving) any = true;
      rows.push({
        key: k, label: Number(k.split('-')[1]) + '월', cur: k === ui.month,
        income: c.income, fixed: c.fixed, variable: c.variable, saving: c.saving
      });
    }
    return '<section class="sec"><div class="sech"><div><h2>월별 수입·지출·저축</h2><p class="sub">최근 4개월 · 단위 만원</p></div></div>' +
      '<div class="card">' +
        legendHTML([
          { n: '수입', c: AXIS_COL.income },
          { n: '고정비', c: AXIS_COL.fixed },
          { n: '변동비', c: AXIS_COL.variable },
          { n: '저축·투자', c: AXIS_COL.saving }
        ]) +
        (any ? trendChartSVG(rows) : emptyBox('아직 비교할 달이 없어요', '이번 달 기록을 넣으면 다음 달부터 추이가 그려져요')) +
        (any ? '<p class="note">지출 막대는 <b>고정비(아래) + 변동비(위)</b>로 쌓여 있어요. 기록이 없는 달은 0으로 보입니다.</p>' : '') +
      '</div></section>';
  }

  function mixSection(c) {
    var total = c.fixed + c.variable + c.saving;
    var parts = [
      { n: '고정비', v: c.fixed, col: AXIS_COL.fixed },
      { n: '변동비', v: c.variable, col: AXIS_COL.variable },
      { n: '저축·투자', v: c.saving, col: AXIS_COL.saving }
    ];
    /* v1.1.6: 회수·매도가 많아 합계가 0 이하가 되면 구성 비율을 그리지 않는다. */
    if (!(total > 0)) {
      return '<section class="sec"><div class="sech"><div><h2>이번 달 지출 구성</h2><p class="sub">고정비 · 변동비 · 저축·투자</p></div></div>' +
        '<div class="card">' + emptyBox('아직 이번 달 기록이 없어요', '수입·고정비를 넣으면 구성이 보여요') + '</div></section>';
    }
    var bar = parts.filter(function (p) { return p.v > 0; }).map(function (p) {
      return '<i style="width:' + ratio(p.v, total).toFixed(2) + '%;background:' + p.col + '"></i>';
    }).join('');
    var rows = parts.map(function (p) {
      return shareRowHTML(p.n, p.v, Math.round(ratio(p.v, total)), p.col);
    }).join('');
    var extraPct = c.variable > 0 ? Math.round(ratio(c.livingExtra, c.variable)) : 0;
    return '<section class="sec"><div class="sech"><div><h2>이번 달 지출 구성</h2><p class="sub">고정비 · 변동비 · 저축·투자</p></div></div>' +
      '<div class="card">' +
        '<div class="bignum"><b>' + num(total) + '</b><span>원 · 수입의 ' + (c.income > 0 ? Math.round(ratio(total, c.income)) : 0) + '%</span></div>' +
        '<div class="stack">' + bar + '</div>' +
        '<div class="shares">' + rows + '</div>' +
        '<div class="subsplit">' +
          '<div class="ss-top"><span>변동비 중 <b>생활비 추가</b></span><span>' + won(c.livingExtra) + ' · ' + extraPct + '%</span></div>' +
          '<div class="bar"><i style="width:' + Math.max(c.livingExtra > 0 ? 2 : 0, ratio(c.livingExtra, c.variable)) + '%;background:' + AXIS_COL.variable + '"></i></div>' +
          '<p class="note">기본 생활비는 고정비에 들어 있어요. 여기 있는 금액만큼이 이번 달 넘긴 생활비입니다.</p>' +
        '</div>' +
      '</div></section>';
  }

  function analysisNetSection(net) {
    var kinds = {};
    state.net.assets.forEach(function (a) {
      var k = a.kind || 'etc';
      kinds[k] = (kinds[k] || 0) + (Number(a.amount) || 0);
    });
    var list = Object.keys(kinds).map(function (k) { return { k: k, v: kinds[k] }; })
      .sort(function (a, b) { return b.v - a.v; });
    var rows = list.map(function (g) {
      return shareRowHTML(catLabel('asset', g.k), g.v, net.assets > 0 ? Math.round(ratio(g.v, net.assets)) : 0, AXIS_COL.saving);
    }).join('');
    var inv = investTotals();
    /* v1.1.2: 투자금을 넣어 둔 투자 자산이 있으면 총 투자금 · 현재 평가액 · 수익률을 함께 보여 준다. */
    var invHTML = inv.count ? '<div class="subsplit">' +
        '<div class="ss-top"><span><b>투자 수익</b></span><span>투자 자산 ' + inv.count + '건</span></div>' +
        '<div class="nw invnw">' +
          '<div class="nwrow"><span>총 투자금</span><b>' + won(inv.principal) + '</b></div>' +
          '<div class="nwrow"><span>현재 평가액</span><b>' + won(inv.now) + '</b></div>' +
          '<div class="nwrow sum"><span>평가 손익</span><b class="' + inv.dir + '">' + signedMoney(inv.diff) + '<em>' + signedPct(inv.pct) + '</em></b></div>' +
        '</div>' +
      '</div>' : '';
    return '<section class="sec"><div class="sech"><div><h2>순자산 · 대출</h2><p class="sub">지금 있는 돈 기준</p></div></div>' +
      '<div class="card">' +
        '<div class="bignum"><b class="' + (net.net < 0 ? 'over' : '') + '">' + num(net.net) + '</b><span>원 순자산</span></div>' +
        '<div class="nw">' +
          '<div class="nwrow"><span>총 자산</span><b>' + won(net.assets) + '</b></div>' +
          '<div class="nwrow debt"><span>총 부채</span><b>−' + num(net.debts) + '원</b></div>' +
          '<div class="nwrow"><span>월 상환 합계</span><b>' + won(net.monthly) + '</b></div>' +
        '</div>' +
        invHTML +
        (rows ? '<div class="subsplit"><div class="ss-top"><span><b>자산 구성</b></span><span>' + state.net.assets.length + '건</span></div><div class="shares">' + rows + '</div></div>' : '') +
      '</div></section>';
  }

  function viewAnalysis() {
    var m = state.months[ui.month];
    var c = calc(m);
    var net = netTotals();
    return summaryCardHTML(c) +
      trendSection() +
      mixSection(c) +
      analysisNetSection(net) +
      '<section class="sec">' +
        '<div class="sech"><div><h2>대출</h2><p class="sub">잔액 ' + won(net.debts) + ' · 월 ' + won(net.monthly) + '</p></div>' +
          '<button class="link" data-act="tab" data-tab="assets">관리</button></div>' +
        '<div class="card">' + (state.net.debts.length ? state.net.debts.map(debtRow).join('') : emptyBox('등록된 대출이 없어요', '변동·자산 탭에서 대출을 추가해 보세요')) + '</div>' +
      '</section>';
  }

  var VIEWS = { home: viewHome, income: viewIncomeFixed, assets: viewAssets, analysis: viewAnalysis };

  /* ── 렌더 ─────────────────────────────────────────────────────────────── */
  function renderHeader() {
    var p = ui.month.split('-');
    var cur = ui.month === todayKey();
    el.hdr.innerHTML =
      '<div class="hdr-top">' +
        '<img class="mark" src="./assets/budget-mark.png?v=8" alt="SSpay" width="32" height="32" decoding="async">' +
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
      { k: 'assets', l: '변동·자산', i: ICON.bag },
      { k: 'analysis', l: '분석', i: ICON.chart }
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
    var fn = VIEWS[ui.tab] || VIEWS.home;
    view.innerHTML = fn();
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
    authBusy = false;
  }
  function sheetHead(title, sub) {
    return '<div class="grab"></div><div class="sheet-hd"><div><h3 id="sheetTitle">' + esc(title) + '</h3>' +
      (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div>' +
      '<button class="x" data-act="close" aria-label="닫기">' + ICON.close + '</button></div>';
  }

  /* ── 입력 필드 ────────────────────────────────────────────────────────── */
  function fieldHTML(f, value) {
    var hint = f.hint ? '<p class="hint">' + esc(f.hint) + '</p>' : '';
    if (f.t === 'pick') {
      return '<div class="field"><label>' + esc(f.l) + '</label><div class="chips">' +
        f.opts.map(function (o) {
          return '<button type="button" class="chip' + (o.v === value ? ' on' : '') + '" data-act="pick" data-key="' + f.k + '" data-val="' + esc(o.v) + '">' + esc(o.l) + '</button>';
        }).join('') + '</div>' + hint + '</div>';
    }
    if (f.t === 'money') {
      return '<div class="field"><label>' + esc(f.l) + '</label>' +
        '<input class="inp money" data-k="' + f.k + '" data-money="1" inputmode="numeric" autocomplete="off" placeholder="0" value="' + (value ? num(value) : '') + '">' + hint + '</div>';
    }
    if (f.t === 'area') {
      return '<div class="field"><label>' + esc(f.l) + '</label>' +
        '<textarea class="inp" data-k="' + f.k + '" rows="2" maxlength="80" placeholder="' + esc(f.ph || '') + '">' + esc(value || '') + '</textarea></div>';
    }
    return '<div class="field"><label>' + esc(f.l) + '</label>' +
      '<input class="inp" data-k="' + f.k + '" inputmode="' + (f.numeric ? 'decimal' : 'text') + '"' +
      (f.max ? ' maxlength="' + f.max + '"' : '') + ' autocomplete="off" placeholder="' + esc(f.ph || '') + '" value="' + esc(value || '') + '"></div>';
  }

  var ITEM_CONF = {
    income: {
      title: '수입 추가', editTitle: '수입 수정', sub: '이번 달 들어온 돈', list: 'incomes', local: true,
      defaults: function () { return { name: '', amount: 0, owner: 'me', kind: 'salary', memo: '' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 성원 월급' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'memo', l: '세부 내역 (선택)', t: 'text', ph: '예: 25일 입금 · 플랩풋볼', max: 40 },
        { k: 'owner', l: '대상', t: 'pick', opts: OWNER_OPTS },
        { k: 'kind', l: '종류', t: 'pick', opts: optsOf('income') }
      ],
      needName: true, needAmount: 'amount'
    },
    fixed: {
      title: '고정비 추가', editTitle: '고정비 수정', sub: '매달 나가는 돈', list: 'fixed', local: true,
      defaults: function () { return { name: '', amount: 0, cat: 'housing', owner: 'joint', memo: '' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 월세' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'memo', l: '세부 내역 (선택)', t: 'text', ph: '예: 우리은행 계좌로 자동이체', max: 40 },
        { k: 'cat', l: '분류', t: 'pick', opts: optsOf('fixed') },
        { k: 'owner', l: '담당', t: 'pick', opts: OWNER_OPTS }
      ],
      needName: true, needAmount: 'amount'
    },
    variable: {
      title: '변동비 추가', editTitle: '변동비 수정', sub: '생활비를 넘긴 만큼 · 비정기 지출', list: 'variable', local: true,
      defaults: function () { return { name: '', amount: 0, cat: 'living', memo: '' }; },
      fields: [
        { k: 'name', l: '내용', t: 'text', ph: '예: 외식·배달' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'memo', l: '세부 내역 (선택)', t: 'text', ph: '예: 카드 결제 · 이마트', max: 40 },
        { k: 'cat', l: '분류', t: 'pick', opts: optsOf('variable') }
      ],
      needName: true, needAmount: 'amount'
    },
    saving: {
      title: '저축·투자 추가', editTitle: '저축·투자 수정', sub: '모으는 돈', list: 'savings', local: true,
      defaults: function () { return { name: '', amount: 0, kind: 'save', owner: 'joint', memo: '', targetAssetId: '', flow: 'deposit' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 적금' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'flow', l: '구분', t: 'pick', opts: [{ v: 'deposit', l: '입금·매수' }, { v: 'withdraw', l: '회수·매도' }],
          hint: '회수·매도는 결혼통장으로 들어오고 연결한 자산에서는 빠져나가요' },
        { k: 'memo', l: '세부 내역 (선택)', t: 'text', ph: '예: 우리은행 적금 · 매달 5일', max: 40 },
        { k: 'kind', l: '종류', t: 'pick', opts: optsOf('saving') },
        { k: 'owner', l: '대상', t: 'pick', opts: OWNER_OPTS },
        { k: 'targetAssetId', l: '연결할 자산 (선택)', t: 'pick', opts: [],
          hint: '연결하면 이 금액만큼 자산 잔액도 함께 바뀌어요' }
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
      defaults: function () { return { name: '', amount: 0, principal: 0, kind: 'deposit' }; },
      fields: [
        { k: 'name', l: '이름', t: 'text', ph: '예: 주식 · ETF' },
        { k: 'amount', l: '금액', t: 'money' },
        { k: 'kind', l: '분류', t: 'pick', opts: optsOf('asset') }
      ],
      needName: true, needAmount: 'amount'
    }
  };

  /* v1.1.2: 분류가 '투자'이면 금액 칸은 '현재 금액'이 되고 '투자금 (선택)' 칸이 함께 나온다. */
  var ASSET_PRINCIPAL_FIELD = {
    k: 'principal', l: '투자금 (선택)', t: 'money',
    hint: '넣은 원금을 적어 두면 지금 금액과 비교해 수익률을 계산해요'
  };
  /* v1.1.5: 주 계좌 지정 — 이 자산을 급여·지출에 연동할지 고른다. */
  var ASSET_MAIN_FIELD = {
    k: 'isMain', l: '주 계좌 (수입·지출 자동 연동)', t: 'pick',
    opts: [{ v: 'on', l: '주 계좌로 사용' }, { v: '', l: '연동 안 함' }],
    hint: '주 계좌로 두면 급여·부수입은 +, 고정비·변동비·저축·투자는 − 로 잔액이 함께 움직여요'
  };
  /* '연결할 자산' 칩: 연결 안 함 + 지금 등록된 자산 */
  function assetLinkOpts() {
    var opts = [{ v: '', l: '연결 안 함' }];
    arr(state.net.assets).forEach(function (a) {
      opts.push({ v: a.id, l: a.name || '이름 없음' });
    });
    return opts;
  }
  /* v1.1.6: 고정비·변동비 시트의 `연결할 대출 (선택)` · `반영 방식` */
  function debtLinkField() {
    return { k: 'targetDebtId', l: '연결할 대출 (선택)', t: 'pick', opts: debtLinkOpts(),
      hint: '연결하면 이 금액만큼 대출 잔액이 함께 바뀌어요(일반 이자는 기록만)' };
  }
  function debtEffectField() {
    return { k: 'debtEffect', l: '반영 방식', t: 'pick',
      opts: [{ v: 'principal', l: DEBT_EFFECT.principal.l },
             { v: 'interest_add', l: DEBT_EFFECT.interest_add.l },
             { v: 'interest_only', l: DEBT_EFFECT.interest_only.l }] };
  }
  function fieldsOf(kind, values) {
    var conf = ITEM_CONF[kind];
    if (kind === 'saving') {
      return conf.fields.map(function (f) {
        return f.k === 'targetAssetId' ? Object.assign({}, f, { opts: assetLinkOpts() }) : f;
      });
    }
    if (kind === 'fixed' || kind === 'variable') {
      var base = conf.fields.slice();
      base.push(debtLinkField());
      if (values && values.targetDebtId) base.push(debtEffectField());
      return base;
    }
    if (kind !== 'asset') return conf.fields.slice();
    var invest = (values && values.kind) === 'invest';
    var out = [];
    conf.fields.forEach(function (f) {
      if (f.k === 'amount') {
        out.push(Object.assign({}, f, { l: invest ? '현재 금액' : '금액' }));
        if (invest) out.push(ASSET_PRINCIPAL_FIELD);
        return;
      }
      out.push(f);
    });
    out.push(ASSET_MAIN_FIELD);
    return out;
  }

  function storeFor(conf) { return conf.local ? state.months[ui.month] : state.net; }

  /* ── v1.1.6: 자산·대출 시트 하단 내역 ─────────────────────────────────── */
  function monthShort(key) {
    var p = String(key || '').split('-');
    return Number(p[1]) + '월';
  }
  /* 이 자산에 연결된 저축·투자, 또는 이 대출에 연결된 고정비·변동비를 모든 달에서 모은다.
     v1.1.11: 주 계좌(state.net.mainAssetId)를 열면 그 잔액을 실제로 움직인 내역을 모두 모은다 —
     수입은 +(입금), 고정비·변동비는 −(출금), 저축·투자는 입금·매수 −/회수·매도 +.
     이월금(kind 'carry')은 이미 통장에 있던 돈이라 잔액을 움직이지 않으므로 뺀다(itemAssetDelta와 같은 규칙). */
  function linkedRows(kind, id) {
    var out = [];
    if (!id) return out;
    var main = kind === 'asset' && isMainAsset(id);
    Object.keys(state.months || {}).forEach(function (ym) {
      var m = state.months[ym] || {};
      if (kind === 'asset' && main) {
        arr(m.incomes).forEach(function (x) {
          var amt = Number(x.amount) || 0;
          if (x.kind === 'carry' || !amt) return;
          out.push({ ym: ym, item: x, ord: 0, label: '수입',
                     sub: '입금 · ' + catLabel('income', x.kind), dir: 'up' });
        });
        /* 생활비(living)는 normalize에서 고정비로 합쳐지지만, 옛 기록도 빠지지 않게 함께 훑는다. */
        [['fixed', '고정비'], ['living', '생활비'], ['variable', '변동비']].forEach(function (pair) {
          arr(m[pair[0]]).forEach(function (x) {
            var amt = Number(x.amount) || 0;
            if (!amt) return;
            out.push({ ym: ym, item: x, ord: 1, label: pair[1],
                       sub: '출금 · ' + catLabel(pair[0], x.cat), dir: 'down' });
          });
        });
        arr(m.savings).forEach(function (x) {
          var amt = Number(x.amount) || 0;
          /* 대상 자산이 주 계좌 자신이면 들어오고 나가는 돈이 서로 상쇄돼 잔액이 그대로다 — 넣지 않는다. */
          if (!amt || String(x.targetAssetId || '') === id) return;
          var withdraw = x.flow === 'withdraw';
          out.push({ ym: ym, item: x, ord: 2, label: '저축·투자',
                     sub: (withdraw ? '회수·매도' : '입금·매수') + ' · ' + catLabel('saving', x.kind),
                     dir: withdraw ? 'up' : 'down' });
        });
        return;
      }
      if (kind === 'asset') {
        arr(m.savings).forEach(function (x) {
          if (String(x.targetAssetId || '') !== id) return;
          var withdraw = x.flow === 'withdraw';
          out.push({ ym: ym, item: x, label: '저축·투자',
                     sub: (withdraw ? '회수·매도' : '입금·매수') + ' · ' + catLabel('saving', x.kind),
                     dir: withdraw ? 'down' : 'up' });
        });
      } else {
        [['fixed', '고정비'], ['variable', '변동비']].forEach(function (pair) {
          arr(m[pair[0]]).forEach(function (x) {
            if (String(x.targetDebtId || '') !== id) return;
            var dir = x.debtEffect === 'principal' ? 'down' : (x.debtEffect === 'interest_add' ? 'up' : 'flat');
            out.push({ ym: ym, item: x, label: pair[1], sub: debtEffectLabel(x.debtEffect), dir: dir });
          });
        });
      }
    });
    /* 최신 월 우선, 같은 달에서는 수입 → 지출 → 저축 차례, 그 안에서 최근에 넣은 것부터. */
    out.sort(function (a, b) {
      if (a.ym !== b.ym) return a.ym < b.ym ? 1 : -1;
      var ao = a.ord == null ? 0 : a.ord, bo = b.ord == null ? 0 : b.ord;
      if (ao !== bo) return ao - bo;
      return (Number(b.item.createdAt) || 0) - (Number(a.item.createdAt) || 0);
    });
    return out;
  }
  function linkedSectionHTML(kind, id) {
    var rows = linkedRows(kind, id);
    var main = kind === 'asset' && isMainAsset(id);
    var body = rows.length
      ? rows.map(function (r, i) {
        var amt = Number(r.item.amount) || 0;
        var val = r.dir === 'down' ? '−' + num(amt) + '원' : (r.dir === 'up' ? '+' + num(amt) + '원' : num(amt) + '원');
        var note = r.dir === 'flat' ? '잔액 유지' : ('잔액 ' + (r.dir === 'down' ? '−' : '+'));
        return '<div class="histrow" data-hist="linked" data-i="' + i + '">' +
          '<div class="hl"><b>' + monthShort(r.ym) + ' · ' + esc(r.item.name || '이름 없음') + '</b>' +
            '<span class="hs">' + esc(r.label + ' · ' + r.sub) + '</span></div>' +
          '<div class="hr ' + r.dir + '"><b>' + val + '</b><span class="hs">' + note + '</span></div>' +
        '</div>';
      }).join('')
      : '<p class="histempty">' + esc(kind !== 'asset'
        ? '이 대출에 연결한 고정비·변동비 내역이 아직 없어요'
        : (main ? '주 계좌 잔액을 움직인 수입·지출 내역이 아직 없어요'
                : '이 자산에 연결한 저축·투자 내역이 아직 없어요')) + '</p>';
    return '<div class="histsec" data-hist="linked-sec"><div class="histhd"><b>연결된 월별 내역</b><span>' +
      (main ? '주 계좌 · ' : '') + rows.length + '건</span></div>' + body + '</div>';
  }
  function historySectionHTML(kind, item) {
    var list = (item && Array.isArray(item.history)) ? item.history.slice() : [];
    list.sort(function (a, b) { return a.ym < b.ym ? -1 : (a.ym > b.ym ? 1 : 0); });
    var body;
    if (!list.length) {
      body = '<p class="histempty">금액을 고치면 그 달의 기록이 여기에 쌓여요</p>';
    } else {
      var html = [];
      for (var i = list.length - 1; i >= 0; i--) {
        var e = list[i];
        var prev = i > 0 ? list[i - 1] : null;
        var cur = kind === 'asset' ? (Number(e.amount) || 0) : (Number(e.balance) || 0);
        var old = prev ? (kind === 'asset' ? (Number(prev.amount) || 0) : (Number(prev.balance) || 0)) : null;
        var diff = old == null ? null : cur - old;
        var sub = [];
        if (kind === 'asset' && Number(e.principal) > 0 && Number(e.amount) > 0) {
          sub.push('투자금 ' + num(e.principal) + '원');
          sub.push('수익률 ' + signedPct(investStat({ principal: e.principal, amount: e.amount }).pct));
        }
        if (!sub.length) sub.push(kind === 'asset' ? '평가 금액' : '남은 잔액');
        html.push('<div class="histrow" data-hist="month" data-ym="' + esc(e.ym) + '">' +
          '<div class="hl"><b>' + monthLabel(e.ym) + (e.ym === ui.month ? '<em class="nowchip">이번 달</em>' : '') + '</b>' +
            '<span class="hs">' + esc(sub.join(' · ')) + '</span></div>' +
          '<div class="hr"><b>' + won(cur) + '</b>' +
            '<span class="hs ' + (diff == null ? '' : (diff > 0 ? 'up' : (diff < 0 ? 'down' : ''))) + '">' +
              (diff == null ? '첫 기록' : '이전 대비 ' + signedMoney(diff)) + '</span></div>' +
        '</div>');
      }
      body = html.join('');
    }
    return '<div class="histsec" data-hist="hist-sec"><div class="histhd"><b>월별 변동 히스토리</b><span>' + list.length + '개월</span></div>' + body + '</div>';
  }

  /* ── v1.1.8: 한 대출(마이너스 통장) 안의 사용처 · 날짜순 상환/사용 내역 ────────
     ledger가 있으면 `시작 잔액 + Σ(상환 −, 사용 +)`가 그 대출의 현재 잔액이 된다.
     (v1.1.10: 화면 표기만 상환 +, 사용 − 로 맞바꿔 보여 준다. 잔액 계산은 위 규칙 그대로다.)
     고정비·변동비를 대출에 연결해 잔액이 움직인 경우처럼 ledger로 설명되지 않는 차이는
     `그 밖의 반영`으로 따로 보여 주고, 내역을 고치면 그 차이는 그대로 둔 채 다시 계산한다. */
  function isoDay(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayDots(v) {
    var p = String(v || '').split('-');
    if (p.length !== 3) return '날짜 없음';
    return p[0] + '.' + p[1] + '.' + p[2];
  }
  function debtCur() {
    if (!ui.form || ui.form.kind !== 'debt' || !ui.form.id) return null;
    return arr(state.net.debts).filter(function (d) { return d.id === ui.form.id; })[0] || null;
  }
  function useAmount(d) { return arr(d && d.uses).reduce(function (s, u) { return s + (Number(u.amount) || 0); }, 0); }
  function ledgerSigned(e) { return (e.type === 'repay' ? -1 : 1) * (Number(e.amount) || 0); }
  function debtLedgerSum(d) { return arr(d && d.ledger).reduce(function (s, e) { return s + ledgerSigned(e); }, 0); }
  function debtBaseOf(d) {
    if (d && d.baseBalance != null && d.baseBalance !== '' && isFinite(Number(d.baseBalance))) return Number(d.baseBalance);
    /* 시작 잔액을 적지 않았으면 지금 잔액에서 내역 합계를 뺀 값으로 본다. */
    return Math.max(0, (Number(d && d.balance) || 0) - debtLedgerSum(d));
  }
  function debtLedgerTotal(d) { return debtBaseOf(d) + debtLedgerSum(d); }
  function debtLedgerAdjust(d) { return (Number(d && d.balance) || 0) - debtLedgerTotal(d); }
  function debtLedgerRows(d) {
    var run = debtBaseOf(d);
    return arr(d && d.ledger).slice().sort(ledgerCompare).map(function (e) {
      var s = ledgerSigned(e);
      run += s;
      return { e: e, signed: s, run: run };
    });
  }

  function dfield(label, inner) {
    return '<div class="df"><label>' + esc(label) + '</label>' + inner + '</div>';
  }
  /* v1.1.9: 사용처는 `내용 · 금액 · 비고` 세 칸만 받는다(금리·월 이자·상환일은 화면에서 뺐다). */
  function useEditorHTML() {
    var ed = ui.form.edit, v = ed.v;
    return '<div class="dedit" data-editor="use">' +
      dfield('내용', '<input class="inp sm" data-uk="name" autocomplete="off" placeholder="예: 주식 투자금1" value="' + esc(v.name || '') + '">') +
      dfield('금액', '<input class="inp sm money" data-money="1" inputmode="numeric" data-uk="amount" placeholder="0" value="' + (v.amount ? num(v.amount) : '') + '">') +
      dfield('비고 (선택)', '<input class="inp sm" data-uk="memo" autocomplete="off" placeholder="예: 즉시 상환 가능" value="' + esc(v.memo || '') + '">') +
      '<div class="dbtns"><button class="btn ghost sm" data-act="debtEditCancel">취소</button>' +
        '<button class="btn primary sm" data-act="useSave">' + (ed.id ? '저장' : '추가') + '</button></div>' +
      (ed.id ? '<button class="delbtn" data-act="useDel">사용처 삭제</button>' : '') +
    '</div>';
  }
  function ledEditorHTML() {
    var ed = ui.form.edit, v = ed.v;
    return '<div class="dedit" data-editor="ledger">' +
      '<div class="dgrid two">' +
        dfield('날짜', '<input class="inp sm" type="date" data-lk="date" value="' + esc(v.date || '') + '">') +
        dfield('구분', '<div class="chips">' +
          '<button type="button" class="chip' + (v.type === 'use' ? '' : ' on') + '" data-act="ledType" data-val="repay">상환 +</button>' +
          '<button type="button" class="chip' + (v.type === 'use' ? ' on' : '') + '" data-act="ledType" data-val="use">사용 −</button></div>') +
      '</div>' +
      dfield('금액', '<input class="inp sm money" data-money="1" inputmode="numeric" data-lk="amount" placeholder="0" value="' + (v.amount ? num(v.amount) : '') + '">') +
      dfield('비고 (선택)', '<input class="inp sm" data-lk="memo" autocomplete="off" placeholder="예: 결혼 통장 상환" value="' + esc(v.memo || '') + '">') +
      '<div class="dbtns"><button class="btn ghost sm" data-act="debtEditCancel">취소</button>' +
        '<button class="btn primary sm" data-act="ledSave">' + (ed.id ? '저장' : '추가') + '</button></div>' +
      (ed.id ? '<button class="delbtn" data-act="ledDel">내역 삭제</button>' : '') +
    '</div>';
  }
  function baseEditorHTML() {
    var v = ui.form.edit.v;
    return '<div class="dedit" data-editor="base">' +
      dfield('상환 전 시작 잔액', '<input class="inp sm money" data-money="1" inputmode="numeric" data-bk="base" placeholder="0" value="' + (v.base ? num(v.base) : '') + '">') +
      '<p class="hint">이 금액에 상환·사용을 날짜 순서로 반영해 지금 잔액을 다시 계산해요</p>' +
      '<div class="dbtns"><button class="btn ghost sm" data-act="debtEditCancel">취소</button>' +
        '<button class="btn primary sm" data-act="ledBaseSave">저장</button></div>' +
    '</div>';
  }
  /* v1.1.9: 목록·합계에서 금리·월 이자·상환일 표시를 모두 뺐다(내용·금액·비고만). */
  function usesSectionHTML(d) {
    var uses = arr(d && d.uses);
    var body = uses.length ? uses.map(function (u) {
      return '<button class="drow" data-act="useEdit" data-id="' + esc(u.id) + '">' +
        '<span class="dtop"><b>' + esc(u.name || '내용 없음') + '</b><span class="damt">' + num(u.amount) + '</span></span>' +
        (u.memo ? '<span class="dnote">' + esc(u.memo) + '</span>' : '') +
      '</button>';
    }).join('') : '<p class="histempty">내용과 금액을 넣으면 대출이 어디에 쓰였는지 남아요</p>';
    return '<div class="dsec" data-sec="uses">' +
      '<div class="dsech"><div><b>사용처 내역</b><span class="dn">' + uses.length + '건</span></div>' +
        '<button class="dadd" data-act="useAdd" aria-label="사용처 추가">' + ICON.plus + '</button></div>' +
      (uses.length ? '<p class="dsum"><span>사용처 합계</span><b>' + won(useAmount(d)) + '</b></p>' : '') +
      body +
      (ui.form.edit && ui.form.edit.sec === 'use' ? useEditorHTML() : '') +
    '</div>';
  }
  function ledgerSectionHTML(d) {
    var rows = debtLedgerRows(d);
    var adj = debtLedgerAdjust(d);
    var body = rows.length ? rows.map(function (r) {
      var e = r.e, repay = e.type === 'repay';
      /* v1.1.10: 표기만 맞바꾼다 — 상환은 `+`(주황), 사용은 `−`(파랑). 잔액은 ledgerSigned(상환 −, 사용 +) 그대로. */
      return '<button class="drow" data-act="ledEdit" data-id="' + esc(e.id) + '">' +
        '<span class="dtop"><b>' + esc(dayDots(e.date)) + '<em class="dtype ' + (repay ? 'repay' : 'use') + '">' + (repay ? '상환' : '사용') + '</em></b>' +
          '<span class="damt ' + (repay ? 'pos' : 'neg') + '">' + (repay ? '+' : '−') + num(e.amount) + '</span></span>' +
        (e.memo ? '<span class="dnote">' + esc(e.memo) + '</span>' : '') +
        '<span class="dmeta">남은 잔액 ' + won(r.run) + '</span>' +
      '</button>';
    }).join('') : '<p class="histempty">상환·사용을 넣으면 날짜 순서로 잔액이 다시 계산돼요</p>';
    return '<div class="dsec" data-sec="ledger">' +
      '<div class="dsech"><div><b>상환 · 사용 내역</b><span class="dn">' + rows.length + '건</span></div>' +
        '<button class="dadd" data-act="ledAdd" aria-label="상환·사용 내역 추가">' + ICON.plus + '</button></div>' +
      '<button class="dsum tap" data-act="ledBase"><span>상환 전 시작 잔액</span><b>' + won(debtBaseOf(d)) + '</b></button>' +
      body +
      (adj ? '<p class="dsum"><span>그 밖의 반영(연결 항목)</span><b>' + signedMoney(adj) + '</b></p>' : '') +
      '<p class="dsum now"><span>현재 잔액</span><b>' + won(d.balance) + '</b></p>' +
      (ui.form.edit && ui.form.edit.sec === 'ledger' ? ledEditorHTML() : '') +
      (ui.form.edit && ui.form.edit.sec === 'base' ? baseEditorHTML() : '') +
    '</div>';
  }
  function itemExtraHTML(kind, item) {
    if (!item) return '';
    return (kind === 'debt' ? usesSectionHTML(item) + ledgerSectionHTML(item) : '') +
      linkedSectionHTML(kind, item.id) + historySectionHTML(kind, item);
  }
  /* 사용처·내역을 고쳤을 때 시트 전체를 닫지 않고 아래 영역만 다시 그린다. */
  function rerenderExtra() {
    var d = debtCur();
    var box = $('#itemExtra', el.sheet);
    if (!d || !box || !ui.form) return;
    var body = $('.sheet-body', el.sheet);
    var top = body ? body.scrollTop : 0;
    box.innerHTML = itemExtraHTML('debt', d);
    if (ui.form.values) {
      ui.form.values.balance = d.balance;
      ui.form.values.uses = d.uses;
      ui.form.values.ledger = d.ledger;
      ui.form.values.baseBalance = d.baseBalance;
    }
    var bal = $('[data-k="balance"]', el.sheet);
    if (bal) bal.value = d.balance ? num(d.balance) : '';
    if (body) body.scrollTop = top;
    var ed = $('.dedit', el.sheet);
    if (ed) ed.scrollIntoView({ block: 'nearest' });
  }

  var debtDelArmed = '';
  function openDebtEdit(sec, id) {
    var d = debtCur();
    if (!d || !ui.form) return;
    var v, hit = null;
    if (sec === 'use') {
      hit = id ? arr(d.uses).filter(function (u) { return u.id === id; })[0] : null;
      v = hit ? { name: hit.name, amount: hit.amount, memo: hit.memo }
              : { name: '', amount: 0, memo: '' };
    } else if (sec === 'ledger') {
      hit = id ? arr(d.ledger).filter(function (e) { return e.id === id; })[0] : null;
      v = hit ? { date: hit.date, type: hit.type, amount: hit.amount, memo: hit.memo }
              : { date: isoDay(new Date()), type: 'repay', amount: 0, memo: '' };
    } else {
      v = { base: debtBaseOf(d) };
    }
    ui.form.edit = { sec: sec, id: hit ? hit.id : '', v: v };
    debtDelArmed = '';
    rerenderExtra();
  }
  function closeDebtEdit() {
    if (ui.form) ui.form.edit = null;
    debtDelArmed = '';
    rerenderExtra();
  }
  /* 편집 중인 입력값을 잃지 않게 모은다(메인 폼의 data-k와 섞이지 않도록 data-uk·data-lk·data-bk만) */
  function readDebtEdit() {
    var ed = ui.form && ui.form.edit;
    if (!ed) return {};
    var v = ed.v;
    $$('[data-uk]', el.sheet).forEach(function (inp) {
      v[inp.getAttribute('data-uk')] = inp.getAttribute('data-money') === '1' ? parseMoney(inp.value) : String(inp.value || '').trim();
    });
    $$('[data-lk]', el.sheet).forEach(function (inp) {
      v[inp.getAttribute('data-lk')] = inp.getAttribute('data-money') === '1' ? parseMoney(inp.value) : String(inp.value || '').trim();
    });
    $$('[data-bk]', el.sheet).forEach(function (inp) { v.base = parseMoney(inp.value); });
    return v;
  }
  function afterDebtChange(d) {
    recordSnapshot('debt', d);
    ui.form.edit = null;
    touch(); save(); paint(); rerenderExtra();
  }
  function saveUse() {
    var d = debtCur(), ed = ui.form && ui.form.edit;
    if (!d || !ed || ed.sec !== 'use') return;
    var v = readDebtEdit();
    if (!v.name) { toast('용도를 입력해 주세요'); return; }
    if (!(Number(v.amount) > 0)) { toast('금액을 입력해 주세요'); return; }
    var row = {
      id: ed.id || uid(), name: v.name,
      amount: Math.max(0, Math.round(Number(v.amount) || 0)),
      memo: v.memo || ''
    };
    /* v1.1.9: 예전에 저장한 금리·월 이자·상환일은 화면에서 뺐을 뿐 지우지 않는다. */
    var prev = ed.id ? arr(d.uses).filter(function (u) { return u.id === ed.id; })[0] : null;
    if (prev) { row.rate = prev.rate || ''; row.monthly = prev.monthly || 0; row.dueDate = prev.dueDate || ''; }
    var list = arr(d.uses).slice(), hit = -1;
    list.forEach(function (u, i) { if (u.id === row.id) hit = i; });
    if (hit >= 0) list[hit] = row; else list.push(row);
    d.uses = normUses(list);
    afterDebtChange(d);
    toast(ed.id ? '사용처를 고쳤어요' : '사용처를 추가했어요');
  }
  function deleteUse(btn) {
    var d = debtCur(), ed = ui.form && ui.form.edit;
    if (!d || !ed || ed.sec !== 'use' || !ed.id) return;
    if (debtDelArmed !== ed.id) {
      debtDelArmed = ed.id;
      btn.textContent = '한 번 더 누르면 삭제돼요';
      btn.style.background = 'var(--fail-soft)';
      return;
    }
    d.uses = normUses(arr(d.uses).filter(function (u) { return u.id !== ed.id; }));
    afterDebtChange(d);
    toast('사용처를 지웠어요');
  }
  function saveLed() {
    var d = debtCur(), ed = ui.form && ui.form.edit;
    if (!d || !ed || ed.sec !== 'ledger') return;
    var v = readDebtEdit();
    var amt = Math.max(0, Math.round(Number(v.amount) || 0));
    if (!amt) { toast('금액을 입력해 주세요'); return; }
    var base = debtBaseOf(d), adj = debtLedgerAdjust(d);
    if (d.baseBalance == null) d.baseBalance = base;
    var row = {
      id: ed.id || uid(), date: String(v.date || ''), type: v.type === 'use' ? 'use' : 'repay',
      amount: amt, memo: v.memo || '', at: Date.now()
    };
    var list = arr(d.ledger).slice(), hit = -1;
    list.forEach(function (e, i) { if (e.id === row.id) hit = i; });
    if (hit >= 0) list[hit] = Object.assign({}, list[hit], row, { at: Number(list[hit].at) || Date.now() });
    else list.push(row);
    d.ledger = normLedger(list);
    d.balance = Math.max(0, base + debtLedgerSum(d) + adj);
    afterDebtChange(d);
    toast((ed.id ? '내역을 고쳤어요' : '내역을 추가했어요') + ' · 현재 잔액 ' + won(d.balance));
  }
  function deleteLed(btn) {
    var d = debtCur(), ed = ui.form && ui.form.edit;
    if (!d || !ed || ed.sec !== 'ledger' || !ed.id) return;
    if (debtDelArmed !== ed.id) {
      debtDelArmed = ed.id;
      btn.textContent = '한 번 더 누르면 삭제돼요';
      btn.style.background = 'var(--fail-soft)';
      return;
    }
    var base = debtBaseOf(d), adj = debtLedgerAdjust(d);
    if (d.baseBalance == null) d.baseBalance = base;
    d.ledger = normLedger(arr(d.ledger).filter(function (e) { return e.id !== ed.id; }));
    d.balance = Math.max(0, base + debtLedgerSum(d) + adj);
    afterDebtChange(d);
    toast('내역을 지웠어요 · 현재 잔액 ' + won(d.balance));
  }
  function saveBase() {
    var d = debtCur(), ed = ui.form && ui.form.edit;
    if (!d || !ed || ed.sec !== 'base') return;
    var v = readDebtEdit();
    var base = Math.max(0, Math.round(Number(v.base) || 0));
    var adj = debtLedgerAdjust(d);
    d.baseBalance = base;
    d.balance = Math.max(0, base + debtLedgerSum(d) + adj);
    afterDebtChange(d);
    toast('시작 잔액을 ' + won(base) + '로 맞췄어요');
  }

  function openItem(kind, id) {
    var conf = ITEM_CONF[kind];
    if (!conf) return;
    ensureMonth(ui.month);
    var list = storeFor(conf)[conf.list];
    var cur = id ? list.filter(function (x) { return x.id === id; })[0] : null;
    var v = cur ? Object.assign({}, cur) : conf.defaults();
    /* v1.1.5: 자산 시트에서 주 계좌 여부를 바로 보여 준다(결혼통장은 자동 연결됨으로 표시). */
    if (kind === 'asset') v.isMain = isMainAsset(cur ? cur.id : null) ? 'on' : '';
    ui.form = { kind: kind, id: id || null, values: v };
    delArmed = false;

    var body = fieldsOf(kind, v).map(function (f) { return fieldHTML(f, v[f.k]); }).join('');
    var main = (kind === 'income' || kind === 'fixed' || kind === 'variable' || kind === 'saving') ? mainAsset() : null;
    /* v1.1.6: 자산·대출을 수정할 때는 연결된 월별 내역과 월별 변동 히스토리를 함께 보여 준다.
       v1.1.8: 대출은 그 위에 사용처 내역·날짜순 상환/사용 내역을 더 보여 준다. */
    var extra = (cur && (kind === 'asset' || kind === 'debt'))
      ? '<div id="itemExtra">' + itemExtraHTML(kind, cur) + '</div>'
      : '';
    openSheet(
      sheetHead(cur ? conf.editTitle : conf.title, cur ? '내용을 고쳐 저장하세요' : conf.sub) +
      '<div class="sheet-body"><div id="formFields">' + body + '</div>' +
        (main ? '<p class="hint">' + esc('저장하면 ' + (main.name || '주 계좌') + ' 잔액도 함께 바뀌어요') + '</p>' : '') +
        extra +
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

  /* 입력 중인 값을 ui.form.values로 모은다 (분류를 바꿔 칸이 다시 그려질 때 값이 날아가지 않게) */
  function syncFormInputs() {
    if (!ui.form) return;
    $$('[data-k]', el.sheet).forEach(function (inp) {
      ui.form.values[inp.dataset.k] = inp.dataset.money === '1' ? parseMoney(inp.value) : String(inp.value).trim();
    });
  }

  /* 분류 선택에 따라 금액 라벨·투자금 칸을 다시 그린다 */
  function renderFormFields() {
    var box = $('#formFields', el.sheet);
    if (!box || !ui.form) return;
    var v = ui.form.values;
    box.innerHTML = fieldsOf(ui.form.kind, v).map(function (f) { return fieldHTML(f, v[f.k]); }).join('');
  }

  function saveItem() {
    var f = ui.form;
    if (!f || !f.kind) return;
    var conf = ITEM_CONF[f.kind];
    syncFormInputs();
    var vals = Object.assign({}, f.values);
    if (conf.needName && !vals.name) { formError('이름을 입력해 주세요.'); return; }
    if (conf.needAmount && !(Number(vals[conf.needAmount]) > 0)) { formError('금액을 입력해 주세요.'); return; }
    if (f.kind === 'debt') {
      vals.balance = Number(vals.balance) || 0;
      vals.monthly = Number(vals.monthly) || 0;
      vals.rate = String(vals.rate || '').trim();
      /* v1.1.8: 사용처·시작 잔액·날짜순 내역은 대출을 저장할 때도 형태를 지켜 남긴다. */
      vals.uses = normUses(vals.uses);
      vals.ledger = normLedger(vals.ledger);
      if (vals.baseBalance == null || vals.baseBalance === '' || !isFinite(Number(vals.baseBalance))) delete vals.baseBalance;
      else vals.baseBalance = Math.max(0, Math.round(Number(vals.baseBalance)));
    }
    /* v1.1.6: 고정비·변동비의 대출 연결 값은 항상 정해진 형태로 저장한다. */
    if (f.kind === 'fixed' || f.kind === 'variable') {
      vals.targetDebtId = String(vals.targetDebtId || '');
      vals.debtEffect = DEBT_EFFECT[vals.debtEffect] ? vals.debtEffect : 'principal';
    }
    var wantMain = false;
    if (f.kind === 'asset') {
      /* 투자 분류일 때만 투자금을 남긴다. 다른 분류로 바꾸면 0으로 지운다. */
      vals.principal = vals.kind === 'invest' ? Math.max(0, Number(vals.principal) || 0) : 0;
      /* v1.1.5: 주 계좌 지정은 자산 항목이 아니라 state.net.mainAssetId에 저장한다. */
      wantMain = vals.isMain === 'on' || vals.isMain === true;
      delete vals.isMain;
    }
    var store = storeFor(conf);
    var list = store[conf.list];
    var before = f.id ? list.filter(function (x) { return x.id === f.id; })[0] : null;
    if (f.id && !before) { closeSheet(); return; }
    /* v1.1.5: 저장 전·후의 자산 영향을 비교해 차액만 반영한다(주 계좌 ±, 연결 자산 ±).
       v1.1.6: 같은 방식으로 연결된 대출(원금 상환 −, 마통 이자 +)도 차액만 반영하고,
       자산·대출은 그 달의 스냅샷을 history에 남긴다. */
    var mainId = mainAssetId();
    var skip = (f.kind === 'asset' || f.kind === 'debt');
    var nextId = f.id || uid();
    var nextItem = Object.assign({ id: nextId }, vals);
    var beforeEffects = skip ? {} : itemAssetDelta(f.kind, before, mainId);
    var afterEffects = skip ? {} : itemAssetDelta(f.kind, nextItem, mainId);
    var beforeDebt = skip ? {} : itemDebtDelta(f.kind, before);
    var afterDebt = skip ? {} : itemDebtDelta(f.kind, nextItem);
    var snapChanged = !!skip;
    if (skip && before) {
      snapChanged = (f.kind === 'asset')
        ? ((Number(before.amount) || 0) !== (Number(vals.amount) || 0) ||
           (Number(before.principal) || 0) !== (Number(vals.principal) || 0))
        : ((Number(before.balance) || 0) !== (Number(vals.balance) || 0));
    }
    if (before) Object.assign(before, vals);
    else list.push(Object.assign({ id: nextId, createdAt: Date.now() }, vals));
    var touched = applyAssetDeltas(beforeEffects, afterEffects).concat(applyDebtDeltas(beforeDebt, afterDebt));
    if (skip && snapChanged) {
      recordSnapshot(f.kind, list.filter(function (x) { return x.id === nextId; })[0]);
    }
    if (f.kind === 'asset') {
      /* 자동 매칭으로 주 계좌가 된 자산을 해제하면 ''(= 연동 안 함)로 확정한다. */
      var wasMain = isMainAsset(nextId);
      if (wantMain) state.net.mainAssetId = nextId;
      else if (wasMain || state.net.mainAssetId === nextId) state.net.mainAssetId = '';
    }
    touch(); save(); paint(); closeSheet();
    var msg = f.id ? '수정했어요' : '추가했어요';
    if (touched.length) msg += ' · ' + touched.join('·') + ' 잔액도 함께 바뀌었어요';
    toast(msg);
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
    prewarmCloud();
  }

  /* v1.1.3: 설정 시트를 여는 동안 동기화 모듈을 미리 불러 둔다.
     이렇게 해 두면 `Google로 로그인`을 누른 그 클릭 제스처 안에서 곧바로 signInWithPopup이 실행돼
     iOS Safari(ITP)에서도 로그인 세션이 끊기지 않는다. */
  function prewarmCloud() {
    if (Cloud.auth || Cloud.loading) return;
    if (Cloud.status === 'err') return;
    Cloud.ensure().catch(function () { /* 상태 표시는 ensure 안에서 처리 */ });
  }

  function renderSettings() {
    var u = Cloud.user;
    var account;
    if (!u && Cloud.status === 'loading') {
      /* v1.1.4: 로그인 상태를 확인하는 동안 로그인 폼을 잠깐 보여 주지 않는다(깜빡임 방지).
         onAuthStateChanged가 오면 계정 카드 또는 로그인 폼으로 바로 갱신된다. */
      account = '<div class="authcheck"><i></i><span>로그인 상태 확인 중…</span></div>';
    } else if (u) {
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

    prewarmCloud();

    openSheet(
      sheetHead('설정', '계정 · 동기화 · 데이터') +
      '<div class="sheet-body">' +
        '<div class="set-sec"><h4>계정</h4><div class="set-card">' + account + '</div></div>' +
        '<div class="set-sec"><h4>데이터</h4><div class="set-card" style="padding:12px">' +
          '<p class="hint" style="margin:0">기록은 이 기기에 저장되고, 로그인하면 클라우드에도 함께 저장돼요.</p>' +
        '</div></div>' +
        '<p class="about">SSpay v' + APP_VERSION + ' · 부부 공유 가계부</p>' +
      '</div>',
      { type: 'settings' }
    );
  }

  /* ── 이벤트 ───────────────────────────────────────────────────────────── */
  var delArmed = false;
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
      m.fixed.push({ id: uid(), name: x.name, amount: x.amount, cat: x.cat, owner: x.owner, memo: x.memo || '', createdAt: Date.now() });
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
        syncFormInputs();
        ui.form.values[key] = val;
        if (ui.form.kind === 'asset' && key === 'kind') {
          renderFormFields();
          return;
        }
        /* v1.1.6: 대출을 골랐을 때만 `반영 방식` 칩이 나오도록 폼을 다시 그린다. */
        if ((ui.form.kind === 'fixed' || ui.form.kind === 'variable') && key === 'targetDebtId') {
          if (val && !DEBT_EFFECT[ui.form.values.debtEffect]) ui.form.values.debtEffect = 'principal';
          renderFormFields();
          return;
        }
        $$('.chip[data-key="' + key + '"]', el.sheet).forEach(function (c) {
          c.classList.toggle('on', c.getAttribute('data-val') === val);
        });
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
      case 'copyFixed': copyPrevFixed(); return;
      /* v1.1.4: 홈 순자산 카드의 대출 포함 토글 — 화면만 바꾸고 스크롤 위치는 유지한다. */
      case 'toggleDebt':
        ui.includeDebt = !ui.includeDebt;
        paint();
        return;
      case 'syncNow': Cloud.syncNow(); return;
      case 'logout': doLogout(); return;
      case 'loginGoogle': doGoogle(); return;
      case 'loginEmail': doEmail('login'); return;
      case 'signupEmail': doEmail('signup'); return;
      /* v1.1.8: 대출 시트 안의 사용처 · 상환/사용 내역 편집 */
      case 'useAdd': openDebtEdit('use', null); return;
      case 'useEdit': openDebtEdit('use', target.getAttribute('data-id')); return;
      case 'useSave': saveUse(); return;
      case 'useDel': deleteUse(target); return;
      case 'ledAdd': openDebtEdit('ledger', null); return;
      case 'ledEdit': openDebtEdit('ledger', target.getAttribute('data-id')); return;
      case 'ledSave': saveLed(); return;
      case 'ledDel': deleteLed(target); return;
      case 'ledBase': openDebtEdit('base', null); return;
      case 'ledBaseSave': saveBase(); return;
      case 'debtEditCancel': closeDebtEdit(); return;
      case 'ledType': {
        if (!ui.form || !ui.form.edit) return;
        readDebtEdit();
        ui.form.edit.v.type = target.getAttribute('data-val') === 'use' ? 'use' : 'repay';
        rerenderExtra();
        return;
      }
      default: return;
    }
  }

  function deleteCurrent() {
    var f = ui.form;
    var conf = ITEM_CONF[f.kind];
    var store = storeFor(conf);
    var removed = store[conf.list].filter(function (x) { return x.id === f.id; })[0];
    /* v1.1.5: 저장 때와 반대로, 이 항목이 움직였던 자산 잔액을 되돌린다.
       v1.1.6: 연결된 대출 잔액도 같이 되돌린다. */
    var touched = (removed && f.kind !== 'asset' && f.kind !== 'debt')
      ? applyAssetDeltas(itemAssetDelta(f.kind, removed, mainAssetId()), {})
      : [];
    if (removed && (f.kind === 'fixed' || f.kind === 'variable')) {
      touched = touched.concat(applyDebtDeltas(itemDebtDelta(f.kind, removed), {}));
    }
    store[conf.list] = store[conf.list].filter(function (x) { return x.id !== f.id; });
    if (f.kind === 'asset' && state.net.mainAssetId === f.id) state.net.mainAssetId = '';
    touch(); save(); paint(); closeSheet();
    toast(touched.length ? '삭제했어요 · ' + touched.join('·') + ' 잔액도 되돌렸어요' : '삭제했어요');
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
    'auth/cancelled-popup-request': '로그인 창이 취소됐어요. 다시 시도해 주세요.',
    'auth/operation-not-supported-in-this-environment': '이 브라우저에서는 로그인 창을 띄울 수 없어요.',
    'auth/web-storage-unsupported': '브라우저 쿠키·저장소가 막혀 로그인할 수 없어요. 설정에서 쿠키를 허용해 주세요.',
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

  /* 팝업 자체를 띄울 수 없는 환경에서만 리다이렉트로 넘어간다. */
  var GOOGLE_REDIRECT_CODES = {
    'auth/popup-blocked': true,
    'auth/operation-not-supported-in-this-environment': true,
    'auth/web-storage-unsupported': true
  };

  function googleProvider() {
    var provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  }

  async function doGoogle() {
    if (authBusy) return;
    authBusy = true;
    try {
      /* v1.1.3: iOS Safari·홈 화면 앱에서도 팝업을 먼저 시도한다.
         리다이렉트는 iOS Safari ITP에서 돌아올 때 로그인 세션이 끊기는 경우가 있다.
         Cloud.ensure()는 설정 시트를 열 때 이미 불러 두었으므로, 아래 signInWithPopup은
         사용자 클릭 제스처가 그대로 유지된 상태에서 호출된다. */
      if (!Cloud.auth) await Cloud.ensure();
      try {
        await Cloud.auth.signInWithPopup(googleProvider());
        authBusy = false;
        if (ui.sheetMeta && ui.sheetMeta.type === 'settings') renderSettings();
      } catch (e) {
        var code = (e && e.code) || '';
        if (!GOOGLE_REDIRECT_CODES[code]) throw e;
        /* 팝업이 막힌 경우에만 구글 로그인 화면으로 이동하는 방식으로 폴백한다. */
        showAuthError('이 브라우저에서는 로그인 창을 띄울 수 없어 Google 화면으로 이동해요. 돌아오면 자동으로 로그인돼요.');
        await Cloud.auth.signInWithRedirect(googleProvider());
        authBusy = false;
      }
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
    status: 'off', err: '', redirectErr: '', user: null, auth: null, db: null, ref: null,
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
          /* v1.1.3: 리다이렉트 로그인에서 돌아왔을 때의 결과·오류를 확인해 사용자에게 알린다. */
          try {
            self.auth.getRedirectResult().then(function (r) {
              if (r && r.user) { self.setStatus('syncing'); }
            }).catch(function (e) {
              var code = (e && e.code) || '';
              if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
              self.redirectErr = authMessage(e);
              self.setStatus('err', self.redirectErr);
              showAuthError(self.redirectErr);
            });
          } catch (e) { /* getRedirectResult 미지원 환경 */ }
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
          if (remote && remote.months && (!state.meta.updatedAt || state.meta.sample || (d.updatedAt || 0) > (state.meta.updatedAt || 0))) {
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
      /* 손대지 않은 빈 가계부(updatedAt 0)·예전 예시 데이터는 공유 가계부를 덮지 않는다 */
      if (state.meta.sample || !state.meta.updatedAt) return Promise.resolve();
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

    state = loadState() || emptyState();
    if (!state.months[todayKey()]) ensureMonth(todayKey());
    ui.month = todayKey();
    ui.tab = 'home';
    paint({ top: 0 });
    saveLocal();
    registerSW();

    /* v1.1.4: 세션 복구를 지연 없이 바로 시작한다.
       예전에는 800ms 뒤에 firebase:authUser 키가 있을 때만 불러왔기 때문에,
       앱을 열자마자 설정을 누르면 로그인 폼이 잠깐 보였다가 계정으로 바뀌는 깜빡임이 있었다. */
    Cloud.ensure().catch(function () { /* 상태 표시는 ensure 안에서 처리 */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 테스트/디버그용 (앱 동작에는 영향 없음)
  window.__budget = { get state() { return state; }, Cloud: Cloud, paint: paint };
})();
