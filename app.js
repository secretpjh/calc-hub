/*!
 * 계산허브(CalcHub) — app.js
 * 화면(DOM) 연결 · 탭 전환 · 숫자 포맷 · 결과 렌더링
 * 계산 로직은 calc-core.js (CalcCore) 에 있습니다.
 */
(function () {
  'use strict';

  var Core = window.CalcCore;
  var TABS = ['overseas-tax', 'card-ratio', 'family-benefit', 'severance-pay', 'unemployment', 'health-insurance'];

  /* ---------- 공통 헬퍼 ---------- */

  function el(id) { return document.getElementById(id); }

  function fmt(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }

  function won(n) { return fmt(n) + '원'; }

  function sWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v > 0) { return '+' + fmt(v) + '원'; }
    if (v < 0) { return '-' + fmt(-v) + '원'; }
    return '0원';
  }

  function ceilTo(n, unit) {
    unit = unit || 1;
    return Math.ceil(n / unit) * unit;
  }

  function readWon(id) {
    var node = el(id);
    return node ? Core.toNum(node.value) : 0;
  }

  function setText(id, text) {
    var node = el(id);
    if (node) { node.textContent = text; }
  }

  function setMeter(fillId, textId, pct, state) {
    var fill = el(fillId);
    var safe = Math.max(0, Math.min(100, pct));
    if (fill) {
      fill.style.width = safe + '%';
      fill.classList.toggle('is-full', state === 'full');
      fill.classList.toggle('is-warn', state === 'warn');
    }
    setText(textId, Math.round(safe) + '%');
  }

  /* ---------- 숫자 입력(천 단위 콤마) ---------- */

  function formatWonInput(input) {
    var raw = input.value || '';
    var caret = input.selectionStart == null ? raw.length : input.selectionStart;
    var digitsBefore = raw.slice(0, caret).replace(/[^0-9]/g, '').length;
    var digits = raw.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
    var formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (input.value !== formatted) { input.value = formatted; }
    if (document.activeElement === input) {
      var pos = 0;
      var seen = 0;
      while (pos < formatted.length && seen < digitsBefore) {
        if (formatted.charAt(pos) !== ',') { seen++; }
        pos++;
      }
      try { input.setSelectionRange(pos, pos); } catch (e) {}
    }
  }

  function initWonInputs() {
    var inputs = document.querySelectorAll('input[inputmode="numeric"]');
    for (var i = 0; i < inputs.length; i++) {
      (function (inp) {
        formatWonInput(inp);
        inp.addEventListener('input', function () { formatWonInput(inp); });
      })(inputs[i]);
    }
  }

  /* ---------- 테마 ---------- */

  function initTheme() {
    var btn = el('themeToggle');
    var label = el('themeLabel');
    var icon = el('themeIcon');
    if (!btn) { return; }
    var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function current() {
      var attr = document.documentElement.getAttribute('data-theme');
      if (attr === 'dark' || attr === 'light') { return attr; }
      return mq && mq.matches ? 'dark' : 'light';
    }
    function apply(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      if (theme === 'dark') {
        setText('themeLabel', '라이트 모드');
        setText('themeIcon', '☀');
        btn.setAttribute('aria-label', '라이트 모드로 전환');
      } else {
        setText('themeLabel', '다크 모드');
        setText('themeIcon', '☾');
        btn.setAttribute('aria-label', '다크 모드로 전환');
      }
    }
    apply(current());
    btn.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      apply(next);
      try { localStorage.setItem('calc-hub-theme', next); } catch (e) {}
    });
  }

  /* ---------- 탭 전환 (#overseas-tax / #card-ratio / #family-benefit) ---------- */

  function activateTab(id, focusTab) {
    if (TABS.indexOf(id) === -1) { id = TABS[0]; }
    for (var i = 0; i < TABS.length; i++) {
      var t = TABS[i];
      var tab = el('tab-' + t);
      var panel = el('panel-' + t);
      var on = t === id;
      if (tab) {
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        if (on && focusTab) { try { tab.focus(); } catch (e) {} }
      }
      if (panel) { panel.classList.toggle('is-active', on); }
    }
  }

  function initTabs() {
    function fromHash() {
      var h = (window.location.hash || '').replace(/^#/, '');
      if (TABS.indexOf(h) !== -1) { activateTab(h, false); }
    }
    window.addEventListener('hashchange', fromHash);
    fromHash();

    var list = document.querySelector('.tabs');
    if (!list) { return; }
    list.addEventListener('keydown', function (ev) {
      var key = ev.key;
      if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') { return; }
      var idx = -1;
      for (var i = 0; i < TABS.length; i++) {
        if (document.activeElement === el('tab-' + TABS[i])) { idx = i; }
      }
      if (idx === -1) { return; }
      ev.preventDefault();
      var next = idx;
      if (key === 'ArrowRight') { next = (idx + 1) % TABS.length; }
      if (key === 'ArrowLeft') { next = (idx - 1 + TABS.length) % TABS.length; }
      if (key === 'Home') { next = 0; }
      if (key === 'End') { next = TABS.length - 1; }
      var targetId = TABS[next];
      window.location.hash = '#' + targetId;
      activateTab(targetId, true);
    });
  }

  /* =========================================================
   * 계산기 01 · 해외주식 양도소득세
   * ========================================================= */

  function renderOverseas() {
    var year = parseInt(el('ovYear').value, 10) || 2026;
    var r = Core.calcOverseas({
      gain: readWon('ovGain'),
      loss: readWon('ovLoss'),
      extraGain: readWon('ovExtraGain'),
      extraLoss: readWon('ovExtraLoss'),
      usedDeduction: readWon('ovUsed')
    });

    var dl = Core.OVERSEAS_DEADLINES[year] || Core.OVERSEAS_DEADLINES[2026];
    setText('ovYearHint', year + '년 양도분은 ' + dl.filing + ' 확정신고, 개인지방소득세는 ' + dl.local + '입니다.');
    setText('ovDeadlineNote', dl.yearEndNote);

    /* 대표 숫자 */
    setText('ovTaxNow', fmt(r.taxNow));
    setText('ovTaxNowSub', '양도소득세 ' + won(r.incomeTaxNow) + ' + 개인지방소득세 ' + won(r.localTaxNow));

    /* 추가 매도 반영 후 · 절세액 */
    var delta = el('ovDelta');
    var hasExtra = (r.extraGain + r.extraLoss) > 0;
    delta.classList.remove('is-bad', 'is-flat');
    setText('ovTaxAfter', won(r.taxAfter));
    if (!hasExtra) {
      delta.classList.add('is-flat');
      setText('ovAfterLabel', '추가 매도 예정 손익 반영 후 예상 세금');
      setText('ovSavedLabel', '절세 효과');
      setText('ovSaved', '0원');
    } else if (r.taxSaved > 0) {
      setText('ovAfterLabel', '추가 매도 반영 후 예상 세금');
      setText('ovSavedLabel', '연내 추가 손절 시 절세액');
      setText('ovSaved', won(r.taxSaved) + ' 절세');
    } else if (r.taxSaved < 0) {
      delta.classList.add('is-bad');
      setText('ovAfterLabel', '추가 매도 반영 후 예상 세금');
      setText('ovSavedLabel', '추가로 낼 세금');
      setText('ovSaved', '+' + won(-r.taxSaved));
    } else {
      delta.classList.add('is-flat');
      setText('ovAfterLabel', '추가 매도 반영 후 예상 세금');
      setText('ovSavedLabel', '절세 효과');
      setText('ovSaved', '변화 없음');
    }

    /* 타일 */
    setText('ovNetNow', r.netNow < 0 ? '-' + won(-r.netNow) : won(r.netNow));
    setText('ovNetNowSub', r.netNow < 0 ? '결손 — 세금 0원, 다음 해로 이월되지 않음' : '이익 − 손실 (손익통산)');
    setText('ovBaseNow', won(r.baseNow));
    setText('ovBaseNowSub', r.baseNow === 0 ? '기본공제 이내 — 과세표준 0원' : '양도차익 − 기본공제 ' + won(r.remainingDeduction));
    setText('ovDedUse', won(r.deductionUsedNow));
    setText('ovDedUseSub', '남은 공제 ' + won(Math.max(0, r.remainingDeduction - r.deductionUsedNow)));

    /* 기본공제 사용률 미터 */
    setMeter('ovMeterFill', 'ovMeterText', r.deductionUseRate * 100, r.deductionUseRate >= 1 ? 'full' : '');

    /* 손익통산 요약 */
    setText('ovS1', r.loss > 0 ? fmt(r.gain) + ' − ' + fmt(r.loss) + ' = ' + (r.netNow < 0 ? '-' : '') + won(Math.abs(r.netNow)) : won(r.gain));
    setText('ovS2', (r.netAfter < 0 ? '-' + won(-r.netAfter) : won(r.netAfter)) + (hasExtra ? '' : ' (추가 매도 없음)'));
    setText('ovS3',
      r.usedDeduction > 0
        ? won(r.remainingDeduction) + ' 중 ' + won(r.deductionUsedNow) + ' 사용' + ' (다른 양도소득에서 ' + won(r.usedDeduction) + ' 사용)'
        : '250만원 중 ' + won(r.deductionUsedNow) + ' 사용');
    var s4 = el('ovS4');
    if (s4) {
      s4.innerHTML = won(r.baseNow) + ' × 22% = ' + won(r.taxNow) +
        '<small>소득세 20% ' + won(r.incomeTaxNow) + ' + 지방소득세 2% ' + won(r.localTaxNow) + '</small>';
    }
    var s5 = el('ovS5');
    if (s5) {
      s5.innerHTML = dl.filing + '<small>개인지방소득세 ' + dl.local + '</small>';
    }

    /* 동적 안내 문구 */
    var note = '';
    if (r.gain + r.loss + r.extraGain + r.extraLoss === 0) {
      note = '확정 수익과 손실을 입력하면 양도소득세와 연내 추가 손절 시 절세액을 바로 계산합니다.';
    } else if (r.netNow < 0) {
      note = '현재는 손실이 더 큰 결손 상태라 세금이 0원입니다. 손실은 다음 해로 이월되지 않으니, 연내에 실현할 이익이 있다면 손익통산으로 세금을 줄일 수 있습니다.';
    } else if (r.baseNow === 0) {
      note = '합산 차익이 기본공제 250만원 이내라 세금이 0원입니다. 기본공제를 다 쓰려면 차익을 ' + won(r.freeRoomNow) + ' 더 실현할 수 있습니다.';
    } else if (hasExtra && r.taxSaved > 0) {
      note = '추가 손실 ' + won(r.extraLoss) + '을 연내 확정하면 과세표준이 ' + won(Math.max(0, r.baseNow - r.baseAfter)) + ' 줄어 세금이 ' + won(r.taxSaved) + ' 줄어듭니다(절세율 22%). 손실 확정 후 같은 종목을 다시 사는 것은 세법상 제한이 없지만 가격·환율 변동 위험이 있습니다.';
    } else if (hasExtra && r.taxSaved < 0) {
      note = '추가 수익을 실현하면 과세표준이 ' + won(r.baseAfter - r.baseNow) + ' 늘어 세금이 ' + won(-r.taxSaved) + ' 늘어납니다. 기본공제 여력(' + won(r.freeRoomNow) + ')을 넘는 차익은 22% 과세된다는 점을 기억하세요.';
    } else if (hasExtra) {
      note = '추가 매도 예정 손익이 세금을 바꾸지 않습니다 — 이미 과세표준이 0이거나 추가 손익이 기본공제 범위 안에 있습니다.';
    } else {
      note = '연말 전에 손절(또는 차익 실현)할 종목이 있다면 "추가 매도 예정 손익"에 넣어 절세액을 확인해 보세요. 손실은 같은 해 안에서만 이익과 통산됩니다.';
    }
    if (r.usedDeduction > 0) {
      note += ' 기본공제는 국내·해외 과세대상 주식 합산 연 250만원이라, 다른 양도소득에서 ' + won(r.usedDeduction) + '을 이미 사용해 남은 공제는 ' + won(r.remainingDeduction) + '입니다.';
    }
    setText('ovNote', note);
  }

  function initOverseas() {
    var form = el('ovForm');
    if (!form) { return; }
    form.addEventListener('input', renderOverseas);
    form.addEventListener('change', renderOverseas);
    var reset = el('ovReset');
    if (reset) {
      reset.addEventListener('click', function () {
        ['ovGain', 'ovLoss', 'ovExtraLoss', 'ovExtraGain', 'ovUsed'].forEach(function (id) {
          if (el(id)) { el(id).value = ''; }
        });
        renderOverseas();
      });
    }
    renderOverseas();
  }

  /* =========================================================
   * 계산기 02 · 연말정산 신용·체크카드
   * ========================================================= */

  function readCardInput() {
    return {
      year: parseInt(el('cardYear').value, 10) || 2026,
      salary: readWon('cardSalary'),
      credit: readWon('cardCredit'),
      debit: readWon('cardDebit'),
      market: readWon('cardMarket'),
      transit: readWon('cardTransit'),
      culture: readWon('cardCulture'),
      kids: parseInt(el('cardKids').value, 10) || 0,
      taxRate: parseFloat(el('cardRate').value) || 0
    };
  }

  function syncCardYearUI(input) {
    var is2027 = input.year === 2027;
    var over70 = input.salary > 70000000;

    var transit = el('cardTransit');
    var transitWrap = el('cardTransitWrap');
    if (transit) { transit.disabled = is2027; }
    if (transitWrap) { transitWrap.classList.toggle('is-disabled', is2027); }
    setText('cardTransitHint', is2027
      ? '2027년 사용분부터 대중교통 40% 우대공제가 폐지됩니다. 대중교통 결제액은 신용·체크 사용액에 합산해 입력하세요(이 칸은 2027년 계산에서 제외).'
      : '2026년 사용분은 결제수단과 무관하게 40% 공제 + 추가공제 대상입니다.');

    var culture = el('cardCulture');
    var cultureWrap = el('cardCultureWrap');
    var cultureOff = is2027 ? false : over70;
    if (culture) { culture.disabled = cultureOff; }
    if (cultureWrap) { cultureWrap.classList.toggle('is-disabled', cultureOff); }
    if (is2027) {
      setText('cardCultureHint', '2027년 사용분부터는 총급여와 관계없이 문화체육 30% 공제를 받습니다(추가한도 대상).');
    } else if (over70) {
      setText('cardCultureHint', '총급여 7,000만원 초과자는 2026년 귀속 문화체육 별도 30% 공제가 없습니다 — 해당 금액은 신용·체크 사용액에 합산해 입력하세요(이 칸은 계산에서 제외).');
    } else {
      setText('cardCultureHint', '2026년 귀속은 총급여 7,000만원 이하만 30% 별도 공제합니다.');
    }

    setText('cardYearHint', is2027
      ? '2027년 귀속(2028년 초 연말정산): 대중교통 40% 폐지, 추가한도 200/100만원, 문화체육 30% 총급여 요건 폐지.'
      : '2026년 귀속(2027년 초 연말정산): 대중교통 40%, 추가한도 300/200만원, 문화체육 30%는 총급여 7,000만원 이하만.');
  }

  function renderCard() {
    var input = readCardInput();
    syncCardYearUI(input);

    var r = Core.calcCard(input);
    var extra = Core.calcCardExtra(input, readWon('cardExtra'));

    /* 대표 숫자 */
    setText('cardDeduction', fmt(r.totalDeduction));
    setText('cardTaxSub', '예상 세금 절감 ' + won(r.taxSaved) + ' (소득세 ' + won(r.incomeTaxSaved) + ' + 지방소득세 ' + won(r.localTaxSaved) + ')');

    /* 타일 */
    setText('cardThreshold', won(r.threshold));
    setText('cardThresholdSub', r.salary === 0 ? '총급여를 입력하세요' : (r.met ? '달성 ✓' : '부족 ' + won(r.thresholdShort)));

    var over = Math.max(0, r.totalSpend - r.threshold);
    setText('cardOver', won(r.met ? over : 0));
    setText('cardOverSub', '총 사용 ' + won(r.totalSpend));

    setText('cardBasic', won(r.basic));
    setText('cardBasicSub', '한도 ' + won(r.basicLimit) + (r.kids > 0 ? ' (자녀등 ' + (r.kids >= 2 ? '2명 이상' : '1명') + ' 가산)' : ''));

    setText('cardAdditional', won(r.additional));
    setText('cardAdditionalSub', '한도 ' + won(r.addLimit) + ' · 추가공제 대상 산출 ' + won(r.addEligible));

    /* 최저사용금액 달성률 */
    var pct = r.threshold > 0 ? (r.totalSpend / r.threshold) * 100 : 0;
    setMeter('cardMeterFill', 'cardMeterText', pct, r.met ? 'full' : 'warn');

    /* 안내 */
    var note;
    if (r.salary === 0) {
      note = '총급여를 입력하면 최저사용금액(총급여의 25%)과 공제액을 계산합니다.';
    } else if (!r.met) {
      note = '아직 최저사용금액(총급여 25% = ' + won(r.threshold) + ')까지 ' + won(r.thresholdShort) + ' 부족합니다. 이 구간은 어떤 카드로 써도 소득공제가 0원입니다.';
    } else {
      note = '한도로 잘린 금액 ' + won(r.cutOff) + ' · 총 사용액 대비 소득공제율 ' + (r.effectiveRate * 100).toFixed(1) + '%.';
      if (r.cutOff > 0) {
        note += ' 한도가 빡빡하니 추가공제 대상(전통시장' + (r.transitSpecial ? '·대중교통' : '') + ' 40%' + (r.cultureEligible ? ', 문화체육 30%' : '') + ')을 활용하세요.';
      }
    }
    if (r.year === 2026 && r.over70 && r.cultureIn > 0) {
      note += ' 총급여 7,000만원 초과라 문화체육 ' + won(r.cultureIn) + '은 별도 공제에서 제외했습니다.';
    }
    if (r.year === 2027 && r.transitIn > 0) {
      note += ' 2027년 귀속에서는 대중교통 ' + won(r.transitIn) + '을 별도 항목으로 계산하지 않습니다(신용·체크 사용액에 합산 입력).';
    }
    setText('cardNote', note);

    /* 신용 vs 체크 비교 */
    var e = extra;
    var dedCredit = e.asCredit.totalDeduction - e.base.totalDeduction;
    var dedDebit = e.asDebit.totalDeduction - e.base.totalDeduction;
    var taxCredit = e.asCredit.taxSaved - e.base.taxSaved;
    var taxDebit = e.asDebit.taxSaved - e.base.taxSaved;

    setText('cardExtraLabel', won(e.extra));
    setText('cardCreditBig', sWon(dedCredit));
    setText('cardCreditSub', '소득공제 ' + sWon(dedCredit) + ' · 세금 절감 ' + sWon(taxCredit));
    setText('cardDebitBig', sWon(dedDebit));
    setText('cardDebitSub', '소득공제 ' + sWon(dedDebit) + ' · 세금 절감 ' + sWon(taxDebit));

    var boxC = el('cardBoxCredit');
    var boxD = el('cardBoxDebit');
    boxC.classList.toggle('is-best', dedCredit > dedDebit);
    boxD.classList.toggle('is-best', dedDebit > dedCredit);

    var cmp;
    if (e.extra <= 0) {
      cmp = '연말까지 더 쓸 금액을 입력하면 신용카드와 체크카드의 차이를 비교합니다.';
    } else if (e.dedDiff > 0) {
      cmp = '같은 ' + won(e.extra) + '을 체크카드·현금영수증으로 쓰면 신용카드보다 소득공제가 ' + won(e.dedDiff) + ' 늘고, 세금은 ' + won(e.taxDiff) + ' 더 줄어듭니다.';
    } else if (e.dedDiff < 0) {
      cmp = '이 상황에서는 신용카드가 ' + won(-e.dedDiff) + ' 유리합니다 — 최저사용금액(총급여 25%)을 아직 못 채워 신용카드로 문턱부터 채워야 할 때입니다.';
    } else {
      cmp = '차이가 없습니다 — 이미 한도를 다 채웠거나, 최저사용금액에 못 미쳐 두 방법 모두 공제가 0인 구간입니다.';
    }
    setText('cardCompareSummary', cmp);

    /* 황금비율 가이드 */
    var guide = [];
    if (r.salary > 0 && !r.met) {
      guide.push('총급여의 25%(' + won(r.threshold) + ')까지는 신용카드로 쓰세요 — 어차피 공제 0원인 문턱 구간이라 할인·적립이 좋은 신용카드가 유리합니다. 남은 문턱 ' + won(r.thresholdShort) + '.');
    } else {
      guide.push('최저사용금액 ' + won(r.threshold) + '은 이미 넘겼습니다 — 문턱은 공제율이 가장 낮은 신용카드 사용분부터 차감됩니다.');
    }
    guide.push('문턱을 넘긴 돈은 체크카드·현금영수증(30%)으로 — 신용카드(15%)보다 공제율이 두 배입니다.');
    if (r.basicRemaining > 0) {
      guide.push('기본한도 ' + won(r.basicLimit) + '까지 공제 여지가 ' + won(r.basicRemaining) + ' 있습니다. 체크카드로 ' + won(ceilTo(r.basicRemaining / 0.30, 10000)) + ', 신용카드로는 ' + won(ceilTo(r.basicRemaining / 0.15, 10000)) + '을 더 쓰면 기본한도를 채웁니다.');
    } else {
      guide.push('기본한도 ' + won(r.basicLimit) + '을 모두 채웠습니다. 이제부터는 추가공제 대상이 유리합니다.');
    }
    if (r.year === 2027) {
      guide.push('추가한도 ' + won(r.addLimit) + '은 전통시장(40%)·문화체육(30%)에서만 인정됩니다(대중교통 우대 폐지).');
    } else {
      guide.push('기본한도를 채웠다면 전통시장·대중교통(40%), 문화체육(30%, 총급여 7,000만원 이하) 순으로 — 추가한도 ' + won(r.addLimit) + '이 별도로 있습니다.');
    }
    if (r.addRemaining <= 0 && r.met) {
      guide.push('추가한도까지 모두 채웠습니다 — 남은 카드 지출은 소득공제가 늘지 않으니 할인·적립이 좋은 카드를 쓰세요.');
    }

    var ol = el('cardGuide');
    if (ol) {
      ol.innerHTML = '';
      for (var i = 0; i < guide.length; i++) {
        var li = document.createElement('li');
        li.textContent = guide[i];
        ol.appendChild(li);
      }
    }
  }

  function initCard() {
    var form = el('cardForm');
    if (!form) { return; }
    form.addEventListener('input', renderCard);
    form.addEventListener('change', renderCard);
    var reset = el('cardReset');
    if (reset) {
      reset.addEventListener('click', function () {
        ['cardSalary', 'cardCredit', 'cardDebit', 'cardMarket', 'cardTransit', 'cardCulture', 'cardExtra'].forEach(function (id) {
          if (el(id)) { el(id).value = ''; }
        });
        renderCard();
      });
    }
    renderCard();
  }

  /* =========================================================
   * 계산기 03 · 부모급여 · 육아휴직 · 다자녀
   * ========================================================= */

  var famAges = [0, 6];
  var FAM_MAX_CHILDREN = 4;

  function renderChildRows() {
    var box = el('famChildren');
    if (!box) { return; }
    box.innerHTML = '';
    for (var i = 0; i < famAges.length; i++) {
      (function (idx) {
        var row = document.createElement('div');
        row.className = 'child-row';

        var wrap = document.createElement('div');
        wrap.className = 'age-wrap';

        var label = document.createElement('span');
        label.className = 'child-label';
        label.textContent = '자녀 ' + (idx + 1);

        var input = document.createElement('input');
        input.type = 'number';
        input.min = '0';
        input.max = '18';
        input.step = '1';
        input.value = String(famAges[idx]);
        input.setAttribute('aria-label', '자녀 ' + (idx + 1) + ' 만 나이');
        input.addEventListener('input', function () {
          var v = Math.floor(Core.toNum(input.value));
          famAges[idx] = Math.max(0, Math.min(18, v));
          renderFamily();
        });
        input.addEventListener('blur', function () {
          if (input.value === '') { famAges[idx] = 0; input.value = '0'; }
          else { input.value = String(famAges[idx]); }
          renderFamily();
        });

        var unit = document.createElement('span');
        unit.className = 'unit';
        unit.textContent = '세';

        wrap.appendChild(label);
        wrap.appendChild(input);
        wrap.appendChild(unit);

        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'child-remove';
        remove.setAttribute('aria-label', '자녀 ' + (idx + 1) + ' 삭제');
        remove.textContent = '✕';
        if (famAges.length <= 1) { remove.disabled = true; remove.style.opacity = '0.4'; }
        remove.addEventListener('click', function () {
          if (famAges.length <= 1) { return; }
          famAges.splice(idx, 1);
          renderChildRows();
          renderFamily();
        });

        row.appendChild(wrap);
        row.appendChild(remove);
        box.appendChild(row);
      })(i);
    }
    var addBtn = el('famAddChild');
    if (addBtn) {
      addBtn.disabled = famAges.length >= FAM_MAX_CHILDREN;
      addBtn.style.opacity = famAges.length >= FAM_MAX_CHILDREN ? '0.5' : '';
    }
  }

  function readFamilyInput() {
    var useLeave = el('famUseLeave') ? el('famUseLeave').checked : false;
    return {
      year: parseInt(el('famYear').value, 10) || 2026,
      children: famAges.slice(),
      care: el('famCare').value,
      useLeave: useLeave,
      wage: readWon('famWage'),
      months: parseInt(el('famMonths').value, 10) || 1,
      leaveType: el('famLeaveType').value
    };
  }

  function leaveRateLabel(month, leaveType) {
    if (leaveType === 'both' && month <= 6) { return '100% · 6+6'; }
    if (leaveType === 'single' && month <= 3) { return '100% · 한부모'; }
    if (month <= 6) { return '100%'; }
    return '80%';
  }

  function leaveCapOf(month, leaveType) {
    var F = Core.FAMILY;
    if (leaveType === 'both' && month <= 6) { return F.bothCap[month - 1]; }
    if (leaveType === 'single' && month <= 3) { return F.singleCap; }
    if (month <= 3) { return 2500000; }
    if (month <= 6) { return 2000000; }
    return F.leaveCapLong;
  }

  function buildChecklist(r) {
    var c = r.counts;
    var y = r.year;
    var items = [];
    var allowCount = Math.round(r.childAllowance / 100000);
    var homeCount = Math.round(r.homeAllowance / 100000);
    var hasAge0 = false;
    for (var i = 0; i < r.children.length; i++) { if (r.children[i] === 0) { hasAge0 = true; } }

    items.push({
      on: (r.parentCash + r.parentVoucher) > 0,
      title: '부모급여',
      desc: '만 2세 미만 · 0세 월 100만원, 1세 월 50만원 · ' + (r.care === 'daycare' ? '어린이집 이용 시 보육료 바우처 + 차액 현금' : '가정양육 시 현금 전액'),
      amount: (r.parentCash + r.parentVoucher) > 0
        ? '월 ' + fmt(r.parentCash) + (r.parentVoucher > 0 ? ' + 바우처 ' + fmt(r.parentVoucher) : '')
        : '해당 없음'
    });
    items.push({
      on: allowCount > 0,
      title: '아동수당',
      desc: (y === 2027 ? '10세 미만' : '9세 미만') + ' 아동 1인당 월 10만원(수도권 기준, 지자체 추가 별도)',
      amount: allowCount > 0 ? '월 ' + fmt(r.childAllowance) : '해당 없음'
    });
    items.push({
      on: homeCount > 0,
      title: '가정양육수당',
      desc: '어린이집·유치원 미이용 24~86개월(2~6세) 월 10만원',
      amount: homeCount > 0 ? '월 ' + fmt(r.homeAllowance) : (r.care === 'daycare' ? '어린이집 이용 중' : '해당 없음')
    });
    items.push({
      on: hasAge0,
      title: '첫만남이용권',
      desc: '출생 1년 내 신청 · 첫째 200만원, 둘째부터 300만원(국민행복카드 바우처)',
      amount: hasAge0 ? '첫째 200만·둘째부터 300만' : '해당 없음'
    });
    items.push({
      on: c.under7 > 0,
      title: '보육수당 비과세',
      desc: '6세 이하 자녀 1인당 월 20만원까지 소득세 비과세(2026년부터 자녀 수만큼)',
      amount: c.under7 > 0 ? '월 최대 ' + fmt(c.under7 * 200000) : '해당 없음'
    });
    items.push({
      on: r.childTaxCredit > 0,
      title: '자녀세액공제',
      desc: y + '년 기준 ' + r.creditMinAge + '세 이상 자녀 ' + r.childCreditCount + '명(2017년생은 13세부터) · 1명 25만·2명 55만·3명 이상 55만+1명당 40만원',
      amount: r.childTaxCredit > 0 ? '연 ' + fmt(r.childTaxCredit) : '해당 없음'
    });
    items.push({
      on: c.under9 > 0,
      title: '교육비 세액공제 (예능·체육 학원)',
      desc: '9세 미만 또는 초등 2학년 이하 자녀의 예능학원·체육시설 교육비 15% 세액공제(2026년 지출분부터)',
      amount: c.under9 > 0 ? '15% 세액공제' : '해당 없음'
    });
    items.push({
      on: c.under18 >= 2,
      title: '다자녀 자동차 취득세 감면',
      desc: '18세 미만 자녀 2명 이상 · 2명 50%(6인승 이하 70만원 한도), 3명 이상 100%(140만원 한도) · 2027.12.31까지 취득·등록 1대',
      amount: c.under18 >= 3 ? '100% 감면' : (c.under18 >= 2 ? '50% 감면' : '해당 없음')
    });
    items.push({
      on: c.under18 >= 2,
      title: '다자녀 전기차 추가보조금',
      desc: '18세 이하 자녀 2명 이상 · 2자녀 100만·3자녀 200만·4자녀 이상 300만원(2026년 지침 · 2027년 지침은 연말·연초 확정)',
      amount: c.under18 >= 4 ? '300만원' : (c.under18 === 3 ? '200만원' : (c.under18 === 2 ? '100만원' : '해당 없음'))
    });
    items.push({
      on: c.under18 >= 2,
      title: '고속도로 통행료 감면',
      desc: '주말·공휴일 · 만 19세 미만 자녀 2명 이상 · 2자녀 10%, 3자녀 이상 20%',
      amount: c.under18 >= 3 ? '20%' : (c.under18 >= 2 ? '10%' : '해당 없음')
    });
    items.push({
      on: c.under13 >= 2,
      title: '아이돌봄서비스 본인부담 10% 추가',
      desc: '만 12세 이하 자녀 2명 이상 + 기준 중위소득 250% 이하(가~라형) · 정부지원 시간 이용 시',
      amount: c.under13 >= 2 ? '본인부담 −10%' : '해당 없음'
    });
    items.push({
      on: c.total >= 2,
      title: '어린이집 우선입소',
      desc: '2자녀 이상 가구 우선입소 1순위',
      amount: c.total >= 2 ? '해당' : '해당 없음'
    });
    items.push({
      on: c.total >= 3,
      title: '전기요금 30% 할인',
      desc: '자녀 3명 이상 가구 · 월 전기요금의 30%(월 최대 16,000원) · 한전 신청',
      amount: c.total >= 3 ? '월 최대 16,000원' : '해당 없음'
    });
    items.push({
      on: c.total >= 3,
      title: '도시가스 요금 경감',
      desc: '자녀 3명 이상 가구 · 동절기(12~3월) 월 18,000원, 그 외 월 2,470원 한도',
      amount: c.total >= 3 ? '동절기 월 18,000원' : '해당 없음'
    });
    items.push({
      on: c.total >= 3,
      title: '다자녀 국가장학금',
      desc: '자녀 3명 이상 · 셋째 이상 8구간 이하 전액, 첫째·둘째 구간별 차등 지원(한국장학재단)',
      amount: c.total >= 3 ? '해당' : '해당 없음'
    });
    items.push({
      on: c.total >= 3,
      title: '월세 세액공제 주택 면적 완화',
      desc: '기본공제 대상 자녀 등 3명 이상 · 대상주택 100㎡ 이하 또는 기준시가 4억원 이하(2026년 지출분부터)',
      amount: c.total >= 3 ? '100㎡까지' : '해당 없음'
    });
    items.push({
      on: c.under9 > 0,
      info: true,
      title: '단기 육아휴직 (2026.8.20 시행)',
      desc: '휴원·휴교·방학·입원·격리 시 자녀당 연 1회 1주 또는 2주 · 육아휴직 기간에서 차감, 급여 일할계산',
      amount: '1~2주'
    });
    items.push({
      on: false,
      info: true,
      title: '2027년 1월 1일 이후 출생아 개편',
      desc: '아이맞이지원금(첫째 1,000만·둘째 1,200만·셋째 이상 1,500만원) + 아동기본수당(월 20만원, 가정양육 0~1세 가산 월 30만원) · 2027년 7월 시행 예정',
      amount: '개편 예정'
    });
    return items;
  }

  function renderChecklist(r) {
    var list = el('famChecklist');
    if (!list) { return; }
    var items = buildChecklist(r);
    var onCount = 0;
    list.innerHTML = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.on) { onCount++; }
      var li = document.createElement('li');
      li.className = it.on ? 'is-on' : (it.info ? 'is-info' : 'is-off');

      var icon = document.createElement('span');
      icon.className = 'cl-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = it.on ? '✓' : (it.info ? 'ℹ' : '–');

      var body = document.createElement('div');
      var title = document.createElement('div');
      title.className = 'cl-title';
      title.textContent = it.title;
      var desc = document.createElement('div');
      desc.className = 'cl-desc';
      desc.textContent = it.desc;
      body.appendChild(title);
      body.appendChild(desc);

      var amt = document.createElement('span');
      amt.className = 'cl-amount';
      amt.textContent = it.amount;

      li.appendChild(icon);
      li.appendChild(body);
      li.appendChild(amt);
      list.appendChild(li);
    }
    var c = r.counts;
    setText('famChecklistHint', '기준 ' + r.year + '년 · 18세 미만 자녀 ' + c.under18 + '명 · 12세 이하 ' + c.under13 + '명 · 지금 해당되는 항목 ' + onCount + '개 (체크 항목은 신청·확인 필요)');
  }

  function renderFamily() {
    var input = readFamilyInput();
    var r = Core.calcFamily(input);

    /* 육아휴직 입력칸 표시/숨김 */
    var leaveFields = el('famLeaveFields');
    if (leaveFields) { leaveFields.style.display = r.useLeave ? '' : 'none'; }

    /* 대표 숫자 */
    setText('famMonthly', fmt(r.monthlyCash));
    var sub = '부모급여 ' + fmt(r.parentCash) + ' · 아동수당 ' + fmt(r.childAllowance) + ' · 가정양육수당 ' + fmt(r.homeAllowance);
    if (r.parentVoucher > 0) { sub += ' · 보육료 바우처 ' + fmt(r.parentVoucher) + '(현금 아님)'; }
    setText('famMonthlySub', sub);

    /* 타일 */
    setText('famAnnual', won(r.annualCash));
    setText('famAnnualSub', '보육료 바우처 포함 시 ' + won(r.annualTotal) + ' · 현재 연령 유지 가정');
    setText('famParent', won(r.parentCash));
    setText('famParentSub', r.parentVoucher > 0 ? '보육료 바우처 ' + won(r.parentVoucher) + ' 별도' : '0세 월 100만원 · 1세 월 50만원');
    setText('famLeaveTotal', r.useLeave ? won(r.leaveTotal) : '—');
    setText('famLeaveSub', r.useLeave ? (r.months + '개월 · 월평균 ' + won(r.leaveMonthlyAvg)) : '육아휴직 미사용');
    setText('famCredit', won(r.childTaxCredit));
    setText('famCreditSub', r.childCreditCount > 0
      ? (r.year + '년 기준 ' + r.creditMinAge + '세 이상 자녀 ' + r.childCreditCount + '명')
      : (r.year + '년 기준 ' + r.creditMinAge + '세 이상 자녀 없음'));

    /* 안내 */
    var note = '월 현금 지원은 지금의 아이 나이·양육 형태가 1년간 유지된다고 가정한 단순 환산입니다(예: 0세 → 1세가 되면 부모급여가 월 100만원에서 50만원으로 줄어듭니다). 아동수당은 수도권 기준 월 10만원이며 지자체에 따라 추가됩니다.';
    if (r.year === 2027) {
      note += ' 2027년 기준: 아동수당 10세 미만, 자녀세액공제는 ' + r.creditMinAge + '세 이상(2017년생은 13세부터) 적용. 2027년 1월 1일 이후 출생아는 아동기본수당·아이맞이지원금으로 개편 예정입니다.';
    }
    if (r.useLeave && r.wage > 0) {
      note += ' 육아휴직급여는 2025년 1월 1일 이후 사용분부터 사후지급금 없이 휴직 중 전액(과세 대상 아님) 지급됩니다.';
      if (r.months > 12 && r.leaveType === 'normal') {
        note += ' 일반 육아휴직은 12개월까지이며, 13~18개월은 부모 모두 각 3개월 이상 사용·한부모·중증장애아동 부모인 경우에만 가능합니다.';
      }
      if (r.leaveType === 'both') {
        note += ' 6+6 부모육아휴직제 상한은 부모 각각에게 적용되며, 두 번째 부모가 휴직을 시작하면 첫 번째 부모의 차액이 소급 정산됩니다.';
      }
    }
    if (r.useLeave && r.wage === 0) {
      note += ' 월 통상임금을 입력하면 육아휴직급여를 계산합니다.';
    }
    setText('famNote', note);

    /* 육아휴직 월별 표 */
    var tableWrap = el('famLeaveTableWrap');
    var tbody = el('famLeaveTbody');
    var tfoot = el('famLeaveTfoot');
    if (tableWrap && tbody && tfoot) {
      if (r.useLeave && r.leaveSchedule.length > 0) {
        tableWrap.style.display = '';
        tbody.innerHTML = '';
        for (var m = 1; m <= r.leaveSchedule.length; m++) {
          var tr = document.createElement('tr');
          var td1 = document.createElement('td');
          td1.textContent = m + '개월차';
          var td2 = document.createElement('td');
          td2.textContent = leaveRateLabel(m, r.leaveType);
          var td3 = document.createElement('td');
          td3.textContent = fmt(leaveCapOf(m, r.leaveType)) + '원';
          var td4 = document.createElement('td');
          td4.textContent = fmt(r.leaveSchedule[m - 1]) + '원';
          tr.appendChild(td1);
          tr.appendChild(td2);
          tr.appendChild(td3);
          tr.appendChild(td4);
          tbody.appendChild(tr);
        }
        tfoot.innerHTML = '';
        var ftr = document.createElement('tr');
        var f1 = document.createElement('td');
        f1.textContent = '합계 (' + r.months + '개월)';
        var f2 = document.createElement('td');
        f2.textContent = '월평균 ' + fmt(r.leaveMonthlyAvg) + '원';
        var f3 = document.createElement('td');
        f3.textContent = '';
        var f4 = document.createElement('td');
        f4.textContent = fmt(r.leaveTotal) + '원';
        ftr.appendChild(f1);
        ftr.appendChild(f2);
        ftr.appendChild(f3);
        ftr.appendChild(f4);
        tfoot.appendChild(ftr);
      } else {
        tableWrap.style.display = 'none';
      }
    }

    renderChecklist(r);
  }

  function initFamily() {
    var form = el('famForm');
    if (!form) { return; }
    renderChildRows();
    form.addEventListener('input', function (ev) {
      if (ev.target && ev.target.type === 'number') { return; } // 자녀 나이 입력은 자체 핸들러에서 처리
      renderFamily();
    });
    form.addEventListener('change', renderFamily);

    var addBtn = el('famAddChild');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        if (famAges.length >= FAM_MAX_CHILDREN) { return; }
        famAges.push(3);
        renderChildRows();
        renderFamily();
      });
    }
    var reset = el('famReset');
    if (reset) {
      reset.addEventListener('click', function () {
        famAges = [0];
        renderChildRows();
        if (el('famCare')) { el('famCare').value = 'home'; }
        if (el('famUseLeave')) { el('famUseLeave').checked = false; }
        if (el('famWage')) { el('famWage').value = ''; }
        if (el('famMonths')) { el('famMonths').value = '6'; }
        if (el('famLeaveType')) { el('famLeaveType').value = 'normal'; }
        renderFamily();
      });
    }
    renderFamily();
  }

  /* =========================================================
   * 계산기 04 · 퇴직금 · 퇴직소득세 · IRP 연금수령 비교
   * ========================================================= */

  function renderSeverance() {
    var r = Core.calcSeverance({
      wages3m: readWon('sevWages3m'),
      days3m: readWon('sevDays3m'),
      serviceDays: readWon('sevServiceDays'),
      monthlyOrdinaryWage: readWon('sevOrdinary'),
      irpTier: el('sevIrp') ? el('sevIrp').value : 't1'
    });

    /* 대표 숫자: 법정 퇴직금 */
    setText('sevSeverance', fmt(r.severance));
    var basisLabel = r.basis === 'ordinary'
      ? '통상임금 하한 적용 — 1일 통상임금 ' + won(r.ordinaryDaily) + ' > 1일 평균임금 ' + won(r.avgDaily)
      : (r.basis === 'average' ? '1일 평균임금 적용 — 통상임금 ' + won(r.ordinaryDaily) + '보다 큼' : '1일 평균임금 적용 — 통상임금 미입력');
    setText('sevSeveranceSub', '1일 ' + fmt(r.appliedDaily) + '원 × 30일 × ' + fmt(r.serviceDays) + '일 ÷ 365 · ' + basisLabel +
      (r.eligible ? '' : ' · 계속근로 1년 미만은 법정 퇴직금 지급 대상이 아닙니다'));

    /* 퇴직소득세 · 세후 */
    setText('sevTax', won(r.totalTax));
    setText('sevTaxSub', '소득세 ' + won(r.incomeTax) + ' + 지방소득세 ' + won(r.localTax));
    setText('sevAfterTax', won(r.afterTax));

    /* 타일 */
    setText('sevAvgDaily', won(r.avgDaily));
    setText('sevAvgDailySub', '3개월 임금총액 ÷ ' + fmt(r.days3m) + '일');
    setText('sevOrdinaryDaily', r.monthlyOrdinaryWage > 0 ? won(r.ordinaryDaily) : '—');
    setText('sevOrdinarySub', r.monthlyOrdinaryWage > 0
      ? '월 통상임금 ' + won(r.monthlyOrdinaryWage) + ' ÷ 209 × 8'
      : '월 통상임금을 입력하면 하한과 비교합니다');
    setText('sevYears', r.serviceYears + '년');
    setText('sevYearsSub', '재직 ' + fmt(r.serviceDays) + '일 · 1년 미만 올림');
    setText('sevConverted', won(r.converted));
    setText('sevConvertedSub', '(퇴직금 − 근속연수공제) × 12 ÷ ' + r.serviceYears + '년');

    /* 실효세율 미터 */
    setMeter('sevMeterFill', 'sevMeterText', r.effectiveRate * 100, r.effectiveRate >= 0.10 ? 'warn' : '');
    setText('sevMeterText', (r.effectiveRate * 100).toFixed(2) + '%');

    /* 계산 요약 */
    setText('sevS1', won(r.serviceDeduction) + ' (' + r.serviceYears + '년)');
    setText('sevS2', won(r.converted));
    setText('sevS3', won(r.convertedDeduction));
    var s4 = el('sevS4');
    if (s4) {
      s4.innerHTML = won(r.taxBase) + ' × 기본세율 = ' + won(r.convertedTax) +
        '<small>환산산출세액 × ' + r.serviceYears + '년 ÷ 12 = ' + won(r.incomeTax) + '</small>';
    }
    setText('sevS5', won(r.incomeTax) + ' + ' + won(r.localTax) + ' = ' + won(r.totalTax));
    setText('sevS6', won(r.taxFreeSeverance));

    /* IRP 연금수령 비교 */
    var p = r.irpPicked;
    setText('sevNowBig', won(r.totalTax));
    setText('sevNowSub', '퇴직소득세 100% · 세후 ' + won(r.afterTax));
    setText('sevIrpBig', won(p.tax));
    setText('sevIrpSub', p.label + ' · 퇴직소득세의 ' + Math.round(p.payRate * 100) + '%만 부과 · 세후 ' + won(p.afterTax));
    setText('sevIrpSaved', won(p.saved));
    var boxNow = el('sevBoxNow');
    var boxIrp = el('sevBoxIrp');
    if (boxNow) { boxNow.classList.toggle('is-best', p.saved <= 0); }
    if (boxIrp) { boxIrp.classList.toggle('is-best', p.saved > 0); }

    var cmp;
    if (r.severance <= 0) {
      cmp = '퇴직 전 3개월 임금총액과 재직일수를 입력하면 퇴직금과 퇴직소득세를 계산합니다.';
    } else if (r.totalTax <= 0) {
      cmp = '이 퇴직금은 근속연수공제·환산급여공제 안에 들어 퇴직소득세가 0원입니다. IRP로 옮겨도 추가 절세 효과는 없습니다.';
    } else if (p.saved > 0) {
      cmp = '퇴직금을 IRP로 받아 연금으로 분할 수령하면 퇴직소득세가 과세이연되고, ' + p.label + '에는 퇴직소득세의 ' +
        Math.round(p.payRate * 100) + '%만 부과되어 일시금보다 ' + won(p.saved) + '(' + Math.round(p.cutRate * 100) + '%) 아낍니다.';
    } else {
      cmp = '이 경우 연금수령의 절세액이 없습니다.';
    }
    setText('sevCompareSummary', cmp);

    /* 동적 안내 */
    var note;
    if (r.severance <= 0) {
      note = '퇴직 전 3개월 임금 총액과 재직일수를 입력하면 법정 퇴직금과 예상 퇴직소득세를 계산합니다.';
    } else if (!r.eligible) {
      note = '계속근로기간이 1년 미만(또는 4주 평균 주 소정근로시간 15시간 미만)이면 법정 퇴직금 지급 대상이 아닙니다. 참고용으로 계산만 표시합니다.';
    } else if (r.totalTax <= 0) {
      note = '퇴직금 ' + won(r.severance) + '은 근속연수공제 ' + won(r.serviceDeduction) + '과 환산급여공제 안에 들어 퇴직소득세가 0원입니다. 세금이 0원이 되는 퇴직금 한도는 약 ' + won(r.taxFreeSeverance) + '입니다.';
    } else {
      note = '퇴직소득세는 퇴직금을 근속연수로 나눠 한 해 치(환산급여)로 바꾼 뒤 기본세율을 적용하고 다시 근속연수만큼 되돌리는 방식이라, 같은 금액이라도 오래 근무할수록 세금이 크게 줄어듭니다.';
      if (r.basis === 'ordinary') {
        note += ' 이 경우 1일 통상임금(' + won(r.ordinaryDaily) + ')이 1일 평균임금(' + won(r.avgDaily) + ')보다 커서 통상임금을 평균임금으로 보고 계산했습니다(근로기준법 §2②).';
      }
      note += ' IRP·연금계좌로 옮겨 만 55세 이후 연금수령 요건(연금수령 한도 이내)을 갖춰 받으면 퇴직소득세가 인출 시점까지 과세이연되고, 실제 수령연차 1~10년차 70%, 11~20년차 60%, 21년차~ 50%만 부과됩니다(2026.1.1 연금수령분부터).';
    }
    setText('sevNote', note);
  }

  function initSeverance() {
    var form = el('sevForm');
    if (!form) { return; }
    form.addEventListener('input', renderSeverance);
    form.addEventListener('change', renderSeverance);
    var reset = el('sevReset');
    if (reset) {
      reset.addEventListener('click', function () {
        ['sevWages3m', 'sevDays3m', 'sevServiceDays', 'sevOrdinary'].forEach(function (id) {
          if (el(id)) { el(id).value = ''; }
        });
        renderSeverance();
      });
    }
    renderSeverance();
  }

  /* =========================================================
   * 계산기 05 · 실업급여(구직급여)
   * ========================================================= */

  function syncUnemploymentYearUI(year) {
    var wrap = el('uneReformWrap');
    if (!wrap) { return; }
    var is2027 = year === 2027;
    wrap.style.display = is2027 ? '' : 'none';
    var chk = el('uneReform');
    if (chk && !is2027) { chk.checked = false; }
    setText('uneYearHint', is2027
      ? '2027년 이직자: 최저임금 10,700원(고시 제2026-60호) → 8시간 하한 68,480원. 상한은 현행 시행령 68,100원(하한보다 낮아 하한 우선), 최저임금 연동 개정안(70,568원)은 2026.9.22 입법예고 후 공포 전입니다.'
      : '2026년 이직자: 최저임금 10,320원 → 8시간 하한 66,048원, 상한 68,100원(기초일액 상한 113,500원 × 60%, 2026.1.1 이후 이직자).');
  }

  function renderUnemployment() {
    var year = parseInt(el('uneYear').value, 10) || 2026;
    syncUnemploymentYearUI(year);

    var r = Core.calcUnemployment({
      year: year,
      monthlyWage: readWon('uneWage'),
      dailyHours: parseInt(el('uneHours').value, 10) || 8,
      age: el('uneAge').value,
      disabled: el('uneDisabled').checked,
      insuredYears: el('uneInsured').value,
      applyReform2027: el('uneReform') ? el('uneReform').checked : false
    });

    setText('uneDaily', fmt(r.dailyBenefit));
    var appliedText = r.applied === 'floor'
      ? '하한액 적용 — 60% 환산액 ' + won(r.sixty) + '이 더 낮습니다'
      : (r.applied === 'cap' ? '상한액 적용 — 기초일액 상한 ' + won(r.baseCap) + ' 기준' : '기초일액의 60% 적용');
    setText('uneDailySub', '1일 구직급여액 · ' + appliedText);

    setText('uneDays', r.days + '일');
    setText('uneTotal', won(r.total));

    /* 타일 */
    setText('uneBase', won(r.baseDaily));
    setText('uneBaseSub', '월 평균임금 ÷ 30 · 상한 ' + won(r.baseCap));
    setText('uneSixty', won(r.sixty));
    setText('uneSixtySub', '기초일액 ' + won(r.cappedBase) + ' × 60%');
    setText('uneFloor', won(r.floorDaily));
    setText('uneFloorSub', '최저임금 ' + fmt(r.minWage) + '원 × ' + r.hours + '시간 × 80%');
    setText('uneCap', won(r.capDaily));
    setText('uneCapSub', r.year === 2027
      ? (r.applyReform ? '2027 개정안 — 최저임금 × 8h × 1.374 × 60%' : '2027 현행 시행령 — 113,500원 × 60%')
      : '기초일액 상한 113,500원 × 60%');

    /* 상한 대비 비율 미터 */
    var pct = r.capDaily > 0 ? (r.dailyBenefit / r.capDaily) * 100 : 0;
    setMeter('uneMeterFill', 'uneMeterText', pct, r.applied === 'cap' ? 'full' : '');
    setText('uneMeterLabel', '1일 구직급여액 ÷ 상한액 (' + won(r.capDaily) + ')');

    /* 요약 */
    setText('uneS1', won(r.baseDaily) + ' (월 평균임금 ÷ 30)');
    setText('uneS2', won(r.sixty));
    setText('uneS3', won(r.floorDaily) + ' (최저임금 ' + fmt(r.minWage) + '원 × ' + r.hours + 'h × 80%)');
    setText('uneS4', won(r.capDaily) + (r.year === 2027 && !r.applyReform ? ' (현행) · ' + won(70568) + ' (개정안)' : ''));
    setText('uneS5', r.days + '일 — ' + (r.senior ? '만 50세 이상·장애인' : '만 50세 미만') + ' · 피보험기간 ' + r.tierLabel);
    setText('uneS6', won(r.dailyBenefit) + ' × ' + r.days + '일 = ' + won(r.total));
    setText('uneMonth', won(r.monthly));
    setText('unePeriod', '약 ' + (r.days / 30).toFixed(1) + '개월 (30일 기준)');

    /* 동적 안내 */
    var note;
    if (r.monthlyWage <= 0) {
      note = '퇴직 전 3개월 월 평균임금을 입력하면 1일 구직급여액과 총 예상 수령액을 계산합니다.';
    } else if (r.applied === 'floor') {
      note = '내 평균임금 기준 60% 환산액(' + won(r.sixty) + ')이 최저구직급여일액보다 낮아 하한액 ' + won(r.floorDaily) + '을 받습니다. ' + r.days + '일 기준 총 ' + won(r.total) + '입니다.';
    } else if (r.applied === 'cap') {
      note = '평균임금이 높아 상한액 ' + won(r.capDaily) + '이 적용됩니다. 상한은 이직일이 속한 해의 시행령에 따라 달라집니다.';
    } else {
      note = '기초일액 ' + won(r.baseDaily) + '의 60%인 ' + won(r.dailyBenefit) + '이 1일 구직급여액입니다. 하한 ' + won(r.floorDaily) + '~상한 ' + won(r.capDaily) + ' 사이에서 결정됩니다.';
    }
    note += ' 수급자격 인정 후 7일의 대기기간이 있고 구직급여는 실업인정(보통 4주) 단위로 지급됩니다. 소정급여일수는 이직 당시 만 나이와 고용보험 피보험기간(피보험단위기간 180일 이상)으로 정해집니다.';
    if (r.year === 2027 && !r.applyReform) {
      note += ' 2027년은 현행 시행령상 상한 68,100원이 하한 68,480원보다 낮아, 고용보험법 §46②에 따라 하한액이 우선 적용됩니다. 최저임금 연동 개정안(상한 70,568원)이 공포되면 상한이 하한보다 높아집니다.';
    }
    if (r.year === 2027 && r.applyReform) {
      note += ' 2027년 상한 70,568원은 2026.9.22 입법예고된 고용보험법 시행령 개정안(최저임금 × 8시간 × 1.374 × 60%) 기준입니다. 공포 전이므로 확정 금액은 고용24에서 확인하세요.';
    }
    if (r.year === 2027) {
      note += ' 실업급여 주 6일 지급(총액·총일수 유지) 법안은 국회 심사 중(2026.12 기준 본회의 표결 전)으로, 현재는 주 7일 기준입니다.';
    }
    setText('uneNote', note);
  }

  function initUnemployment() {
    var form = el('uneForm');
    if (!form) { return; }
    form.addEventListener('input', renderUnemployment);
    form.addEventListener('change', renderUnemployment);
    var reset = el('uneReset');
    if (reset) {
      reset.addEventListener('click', function () {
        if (el('uneWage')) { el('uneWage').value = ''; }
        if (el('uneHours')) { el('uneHours').value = '8'; }
        if (el('uneAge')) { el('uneAge').value = 'under50'; }
        if (el('uneDisabled')) { el('uneDisabled').checked = false; }
        if (el('uneInsured')) { el('uneInsured').value = '3to5'; }
        if (el('uneReform')) { el('uneReform').checked = false; }
        renderUnemployment();
      });
    }
    renderUnemployment();
  }

  /* =========================================================
   * 계산기 06 · 건강보험 피부양자 · 지역가입자 · 임의계속가입
   * ========================================================= */

  function renderHealth() {
    var r = Core.calcHealth({
      year: parseInt(el('hiYear').value, 10) || 2026,
      annualIncome: readWon('hiIncome'),
      incomeKind: el('hiIncomeKind').value,
      propertyBase: readWon('hiProperty'),
      businessRegistered: el('hiBusiness').checked,
      monthlyPay: readWon('hiMonthlyPay')
    });

    /* 피부양자 판정 */
    var depEl = el('hiDependent');
    depEl.classList.remove('is-good', 'is-bad');
    if (r.dependent) {
      depEl.textContent = '피부양자 가능';
      depEl.classList.add('is-good');
      setText('hiDependentSub', '소득·재산 요건을 모두 충족합니다 — 직장가입자인 가족의 피부양자로 등재되어 보험료를 내지 않습니다(부양요건·기혼자는 부부 모두 요건 충족 필요).');
    } else {
      depEl.textContent = '피부양자 탈락';
      depEl.classList.add('is-bad');
      var why = [];
      for (var i = 0; i < r.reasons.length; i++) {
        var code = r.reasons[i];
        if (code === 'business') { why.push('사업자등록(사업소득) 있음'); }
        if (code === 'income') { why.push('합산 연소득 ' + won(r.income) + ' > 2,000만원'); }
        if (code === 'property') { why.push('재산세 과세표준 ' + won(r.propertyBase) + ' > 9억원'); }
        if (code === 'propertyIncome') { why.push('재산세 과세표준 5.4억 초과 + 연소득 ' + won(r.income) + ' > 1,000만원'); }
      }
      setText('hiDependentSub', '탈락 사유: ' + why.join(' / ') + ' → 지역가입자로 전환되어 보험료를 냅니다.');
    }
    setText('hiYearHint', r.year === 2027
      ? '2027년: 건강보험료율 7.19% 동결 · 장기요양보험료율 0.9994%(건보료 대비 13.90%) · 재산 점수당 211.5원(동결).'
      : '2026년: 건강보험료율 7.19%(본인 3.595%) · 장기요양보험료율 0.9448%(건보료 대비 13.14%) · 재산 점수당 211.5원.');

    /* 월 보험료 비교 */
    setText('hiRegionMonthly', won(r.regionMonthly));
    setText('hiVoluntaryMonthly', won(r.voluntaryMonthly));

    /* 3년 비교 박스 */
    setText('hiRegion36', won(r.regionTotal36));
    setText('hiRegion36Sub', '월 ' + won(r.regionMonthly) + ' × 36개월');
    setText('hiVoluntary36', won(r.voluntaryTotal36));
    setText('hiVoluntary36Sub', '월 ' + won(r.voluntaryMonthly) + ' × 36개월');
    var boxR = el('hiBoxRegion');
    var boxV = el('hiBoxVoluntary');
    if (boxR) { boxR.classList.toggle('is-best', r.better === 'region'); }
    if (boxV) { boxV.classList.toggle('is-best', r.better === 'voluntary'); }

    var cmp;
    if (r.monthlyPay <= 0 && r.regionMonthly <= 0) {
      cmp = '합산 연소득·재산세 과세표준·퇴직 전 월 보수를 입력하면 지역가입자 보험료와 임의계속가입 보험료를 비교합니다.';
    } else if (r.savingMonthly > 0) {
      cmp = '임의계속가입이 유리합니다 — 지역가입자보다 월 ' + won(r.savingMonthly) + ', 36개월 동안 ' + won(r.saving3y) + ' 적습니다(지역보험료가 그대로 이어진다고 가정).';
    } else if (r.savingMonthly < 0) {
      cmp = '지역가입자가 유리합니다 — 임의계속가입보다 월 ' + won(-r.savingMonthly) + ' 적습니다(' + won(r.regionMonthly) + ' vs ' + won(r.voluntaryMonthly) + ').';
    } else {
      cmp = '두 보험료가 같습니다.';
    }
    setText('hiCompareSummary', cmp);

    /* 타일 */
    setText('hiIncomeP', won(r.incomePremium));
    setText('hiIncomePSub', '소득월액 ' + won(r.incomeMonthly) + ' × ' + (r.rate * 100).toFixed(2) + '%' + (r.incomeKind === 'earned' ? ' (근로·연금 50% 평가)' : ' (사업·기타 100%)'));
    setText('hiPropertyP', won(r.propertyPremium));
    setText('hiPropertyPSub', r.propertyPoints > 0
      ? (r.propertyGrade + '등급 ' + r.propertyPoints + '점 × ' + r.pointValue + '원 · 과표−1억 ' + won(r.propertyDeducted))
      : '재산 과세표준 1억원 이하 — 점수 0');
    setText('hiHealthP', won(r.healthPremium));
    setText('hiHealthPSub', '소득보험료 + 재산보험료 (하한 20,160원~상한 적용)');
    setText('hiLtcP', won(r.ltcPremium));
    setText('hiLtcPSub', '건강보험료 × ' + (r.ltcOnHealth * 100).toFixed(2) + '% (' + r.year + '년)');

    /* 비율 미터: 임의계속 / 지역 */
    var ratioPct = r.regionMonthly > 0 ? (r.voluntaryMonthly / r.regionMonthly) * 100 : 0;
    setMeter('hiMeterFill', 'hiMeterText', ratioPct, ratioPct <= 100 ? 'full' : 'warn');
    setText('hiMeterLabel', '임의계속가입 보험료 ÷ 지역가입자 보험료');

    /* 요약 */
    setText('hiS1', '건강보험료율 ' + (r.rate * 100).toFixed(2) + '% (본인 3.595%) · 장기요양 ' + (r.ltcRate * 100).toFixed(4) + '%');
    setText('hiS2', won(r.incomePremium));
    setText('hiS3', won(r.propertyPremium));
    setText('hiS4', won(r.healthPremium));
    setText('hiS5', won(r.ltcPremium));
    setText('hiS6', won(r.regionMonthly) + ' (건강보험료 + 장기요양보험료)');
    setText('hiS7', won(r.voluntaryMonthly) + ' = ' + won(r.voluntaryHealth) + ' + ' + won(r.voluntaryLtc));

    /* 안내 */
    var note;
    if (r.dependent) {
      note = '현재 입력한 소득·재산 기준으로는 피부양자 요건을 충족합니다. 다만 직장가입자와의 부양요건(배우자·직계존비속 등)을 갖춰야 하고, 기혼자는 부부 모두 소득·재산 요건을 충족해야 합니다. 자격이 변동되면 자격 변동일부터 90일 이내 신고하세요.';
    } else {
      note = '피부양자에서 탈락하면 지역가입자로 전환됩니다. 지역가입자 보험료는 세대 단위로 세대원의 소득·재산을 합산해 고지되므로, 같은 세대에 소득·재산이 있는 가족이 있으면 실제 금액은 더 커질 수 있습니다.';
    }
    note += ' 임의계속가입은 퇴직 전 18개월 동안 직장가입자 자격이 통산 1년 이상인 사람이 최초 지역보험료 납부기한부터 2개월 이내에 신청할 수 있고, 퇴직한 다음 날부터 최장 36개월까지 최근 12개월 평균 보수월액 × 보험료율 × 50%(경감) + 장기요양보험료를 냅니다.';
    if (r.incomeKind === 'earned') {
      note += ' 근로·연금소득은 지역가입자 소득보험료 산정 시 50%만 반영됩니다.';
    }
    if (r.year === 2027) {
      note += ' 2027년 보험료 하한·상한(20,160원·4,591,740원)은 2026년 고시 금액을 준용해 계산했습니다 — 2027년 고시로 확인하세요.';
    }
    setText('hiNote', note);
  }

  function initHealth() {
    var form = el('hiForm');
    if (!form) { return; }
    form.addEventListener('input', renderHealth);
    form.addEventListener('change', renderHealth);
    var reset = el('hiReset');
    if (reset) {
      reset.addEventListener('click', function () {
        ['hiIncome', 'hiProperty', 'hiMonthlyPay'].forEach(function (id) {
          if (el(id)) { el(id).value = ''; }
        });
        if (el('hiIncomeKind')) { el('hiIncomeKind').value = 'business'; }
        if (el('hiBusiness')) { el('hiBusiness').checked = false; }
        renderHealth();
      });
    }
    renderHealth();
  }

  /* ---------- 시작 ---------- */

  function init() {
    initTheme();
    initTabs();
    initWonInputs();
    initOverseas();
    initCard();
    initFamily();
    initSeverance();
    initUnemployment();
    initHealth();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
