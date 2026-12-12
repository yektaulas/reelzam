/**
 * Türkiye bordro hesap motoru (brüt ↔ net).
 *
 * Saf fonksiyonlar: DOM'a bağımlı değildir; hem tarayıcıda hem build
 * sırasında (örnek hesaplar) hem de testlerde aynı kod çalışır.
 * Yıla özgü oran ve tutarlar src/data/payroll/<yıl>.json dosyasından gelir.
 */

export interface TaxBracket {
  /** Dilimin kümülatif üst sınırı; son dilimde null. */
  upTo: number | null;
  rate: number;
}

export interface TreasuryDiscount {
  id: string;
  label: string;
  rate: number;
}

export interface PayrollParams {
  year: number;
  updated: string;
  minWage: { gross: number; net: number };
  sgk: {
    employeeRate: number;
    employeeUnemploymentRate: number;
    employerRate: number;
    employerUnemploymentRate: number;
    floor: number;
    ceiling: number;
  };
  treasuryDiscounts: TreasuryDiscount[];
  stampTaxRate: number;
  incomeTaxBrackets: TaxBracket[];
  sources: { label: string; url: string }[];
}

export interface MonthRow {
  /** 1 = Ocak … 12 = Aralık */
  month: number;
  gross: number;
  sgkEmployee: number;
  unemploymentEmployee: number;
  /** Gelir vergisi matrahı (brüt − SGK işçi − işsizlik işçi). */
  taxBase: number;
  cumulativeTaxBase: number;
  /** Bu ay uygulanan en yüksek vergi dilimi oranı. */
  bracketRate: number;
  incomeTaxGross: number;
  incomeTaxExemption: number;
  incomeTax: number;
  stampTaxGross: number;
  stampTaxExemption: number;
  stampTax: number;
  net: number;
  sgkEmployer: number;
  unemploymentEmployer: number;
  employerCost: number;
}

export type MonthAmountKey = Exclude<keyof MonthRow, 'month' | 'cumulativeTaxBase' | 'bracketRate'>;

export interface YearResult {
  rows: MonthRow[];
  totals: Record<MonthAmountKey, number>;
}

export const MONTH_NAMES = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

/**
 * Kuruşa yuvarlar. Ondalık temsil hatalarını (ör. 7184.0249999) önlemek için
 * önce 6 haneye sabitlenir, sonra yarım kuruş yukarı yuvarlanır.
 */
export const roundKurus = (n: number) => Math.round(Number((n * 100).toFixed(6))) / 100;

/** Kümülatif matraha göre toplam gelir vergisi (artan oranlı tarife). */
export function cumulativeIncomeTax(base: number, brackets: TaxBracket[]): number {
  let tax = 0;
  let lower = 0;
  for (const { upTo, rate } of brackets) {
    const upper = upTo ?? Infinity;
    if (base <= lower) break;
    tax += (Math.min(base, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

/** Kümülatif matrahın girdiği dilimin oranı. */
export function marginalRate(base: number, brackets: TaxBracket[]): number {
  for (const { upTo, rate } of brackets) {
    if (upTo === null || base <= upTo) return rate;
  }
  return brackets[brackets.length - 1].rate;
}

interface Cumulative {
  taxBase: number;
  minWageTaxBase: number;
}

function computeMonth(
  month: number,
  gross: number,
  prev: Cumulative,
  p: PayrollParams,
  discountRate: number,
): { row: MonthRow; next: Cumulative } {
  const { sgk, minWage, incomeTaxBrackets: brackets } = p;

  // SGK primleri tavanı aşan kısım için kesilmez.
  const sgkBase = Math.min(gross, sgk.ceiling);
  const sgkEmployee = roundKurus(sgkBase * sgk.employeeRate);
  const unemploymentEmployee = roundKurus(sgkBase * sgk.employeeUnemploymentRate);

  const taxBase = roundKurus(gross - sgkEmployee - unemploymentEmployee);
  const cumulativeTaxBase = roundKurus(prev.taxBase + taxBase);
  const incomeTaxGross = roundKurus(
    cumulativeIncomeTax(cumulativeTaxBase, brackets) - cumulativeIncomeTax(prev.taxBase, brackets),
  );

  // Asgari ücret istisnası: asgari ücretin kümülatif matrahına düşen vergi
  // kadar gelir vergisi, asgari ücretin damga vergisi kadar damga vergisi
  // alınmaz (GVK 23/18, DVK 2 sayılı tablo).
  const mwTaxBase = roundKurus(
    minWage.gross -
      roundKurus(minWage.gross * sgk.employeeRate) -
      roundKurus(minWage.gross * sgk.employeeUnemploymentRate),
  );
  const mwCumulative = roundKurus(prev.minWageTaxBase + mwTaxBase);
  const mwIncomeTax = roundKurus(
    cumulativeIncomeTax(mwCumulative, brackets) - cumulativeIncomeTax(prev.minWageTaxBase, brackets),
  );
  const incomeTaxExemption = Math.min(incomeTaxGross, mwIncomeTax);
  const incomeTax = roundKurus(incomeTaxGross - incomeTaxExemption);

  const stampTaxGross = roundKurus(gross * p.stampTaxRate);
  const stampTaxExemption = Math.min(stampTaxGross, roundKurus(minWage.gross * p.stampTaxRate));
  const stampTax = roundKurus(stampTaxGross - stampTaxExemption);

  const net = roundKurus(gross - sgkEmployee - unemploymentEmployee - incomeTax - stampTax);

  const sgkEmployer = roundKurus(sgkBase * (sgk.employerRate - discountRate));
  const unemploymentEmployer = roundKurus(sgkBase * sgk.employerUnemploymentRate);
  const employerCost = roundKurus(gross + sgkEmployer + unemploymentEmployer);

  return {
    row: {
      month,
      gross,
      sgkEmployee,
      unemploymentEmployee,
      taxBase,
      cumulativeTaxBase,
      bracketRate: marginalRate(cumulativeTaxBase, brackets),
      incomeTaxGross,
      incomeTaxExemption,
      incomeTax,
      stampTaxGross,
      stampTaxExemption,
      stampTax,
      net,
      sgkEmployer,
      unemploymentEmployer,
      employerCost,
    },
    next: { taxBase: cumulativeTaxBase, minWageTaxBase: mwCumulative },
  };
}

/**
 * Önceki ayların kümülatif matrahı biliniyorken, istenen nete ulaşan brütü
 * ikiye bölme yöntemiyle bulur. Net, brütün monoton artan fonksiyonudur.
 */
function grossForNet(
  month: number,
  targetNet: number,
  prev: Cumulative,
  p: PayrollParams,
  discountRate: number,
): number {
  const netOf = (g: number) => computeMonth(month, g, prev, p, discountRate).row.net;
  let lo = targetNet;
  let hi = targetNet * 2;
  while (netOf(hi) < targetNet) hi *= 2;
  for (let i = 0; i < 100 && hi - lo > 0.001; i++) {
    const mid = (lo + hi) / 2;
    if (netOf(mid) < targetNet) lo = mid;
    else hi = mid;
  }
  // En küçük kuruş tutarını seç: net, hedefin altına düşmesin.
  let gross = roundKurus(hi);
  while (netOf(roundKurus(gross - 0.01)) >= targetNet) gross = roundKurus(gross - 0.01);
  while (netOf(gross) < targetNet) gross = roundKurus(gross + 0.01);
  return gross;
}

export interface YearInput {
  /** 'gross': tutar aylık brüttür; 'net': her ay elde edilmesi istenen nettir. */
  mode: 'gross' | 'net';
  amount: number;
  /** treasuryDiscounts içindeki id; varsayılan ilk seçenek. */
  discountId?: string;
}

export function calculateYear(p: PayrollParams, input: YearInput): YearResult {
  const discount =
    p.treasuryDiscounts.find((d) => d.id === input.discountId) ?? p.treasuryDiscounts[0];
  const discountRate = discount?.rate ?? 0;

  const rows: MonthRow[] = [];
  let cumulative: Cumulative = { taxBase: 0, minWageTaxBase: 0 };
  for (let month = 1; month <= 12; month++) {
    const gross =
      input.mode === 'gross'
        ? roundKurus(input.amount)
        : grossForNet(month, input.amount, cumulative, p, discountRate);
    const { row, next } = computeMonth(month, gross, cumulative, p, discountRate);
    rows.push(row);
    cumulative = next;
  }

  const keys: MonthAmountKey[] = [
    'gross', 'sgkEmployee', 'unemploymentEmployee', 'taxBase', 'incomeTaxGross',
    'incomeTaxExemption', 'incomeTax', 'stampTaxGross', 'stampTaxExemption', 'stampTax',
    'net', 'sgkEmployer', 'unemploymentEmployer', 'employerCost',
  ];
  const totals = Object.fromEntries(
    keys.map((k) => [k, roundKurus(rows.reduce((sum, r) => sum + r[k], 0))]),
  ) as Record<MonthAmountKey, number>;

  return { rows, totals };
}
