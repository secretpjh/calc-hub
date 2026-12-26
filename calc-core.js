/*!
 * 계산허브(CalcHub) — calc-core.js
 * 세 가지 계산기의 순수 계산 로직 (DOM 없음, 브라우저 + 테스트 공용, ES5)
 *
 * 기준일: 2026-12-26
 *  - 해외주식 양도소득세: 소득세법 §94·§102·§103·§104·§110, 지방세법 §103조의3
 *  - 연말정산 신용카드 소득공제: 조세특례제한법 §126조의2 (2025.12.23 개정 → 2026.1.1 사용분,
 *    2026.12.22 공포 법률 제22152호 → 2027.1.1 사용분)
 *  - 부모급여·아동수당·육아휴직급여·자녀세액공제: 보건복지부 2026 안내, 고용보험법 시행령 §95·§95의3,
 *    소득세법 §59조의2 (2026.4.21 개정 법률 제21548호)
 *
 * 모든 입력값은 브라우저 안에서만 계산되며 외부로 전송·저장되지 않습니다.
 */
(function (root) {
  'use strict';

  /* ---------- 공통 유틸 ---------- */

  function toNum(v) {
    if (v === null || v === undefined || v === '') { return 0; }
    if (typeof v === 'number') { return isFinite(v) ? v : 0; }
    var s = String(v).replace(/,/g, '').replace(/[^0-9.\-]/g, '');
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  function cloneWith(o, patch) {
    var r = {}, k;
    for (k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) { r[k] = o[k]; } }
    for (k in patch) { if (Object.prototype.hasOwnProperty.call(patch, k)) { r[k] = patch[k]; } }
    return r;
  }

  /* =========================================================
   * 1. 해외주식 양도소득세 — 250만원 공제 · 손익통산
   * ========================================================= */

  var OVERSEAS = {
    basicDeduction: 2500000,   // 소득세법 §103: 국내·국외 주식 합산 연 250만원
    incomeTaxRate: 0.20,       // 소득세법 §104①12: 국외주식 20% (중소기업 주식 10%)
    localTaxRate: 0.02,        // 지방세법 §103조의3: 개인지방소득세 2%
    combinedRate: 0.22
  };

  /* 과세연도별 확정신고·납부 기한 안내 (소득세법 §110, 지방세법 §103조의7) */
  var OVERSEAS_DEADLINES = {
    2026: {
      taxYear: 2026,
      filing: '2027년 5월 1일 ~ 5월 31일 (월)',
      local: '2027년 7월 31일(토) → 8월 2일(월)까지',
      yearEndNote: '미국 현지 2026년 12월 29일(화) 체결분까지 2026년 양도(국내 결제일 12월 31일). 현지 12월 30일(수) 체결분은 국내 결제일이 2027년 1월 4일(월)이라 2027년 양도분입니다.'
    },
    2027: {
      taxYear: 2027,
      filing: '2028년 5월 1일 ~ 5월 31일 (수)',
      local: '2028년 7월 31일(월)까지',
      yearEndNote: '미국 주식은 체결일이 아니라 국내 결제일 기준입니다. 2027년 12월 마지막 거래일의 결제일이 2028년으로 넘어가지 않는지 증권사 연말 마감 공지를 확인하세요.'
    }
  };

  function calcOverseas(input) {
    input = input || {};
    var gain = Math.max(0, toNum(input.gain));            // 확정 수익(이익 실현 합계)
    var loss = Math.max(0, toNum(input.loss));            // 확정 손실(손실 실현 합계, 양수)
    var extraGain = Math.max(0, toNum(input.extraGain));  // 추가 매도 예정 수익
    var extraLoss = Math.max(0, toNum(input.extraLoss));  // 추가 매도 예정 손실(양수)
    var usedDeduction = clamp(toNum(input.usedDeduction), 0, OVERSEAS.basicDeduction);
    var remainingDeduction = OVERSEAS.basicDeduction - usedDeduction;

    function compute(net) {
      var taxable = Math.max(0, net - remainingDeduction);
      var incomeTax = Math.round(taxable * OVERSEAS.incomeTaxRate);
      var localTax = Math.round(taxable * OVERSEAS.localTaxRate);
      return {
        net: net,
        base: taxable,
        incomeTax: incomeTax,
        localTax: localTax,
        tax: incomeTax + localTax
      };
    }

    var now = compute(gain - loss);
    var after = compute(gain + extraGain - loss - extraLoss);

    var deductionUsedNow = Math.min(remainingDeduction, Math.max(0, now.net));
    var deductionUsedAfter = Math.min(remainingDeduction, Math.max(0, after.net));

    return {
      gain: gain,
      loss: loss,
      extraGain: extraGain,
      extraLoss: extraLoss,
      usedDeduction: usedDeduction,
      remainingDeduction: remainingDeduction,

      netNow: now.net,
      baseNow: now.base,
      incomeTaxNow: now.incomeTax,
      localTaxNow: now.localTax,
      taxNow: now.tax,

      netAfter: after.net,
      baseAfter: after.base,
      incomeTaxAfter: after.incomeTax,
      localTaxAfter: after.localTax,
      taxAfter: after.tax,

      /* 양수 = 절세, 음수 = 추가 세금, 0 = 변화 없음 */
      taxSaved: now.tax - after.tax,
      taxDiff: after.tax - now.tax,

      deductionUsedNow: deductionUsedNow,
      deductionUsedAfter: deductionUsedAfter,
      deductionUseRate: remainingDeduction > 0 ? deductionUsedNow / remainingDeduction : 1,
      /* 기본공제를 다 쓰고도 면세가 되는 차익 한도 (현재 기준) */
      freeRoomNow: Math.max(0, remainingDeduction - Math.max(0, now.net)),
      isLossNow: now.net < 0,
      isLossAfter: after.net < 0
    };
  }

  /* =========================================================
   * 2. 연말정산 신용·체크카드 소득공제 (2026 / 2027 귀속)
   * ========================================================= */

  var CARD_RULES = {
    /* 2026년 1월 1일 이후 사용분 (조특법 §126의2, 2025.12.23 개정) */
    2026: {
      basicLimits: { under: [3000000, 3500000, 4000000], over: [2500000, 2750000, 3000000] },
      addLimit: { under: 3000000, over: 2000000 },
      transitSpecial: true,       // 대중교통 40% 우대공제 유지
      cultureAllEarners: false    // 문화체육 30%는 총급여 7천만원 이하만
    },
    /* 2027년 1월 1일 이후 사용분 (조특법 §126의2, 2026.12.22 공포 법률 제22152호) */
    2027: {
      basicLimits: { under: [3000000, 3500000, 4000000], over: [2500000, 2750000, 3000000] },
      addLimit: { under: 2000000, over: 1000000 },
      transitSpecial: false,      // 대중교통 40% 우대 폐지 → 결제수단 공제율 적용
      cultureAllEarners: true     // 문화체육 30% 총급여 요건 폐지
    }
  };

  var CARD_RATES = { credit: 0.15, debit: 0.30, culture: 0.30, market: 0.40, transit: 0.40 };
  var SALARY_SPLIT = 70000000; // 총급여 7천만원 기준

  function calcCard(input) {
    input = input || {};
    var year = input.year === 2027 || toNum(input.year) === 2027 ? 2027 : 2026;
    var rules = CARD_RULES[year];

    var salary = Math.max(0, toNum(input.salary));
    var credit = Math.max(0, toNum(input.credit));
    var debit = Math.max(0, toNum(input.debit));
    var market = Math.max(0, toNum(input.market));
    var transitIn = Math.max(0, toNum(input.transit));
    var cultureIn = Math.max(0, toNum(input.culture));
    var kids = clamp(Math.floor(toNum(input.kids)), 0, 2);
    var taxRate = clamp(toNum(input.taxRate), 0, 0.45);

    var over70 = salary > SALARY_SPLIT;
    var basicBox = over70 ? rules.basicLimits.over : rules.basicLimits.under;
    var basicLimit = basicBox[kids];
    var addLimit = over70 ? rules.addLimit.over : rules.addLimit.under;
    var threshold = Math.floor(salary * 0.25); // 최저사용금액 = 총급여의 25%

    /* 2027년 귀속: 대중교통은 별도 우대 없음(신용/체크 사용액에 합산 입력) → 별도 항목은 0으로 둔다 */
    var transit = rules.transitSpecial ? transitIn : 0;
    /* 2026년 귀속: 총급여 7천만원 초과자는 문화체육 별도 30% 공제 없음 */
    var cultureEligible = rules.cultureAllEarners ? true : !over70;
    var culture = cultureEligible ? cultureIn : 0;

    var totalSpend = credit + debit + market + transit + culture;
    var met = totalSpend > threshold;

    var gross = 0;
    if (met) {
      /* 최저사용금액은 공제율이 낮은 신용카드 → 체크·현금·문화 → 전통시장·대중교통 순으로 차감 (조특법 §126조의2②6호) */
      var subtracted;
      if (threshold <= credit) {
        subtracted = threshold * CARD_RATES.credit;
      } else if (threshold <= credit + debit + culture) {
        subtracted = credit * CARD_RATES.credit + (threshold - credit) * CARD_RATES.debit;
      } else {
        subtracted = credit * CARD_RATES.credit
          + (debit + culture) * CARD_RATES.debit
          + (threshold - credit - debit - culture) * CARD_RATES.market;
      }
      gross = credit * CARD_RATES.credit
        + debit * CARD_RATES.debit
        + culture * CARD_RATES.culture
        + market * CARD_RATES.market
        + transit * CARD_RATES.transit
        - subtracted;
      if (gross < 0) { gross = 0; }
    }
    gross = Math.round(gross);

    var basic = Math.min(gross, basicLimit);
    var excess = Math.max(0, gross - basicLimit);
    var addEligible = Math.round(market * CARD_RATES.market + transit * CARD_RATES.transit + culture * CARD_RATES.culture);
    var additional = Math.min(excess, addEligible, addLimit);
    var totalDeduction = basic + additional;

    var incomeTaxSaved = Math.round(totalDeduction * taxRate);
    var localTaxSaved = Math.round(incomeTaxSaved * 0.1);
    var taxSaved = incomeTaxSaved + localTaxSaved;

    return {
      year: year,
      salary: salary,
      credit: credit,
      debit: debit,
      market: market,
      transit: transit,
      transitIn: transitIn,
      culture: culture,
      cultureIn: cultureIn,
      kids: kids,
      taxRate: taxRate,

      over70: over70,
      threshold: threshold,
      totalSpend: totalSpend,
      met: met,
      thresholdShort: Math.max(0, threshold - totalSpend),

      basicLimit: basicLimit,
      addLimit: addLimit,
      cultureEligible: cultureEligible,
      transitSpecial: rules.transitSpecial,

      gross: gross,
      basic: basic,
      excess: excess,
      addEligible: addEligible,
      additional: additional,
      totalDeduction: totalDeduction,
      cutOff: Math.max(0, gross - totalDeduction),

      basicRemaining: Math.max(0, basicLimit - basic),
      addRemaining: Math.max(0, addLimit - additional),

      incomeTaxSaved: incomeTaxSaved,
      localTaxSaved: localTaxSaved,
      taxSaved: taxSaved,
      effectiveRate: totalSpend > 0 ? totalDeduction / totalSpend : 0
    };
  }

  /* "연말까지 더 쓸 금액"을 신용카드로 쓸 때 vs 체크카드로 쓸 때 비교 */
  function calcCardExtra(input, extraAmount) {
    input = input || {};
    var extra = Math.max(0, toNum(extraAmount));
    var base = calcCard(input);
    var asCredit = calcCard(cloneWith(input, { credit: Math.max(0, toNum(input.credit)) + extra }));
    var asDebit = calcCard(cloneWith(input, { debit: Math.max(0, toNum(input.debit)) + extra }));
    return {
      extra: extra,
      base: base,
      asCredit: asCredit,
      asDebit: asDebit,
      dedDiff: asDebit.totalDeduction - asCredit.totalDeduction,
      taxDiff: asDebit.taxSaved - asCredit.taxSaved
    };
  }

  /* =========================================================
   * 3. 부모급여 · 아동수당 · 육아휴직급여 · 자녀세액공제
   * ========================================================= */

  var FAMILY = {
    /* 부모급여 (2026년, 만 2세 미만) — 가정양육은 현금 전액 */
    parentBenefitHome: [1000000, 500000],                 // 0세, 1세
    /* 어린이집 이용: 영유아 보육료 바우처 + 차액 현금 (0세 58.4만 + 41.6만 / 1세 51.5만 + 0) */
    daycareVoucher: [584000, 515000],
    daycareCash: [416000, 0],
    /* 아동수당: 2026년 9세 미만, 2027년 10세 미만 — 월 10만원(수도권 기준) */
    childAllowance: 100000,
    childAllowanceUnderAge: { 2026: 9, 2027: 10 },
    /* 가정양육수당: 24~86개월(2~6세) 월 10만원, 가정양육 시 */
    homeCareAllowance: 100000,
    homeCareMinAge: 2,
    homeCareMaxAge: 6,
    /* 육아휴직급여 (고용보험법 시행령 §95, 2025.1.1 이후 사용분) */
    leaveFloor: 700000,
    leaveCap: [2500000, 2500000, 2500000, 2000000, 2000000, 2000000],
    leaveCapLong: 1600000,
    leaveLongRate: 0.80,
    /* 6+6 부모육아휴직제 (같은 자녀, 생후 18개월 이내 개시, 부모 모두 사용 — 각자의 첫 6개월) */
    bothCap: [2500000, 2500000, 3000000, 3500000, 4000000, 4500000],
    singleCap: 3000000,
    /* 자녀세액공제 (소득세법 §59조의2, 2026.4.21 개정) — 실질 대상 연령(2017년생 예외 반영) */
    childCreditMinAge: { 2026: 10, 2027: 11, 2028: 12, 2029: 13, 2030: 13 },
    maxMonths: 18
  };

  /* 육아휴직 m개월째(1부터) 월 급여 — 본인 1인 기준 */
  function leaveMonthly(wage, month, leaveType) {
    if (wage <= 0) { return 0; }
    var rate, cap;
    if (leaveType === 'both' && month <= 6) {
      rate = 1;
      cap = FAMILY.bothCap[month - 1];
    } else if (leaveType === 'single' && month <= 3) {
      rate = 1;
      cap = FAMILY.singleCap;
    } else if (month <= 3) {
      rate = 1;
      cap = 2500000;
    } else if (month <= 6) {
      rate = 1;
      cap = 2000000;
    } else {
      rate = FAMILY.leaveLongRate;
      cap = FAMILY.leaveCapLong;
    }
    var amt = Math.round(wage * rate);
    if (amt > cap) { amt = cap; }
    if (amt < FAMILY.leaveFloor) { amt = FAMILY.leaveFloor; }
    return amt;
  }

  function calcFamily(input) {
    input = input || {};
    var year = toNum(input.year) === 2027 ? 2027 : 2026;
    var rawChildren = input.children || [];
    var children = [];
    var i;
    for (i = 0; i < rawChildren.length && i < 6; i++) {
      children.push(clamp(Math.floor(toNum(rawChildren[i])), 0, 18));
    }
    var care = input.care === 'daycare' ? 'daycare' : 'home';

    var parentCash = 0;
    var parentVoucher = 0;
    var childAllowance = 0;
    var homeAllowance = 0;
    var allowUnder = FAMILY.childAllowanceUnderAge[year];
    var counts = { under18: 0, under13: 0, under7: 0, under9: 0, under10: 0, age0or1: 0, total: children.length };

    for (i = 0; i < children.length; i++) {
      var age = children[i];
      if (age === 0 || age === 1) {
        counts.age0or1 += 1;
        if (care === 'home') {
          parentCash += FAMILY.parentBenefitHome[age];
        } else {
          parentVoucher += FAMILY.daycareVoucher[age];
          parentCash += FAMILY.daycareCash[age];
        }
      }
      if (age < allowUnder) { childAllowance += FAMILY.childAllowance; }
      if (care === 'home' && age >= FAMILY.homeCareMinAge && age <= FAMILY.homeCareMaxAge) {
        homeAllowance += FAMILY.homeCareAllowance;
      }
      if (age < 18) { counts.under18 += 1; }
      if (age <= 12) { counts.under13 += 1; }
      if (age <= 6) { counts.under7 += 1; }
      if (age < 9) { counts.under9 += 1; }
      if (age < 10) { counts.under10 += 1; }
    }

    var monthlyCash = parentCash + childAllowance + homeAllowance;
    var monthlyTotal = monthlyCash + parentVoucher;

    /* 자녀세액공제 */
    var creditMinAge = FAMILY.childCreditMinAge[year] || 13;
    var creditCount = 0;
    for (i = 0; i < children.length; i++) {
      if (children[i] >= creditMinAge) { creditCount += 1; }
    }
    var childTaxCredit = 0;
    if (creditCount === 1) { childTaxCredit = 250000; }
    else if (creditCount === 2) { childTaxCredit = 550000; }
    else if (creditCount >= 3) { childTaxCredit = 550000 + (creditCount - 2) * 400000; }

    /* 육아휴직급여 */
    var useLeave = !!input.useLeave;
    var wage = Math.max(0, toNum(input.wage));
    var months = clamp(Math.floor(toNum(input.months)), 1, FAMILY.maxMonths);
    var leaveType = input.leaveType === 'both' || input.leaveType === 'single' ? input.leaveType : 'normal';
    var schedule = [];
    var leaveTotal = 0;
    if (useLeave) {
      for (i = 1; i <= months; i++) {
        var amt = leaveMonthly(wage, i, leaveType);
        schedule.push(amt);
        leaveTotal += amt;
      }
    }

    return {
      year: year,
      children: children,
      care: care,
      childCount: children.length,

      parentCash: parentCash,
      parentVoucher: parentVoucher,
      childAllowance: childAllowance,
      homeAllowance: homeAllowance,
      monthlyCash: monthlyCash,
      monthlyTotal: monthlyTotal,
      annualCash: monthlyCash * 12,
      annualTotal: monthlyTotal * 12,

      creditMinAge: creditMinAge,
      childCreditCount: creditCount,
      childTaxCredit: childTaxCredit,

      useLeave: useLeave,
      wage: wage,
      months: months,
      leaveType: leaveType,
      leaveSchedule: schedule,
      leaveTotal: leaveTotal,
      leaveMonthlyAvg: months > 0 ? Math.round(leaveTotal / months) : 0,

      counts: counts
    };
  }

  /* ---------- export (browser + Node + Duktape 테스트) ---------- */

  var api = {
    OVERSEAS: OVERSEAS,
    OVERSEAS_DEADLINES: OVERSEAS_DEADLINES,
    CARD_RULES: CARD_RULES,
    CARD_RATES: CARD_RATES,
    FAMILY: FAMILY,
    toNum: toNum,
    calcOverseas: calcOverseas,
    calcCard: calcCard,
    calcCardExtra: calcCardExtra,
    leaveMonthly: leaveMonthly,
    calcFamily: calcFamily
  };

  root.CalcCore = api;
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
})(typeof window !== 'undefined' ? window : this);
