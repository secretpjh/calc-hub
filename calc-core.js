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
 *  - 퇴직금·퇴직소득세·IRP: 근로자퇴직급여보장법 §8, 근로기준법 §2, 소득세법 §48·§55·§129(2025.12.23 개정
 *    법률 제21221호 → 2026.7.1 시행, 연금수령연차 21년차~ 50%), 2026.12.22 공포 법률 제22151호(공제표·세율 동일)
 *  - 실업급여(구직급여): 고용보험법 §45·§46·§50, 시행령 §68(대통령령 제35934호 → 2026년 상한 68,100원),
 *    최저임금 고시 제2025-47호(2026년 10,320원)·제2026-60호(2027년 10,700원)
 *  - 건강보험 피부양자·지역가입자·임의계속가입: 국민건강보험법 §110, 시행령 §44·별표4(2026.1.1 시행
 *    대통령령 제35931호 → 보험료율 7.19%·재산점수당 211.5원), 2026.9.8 건정심(2027년 7.19% 동결),
 *    2026.12.22 국무회의(2027년 장기요양보험료율 0.9994%, 건보료 대비 13.90%)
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

  /* =========================================================
   * 4. 퇴직금 · 퇴직소득세 · IRP 연금수령 비교
   * ========================================================= */

  /* 기본세율(소득세법 §55①, 2023년 귀속~2027년 귀속 동일) — 과세표준 × 세율 − 누진공제 */
  var INCOME_TAX_BRACKETS = [
    { upTo: 14000000, rate: 0.06, deduct: 0 },
    { upTo: 50000000, rate: 0.15, deduct: 1260000 },
    { upTo: 88000000, rate: 0.24, deduct: 5760000 },
    { upTo: 150000000, rate: 0.35, deduct: 15440000 },
    { upTo: 300000000, rate: 0.38, deduct: 19940000 },
    { upTo: 500000000, rate: 0.40, deduct: 25940000 },
    { upTo: 1000000000, rate: 0.42, deduct: 35940000 },
    { upTo: Infinity, rate: 0.45, deduct: 65940000 }
  ];

  function incomeTaxByBracket(base) {
    if (base <= 0) { return 0; }
    for (var i = 0; i < INCOME_TAX_BRACKETS.length; i++) {
      var b = INCOME_TAX_BRACKETS[i];
      if (base <= b.upTo) { return Math.max(0, base * b.rate - b.deduct); }
    }
    return 0;
  }

  var SEVERANCE = {
    hoursPerMonth: 209,        // 주 40시간제 월 통상임금 산정 기준시간(주휴 8시간 포함)
    localTaxRate: 0.10,        // 지방세법 §92④ — 퇴직소득세의 10%
    /* IRP·연금계좌 연금수령 시 부과율 (소득세법 §129①5호의3, 2025.12.23 개정 → 2026.1.1 연금수령분부터) */
    irpTiers: [
      { key: 't1', label: '연금 1~10년차', pay: 0.70, cut: 0.30 },
      { key: 't2', label: '연금 11~20년차', pay: 0.60, cut: 0.40 },
      { key: 't3', label: '연금 21년차~', pay: 0.50, cut: 0.50 }
    ]
  };

  /* 근속연수공제 (소득세법 §48①1호) */
  function serviceYearDeduction(years) {
    if (years <= 5) { return 1000000 * years; }
    if (years <= 10) { return 5000000 + 2000000 * (years - 5); }
    if (years <= 20) { return 15000000 + 2500000 * (years - 10); }
    return 40000000 + 3000000 * (years - 20);
  }

  /* 환산급여공제 (소득세법 §48①2호) */
  function convertedSalaryDeduction(converted) {
    if (converted <= 0) { return 0; }
    if (converted <= 8000000) { return converted; }
    if (converted <= 70000000) { return 8000000 + (converted - 8000000) * 0.60; }
    if (converted <= 100000000) { return 45200000 + (converted - 70000000) * 0.55; }
    if (converted <= 300000000) { return 61700000 + (converted - 100000000) * 0.45; }
    return 151700000 + (converted - 300000000) * 0.35;
  }

  function calcSeverance(input) {
    input = input || {};
    var wages3m = Math.max(0, toNum(input.wages3m));
    var days3m = toNum(input.days3m) > 0 ? toNum(input.days3m) : 92;
    var serviceDays = Math.max(0, Math.floor(toNum(input.serviceDays)));
    var monthlyOrdinary = Math.max(0, toNum(input.monthlyOrdinaryWage));

    /* 1일 평균임금 = 3개월 임금총액 ÷ 3개월 총일수 / 1일 통상임금 = 월 통상임금 ÷ 209 × 8 */
    var avgDaily = wages3m / days3m;
    var ordinaryDaily = monthlyOrdinary > 0 ? monthlyOrdinary / SEVERANCE.hoursPerMonth * 8 : 0;
    var useOrdinary = ordinaryDaily > avgDaily;
    var appliedDaily = useOrdinary ? ordinaryDaily : avgDaily;
    var basis = monthlyOrdinary <= 0 ? 'average-only' : (useOrdinary ? 'ordinary' : 'average');

    var severance = Math.round(appliedDaily * 30 * serviceDays / 365);
    /* 근속연수: 1년 미만 기간이 있으면 1년으로 본다(소득세법 §48①) */
    var years = Math.max(1, Math.ceil(serviceDays / 365 - 1e-9));
    var eligible = serviceDays >= 365;

    var serviceDeduction = Math.min(severance, serviceYearDeduction(years));
    var rest = Math.max(0, severance - serviceDeduction);
    var converted = rest * 12 / years;
    var convertedDeduction = convertedSalaryDeduction(converted);
    var taxBase = Math.max(0, converted - convertedDeduction);
    var convertedTax = incomeTaxByBracket(taxBase);
    var incomeTax = Math.floor(convertedTax * years / 12);
    var localTax = Math.floor(incomeTax * SEVERANCE.localTaxRate);
    var totalTax = incomeTax + localTax;

    var irp = [];
    var picked = null;
    for (var i = 0; i < SEVERANCE.irpTiers.length; i++) {
      var t = SEVERANCE.irpTiers[i];
      var tierIncome = Math.floor(incomeTax * t.pay);
      var tierLocal = Math.floor(tierIncome * SEVERANCE.localTaxRate);
      var tierTax = tierIncome + tierLocal;
      var item = {
        key: t.key,
        label: t.label,
        payRate: t.pay,
        cutRate: t.cut,
        incomeTax: tierIncome,
        localTax: tierLocal,
        tax: tierTax,
        saved: totalTax - tierTax,
        afterTax: severance - tierTax
      };
      irp.push(item);
      if (t.key === input.irpTier) { picked = item; }
    }
    if (!picked) { picked = irp[0]; }

    return {
      wages3m: wages3m,
      days3m: days3m,
      serviceDays: serviceDays,
      monthlyOrdinaryWage: monthlyOrdinary,
      avgDaily: avgDaily,
      ordinaryDaily: ordinaryDaily,
      appliedDaily: appliedDaily,
      basis: basis,
      useOrdinary: useOrdinary,
      eligible: eligible,
      severance: severance,
      serviceYears: years,
      serviceDeduction: serviceDeduction,
      rest: rest,
      converted: converted,
      convertedDeduction: convertedDeduction,
      taxBase: taxBase,
      convertedTax: convertedTax,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: totalTax,
      afterTax: severance - totalTax,
      effectiveRate: severance > 0 ? totalTax / severance : 0,
      taxFreeSeverance: Math.round(serviceYearDeduction(years) + 8000000 * years / 12),
      irp: irp,
      irpTier: picked.key,
      irpPicked: picked
    };
  }

  /* =========================================================
   * 5. 실업급여(구직급여) — 2026 / 2027년 이직 기준
   * ========================================================= */

  var UNEMPLOYMENT = {
    2026: {
      year: 2026,
      minWage: 10320,           // 고용노동부고시 제2025-47호 (2026.1.1~12.31)
      baseCap: 113500,          // 시행령 §68 (대통령령 제35934호, 2025.12.23 개정 → 2026.1.1)
      capDaily: 68100,          // 기초일액 상한 113,500원 × 60%
      reformBaseCap: 113500,
      reformCapDaily: 68100
    },
    2027: {
      year: 2027,
      minWage: 10700,           // 고용노동부고시 제2026-60호 (2026.8.5)
      baseCap: 113500,          // 현행 시행령(공포된 규정)
      capDaily: 68100,
      reformBaseCap: 117614.4,  // 개정안: 최저임금 × 8시간 × 1.374 (2026.9.22 입법예고, 공포 전)
      reformCapDaily: 70568
    }
  };

  /* 소정급여일수 (고용보험법 §50·별표1, 2019.10.1 이후 이직자) */
  var UNEMPLOYMENT_DAYS = {
    lt1: { under50: 120, senior: 120, label: '1년 미만' },
    '1to3': { under50: 150, senior: 180, label: '1년 이상 ~ 3년 미만' },
    '3to5': { under50: 180, senior: 210, label: '3년 이상 ~ 5년 미만' },
    '5to10': { under50: 210, senior: 240, label: '5년 이상 ~ 10년 미만' },
    gte10: { under50: 240, senior: 270, label: '10년 이상' }
  };

  function calcUnemployment(input) {
    input = input || {};
    var year = toNum(input.year) === 2027 ? 2027 : 2026;
    var rules = UNEMPLOYMENT[year];
    var applyReform = year === 2027 && !!input.applyReform2027;
    var baseCap = applyReform ? rules.reformBaseCap : rules.baseCap;
    var capDaily = applyReform ? rules.reformCapDaily : rules.capDaily;

    var hours = toNum(input.dailyHours);
    if (!(hours > 0)) { hours = 8; }
    hours = clamp(hours, 1, 8);

    /* 하한액 = 이직일 당시 최저임금 × 1일 소정근로시간 × 80% (고용보험법 §45④·§46①2호) */
    var floorDaily = Math.floor(rules.minWage * hours * 0.8 + 1e-9);
    var monthlyWage = Math.max(0, toNum(input.monthlyWage));
    var baseDaily = monthlyWage / 30;
    var cappedBase = Math.min(baseDaily, baseCap);
    var sixty = cappedBase * 0.6;
    /* 60% 금액이 최저구직급여일액보다 낮으면 최저구직급여일액을 지급(§46②) */
    var dailyBenefit = Math.floor(Math.max(sixty, floorDaily) + 1e-9);

    var applied;
    if (sixty <= floorDaily) { applied = 'floor'; }
    else if (baseDaily >= baseCap) { applied = 'cap'; }
    else { applied = 'rate'; }

    var tierKey = UNEMPLOYMENT_DAYS[input.insuredYears] ? input.insuredYears : '3to5';
    var tier = UNEMPLOYMENT_DAYS[tierKey];
    var senior = input.age === 'over50' || !!input.disabled;
    var days = senior ? tier.senior : tier.under50;

    return {
      year: year,
      minWage: rules.minWage,
      hours: hours,
      floorDaily: floorDaily,
      baseCap: baseCap,
      capDaily: capDaily,
      applyReform: applyReform,
      monthlyWage: monthlyWage,
      baseDaily: baseDaily,
      cappedBase: cappedBase,
      sixty: sixty,
      dailyBenefit: dailyBenefit,
      applied: applied,
      tierKey: tierKey,
      tierLabel: tier.label,
      senior: senior,
      days: days,
      total: dailyBenefit * days,
      monthly: dailyBenefit * 30
    };
  }

  /* =========================================================
   * 6. 건강보험 피부양자 · 지역가입자 · 임의계속가입
   * ========================================================= */

  var HEALTH = {
    2026: {
      year: 2026,
      rate: 0.0719,          // 시행령 §44 (대통령령 제35931호, 2026.1.1 시행) — 직장·지역 동일
      ltcRate: 0.009448,     // 2026년 장기요양보험료율(소득 대비)
      ltcOnHealth: 0.1314,   // 건강보험료 대비 13.14%
      pointValue: 211.5,     // 지역가입자 재산보험료 부과점수당 금액
      minPremium: 20160,     // 월별 보험료 하한(고시)
      maxPremium: 4591740    // 월별 보험료 상한(고시)
    },
    2027: {
      year: 2027,
      rate: 0.0719,          // 2026.9.8 건강보험정책심의위원회 — 동결
      ltcRate: 0.009994,     // 2026.10.30 장기요양위원회 → 2026.12.22 국무회의 의결
      ltcOnHealth: 0.1390,   // 건강보험료 대비 13.90%
      pointValue: 211.5,     // 동결
      minPremium: 20160,     // 2026년 고시 금액 준용(2027년 고시 확인 필요)
      maxPremium: 4591740
    }
  };

  /* 피부양자 자격 소득·재산 요건 (국민건강보험법 시행규칙 별표1의2) */
  var DEPENDENT_RULES = {
    incomeMax: 20000000,          // 모든 소득 합산 연 2,000만원 이하
    propertyBasic: 540000000,     // 재산세 과세표준 5.4억원 이하
    propertyMax: 900000000,       // 9억원 초과 시 소득과 무관 탈락
    propertyIncomeMax: 10000000,  // 5.4억~9억 구간은 연소득 1,000만원 이하
    propertyDeduction: 100000000  // 지역가입자 재산 점수 산정 시 기본공제 1억원
  };

  /* 재산등급별 점수 (국민건강보험법 시행령 별표4, 60등급) — [재산금액 상한(만원), 점수] */
  var PROPERTY_GRADES = [
    [450, 22], [900, 44], [1350, 66], [1800, 97], [2250, 122], [2700, 146],
    [3150, 171], [3600, 195], [4050, 219], [4500, 244], [5020, 268], [5590, 294],
    [6220, 320], [6930, 344], [7710, 365], [8590, 386], [9570, 412], [10700, 439],
    [11900, 465], [13300, 490], [14800, 516], [16400, 535], [18300, 559], [20400, 586],
    [22700, 611], [25300, 637], [28100, 659], [31300, 681], [34900, 706], [38800, 731],
    [43200, 757], [48100, 785], [53600, 812], [59700, 841], [66500, 881], [74000, 921],
    [82400, 961], [91800, 1001], [103000, 1041], [114000, 1091], [127000, 1141],
    [142000, 1191], [158000, 1241], [176000, 1291], [196000, 1341], [218000, 1391],
    [242000, 1451], [270000, 1511], [300000, 1571], [330000, 1641], [363000, 1711],
    [399300, 1781], [439230, 1851], [483153, 1921], [531468, 1991], [584615, 2061],
    [643077, 2131], [707385, 2201], [778124, 2271], [Infinity, 2341]
  ];

  function healthPropertyGrade(deductedWon) {
    if (deductedWon <= 0) { return { grade: 0, points: 0 }; }
    var manwon = deductedWon / 10000;
    for (var i = 0; i < PROPERTY_GRADES.length; i++) {
      if (manwon <= PROPERTY_GRADES[i][0]) {
        return { grade: i + 1, points: PROPERTY_GRADES[i][1] };
      }
    }
    return { grade: 60, points: 2341 };
  }

  function floor10(n) { return Math.floor(n / 10) * 10; }

  function calcHealth(input) {
    input = input || {};
    var year = toNum(input.year) === 2027 ? 2027 : 2026;
    var rules = HEALTH[year];
    var income = Math.max(0, toNum(input.annualIncome));
    var business = !!input.businessRegistered;
    var propertyBase = Math.max(0, toNum(input.propertyBase));
    var monthlyPay = Math.max(0, toNum(input.monthlyPay));
    var incomeKind = input.incomeKind === 'earned' ? 'earned' : 'business';

    /* 피부양자 자격 판정 */
    var reasons = [];
    if (business) { reasons.push('business'); }
    if (income > DEPENDENT_RULES.incomeMax) { reasons.push('income'); }
    if (propertyBase > DEPENDENT_RULES.propertyMax) {
      reasons.push('property');
    } else if (propertyBase > DEPENDENT_RULES.propertyBasic && income > DEPENDENT_RULES.propertyIncomeMax) {
      reasons.push('propertyIncome');
    }
    var dependent = reasons.length === 0;

    /* 지역가입자 예상 월 보험료: 소득보험료(근로·연금 50% 평가) + 재산보험료(60등급 점수 × 211.5원) */
    var evalRate = incomeKind === 'earned' ? 0.5 : 1;
    var incomeMonthly = income * evalRate / 12;
    var incomePremium = incomeMonthly <= 280000 ? rules.minPremium : incomeMonthly * rules.rate;
    var propertyDeducted = Math.max(0, propertyBase - DEPENDENT_RULES.propertyDeduction);
    var pg = healthPropertyGrade(propertyDeducted);
    var propertyPremium = Math.floor(pg.points * rules.pointValue + 1e-9);
    var healthPremium = floor10(clamp(incomePremium + propertyPremium, rules.minPremium, rules.maxPremium));
    var ltcPremium = floor10(healthPremium * rules.ltcOnHealth);
    var regionMonthly = healthPremium + ltcPremium;

    /* 임의계속가입: 최근 12개월 평균 보수월액 × 보험료율 × 50% 경감(고시 §9) + 장기요양 */
    var voluntaryHealth = floor10(monthlyPay * rules.rate * 0.5);
    var voluntaryLtc = floor10(voluntaryHealth * rules.ltcOnHealth);
    var voluntaryMonthly = voluntaryHealth + voluntaryLtc;

    var savingMonthly = regionMonthly - voluntaryMonthly;

    return {
      year: year,
      rate: rules.rate,
      ltcRate: rules.ltcRate,
      ltcOnHealth: rules.ltcOnHealth,
      pointValue: rules.pointValue,
      minPremium: rules.minPremium,
      maxPremium: rules.maxPremium,
      income: income,
      incomeKind: incomeKind,
      evalRate: evalRate,
      businessRegistered: business,
      propertyBase: propertyBase,
      dependent: dependent,
      reasons: reasons,
      propertyDeducted: propertyDeducted,
      propertyGrade: pg.grade,
      propertyPoints: pg.points,
      incomeMonthly: incomeMonthly,
      incomePremium: incomePremium,
      propertyPremium: propertyPremium,
      healthPremium: healthPremium,
      ltcPremium: ltcPremium,
      regionMonthly: regionMonthly,
      monthlyPay: monthlyPay,
      voluntaryHealth: voluntaryHealth,
      voluntaryLtc: voluntaryLtc,
      voluntaryMonthly: voluntaryMonthly,
      savingMonthly: savingMonthly,
      saving3y: savingMonthly * 36,
      regionTotal36: regionMonthly * 36,
      voluntaryTotal36: voluntaryMonthly * 36,
      better: savingMonthly > 0 ? 'voluntary' : 'region'
    };
  }

  /* ---------- export (browser + Node + Duktape 테스트) ---------- */

  var api = {
    OVERSEAS: OVERSEAS,
    OVERSEAS_DEADLINES: OVERSEAS_DEADLINES,
    CARD_RULES: CARD_RULES,
    CARD_RATES: CARD_RATES,
    FAMILY: FAMILY,
    INCOME_TAX_BRACKETS: INCOME_TAX_BRACKETS,
    SEVERANCE: SEVERANCE,
    UNEMPLOYMENT: UNEMPLOYMENT,
    UNEMPLOYMENT_DAYS: UNEMPLOYMENT_DAYS,
    HEALTH: HEALTH,
    DEPENDENT_RULES: DEPENDENT_RULES,
    PROPERTY_GRADES: PROPERTY_GRADES,
    toNum: toNum,
    calcOverseas: calcOverseas,
    calcCard: calcCard,
    calcCardExtra: calcCardExtra,
    leaveMonthly: leaveMonthly,
    calcFamily: calcFamily,
    incomeTaxByBracket: incomeTaxByBracket,
    serviceYearDeduction: serviceYearDeduction,
    convertedSalaryDeduction: convertedSalaryDeduction,
    calcSeverance: calcSeverance,
    calcUnemployment: calcUnemployment,
    healthPropertyGrade: healthPropertyGrade,
    calcHealth: calcHealth
  };

  root.CalcCore = api;
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
})(typeof window !== 'undefined' ? window : this);
