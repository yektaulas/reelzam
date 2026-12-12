/**
 * TÜFE (tüketici fiyat endeksi) hesapları: iki tarih arası enflasyon,
 * yıllık değişim ve kira artış üst sınırı (12 aylık ortalamalara göre değişim).
 *
 * Saf fonksiyonlar; veri src/data/cpi.json dosyasından gelir. TÜİK'in resmi
 * olarak açıkladığı oran varsa o kullanılır, yoksa endeksten hesaplanır
 * (endeksler 2 ondalıkla yayımlandığı için ±0,01 puan sapabilir).
 */

/** 'YYYY-MM' biçiminde ay. */
export type YearMonth = string;

export interface CpiData {
  updated: string;
  base: string;
  source: { label: string; url: string };
  index: Record<YearMonth, number>;
  official: {
    annual: Record<YearMonth, number>;
    avg12: Record<YearMonth, number>;
  };
}

export const MONTHS_TR = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

export const ym = (year: number, month: number): YearMonth =>
  `${year}-${String(month).padStart(2, '0')}`;

export function parseYm(value: YearMonth): { year: number; month: number } {
  const [year, month] = value.split('-').map(Number);
  return { year, month };
}

export function addMonths(value: YearMonth, n: number): YearMonth {
  const { year, month } = parseYm(value);
  const t = year * 12 + (month - 1) + n;
  return ym(Math.floor(t / 12), (t % 12) + 1);
}

export const formatYm = (value: YearMonth) => {
  const { year, month } = parseYm(value);
  return `${MONTHS_TR[month - 1]} ${year}`;
};

const round2 = (n: number) => Math.round(Number((n * 100).toFixed(6))) / 100;

export function firstMonth(d: CpiData): YearMonth {
  return Object.keys(d.index).sort()[0];
}

export function latestMonth(d: CpiData): YearMonth {
  const keys = Object.keys(d.index).sort();
  return keys[keys.length - 1];
}

export function hasMonth(d: CpiData, value: YearMonth): boolean {
  return value in d.index;
}

function indexAt(d: CpiData, value: YearMonth): number {
  const v = d.index[value];
  if (v === undefined) throw new RangeError(`TÜFE verisi yok: ${value}`);
  return v;
}

export interface InflationResult {
  from: YearMonth;
  to: YearMonth;
  months: number;
  /** Bitiş endeksi / başlangıç endeksi. */
  ratio: number;
  /** Toplam değişim, yüzde. */
  totalPercent: number;
  /** Yıllık bileşik ortalama değişim, yüzde (12 aydan kısa dönemde null). */
  annualizedPercent: number | null;
}

/** İki ay arasındaki fiyat değişimi (endeks oranı). */
export function inflationBetween(d: CpiData, from: YearMonth, to: YearMonth): InflationResult {
  const ratio = indexAt(d, to) / indexAt(d, from);
  const { year: fy, month: fm } = parseYm(from);
  const { year: ty, month: tm } = parseYm(to);
  const months = (ty - fy) * 12 + (tm - fm);
  return {
    from,
    to,
    months,
    ratio,
    totalPercent: (ratio - 1) * 100,
    annualizedPercent: months >= 12 ? (Math.pow(ratio, 12 / months) - 1) * 100 : null,
  };
}

/** Endeksten hesaplanan yıllık değişim (aynı ayın bir yıl öncesine göre), yüzde. */
export function computedAnnual(d: CpiData, value: YearMonth): number {
  return (indexAt(d, value) / indexAt(d, addMonths(value, -12)) - 1) * 100;
}

/** Endeksten hesaplanan 12 aylık ortalamalara göre değişim, yüzde. */
export function computedAvg12(d: CpiData, value: YearMonth): number {
  let current = 0;
  let previous = 0;
  for (let i = 0; i < 12; i++) {
    current += indexAt(d, addMonths(value, -i));
    previous += indexAt(d, addMonths(value, -i - 12));
  }
  return (current / previous - 1) * 100;
}

export interface Rate {
  value: number;
  /** true: TÜİK'in açıkladığı değer; false: endeksten hesaplandı. */
  official: boolean;
}

export function annualRate(d: CpiData, value: YearMonth): Rate {
  const off = d.official.annual[value];
  return off !== undefined
    ? { value: off, official: true }
    : { value: round2(computedAnnual(d, value)), official: false };
}

export function avg12Rate(d: CpiData, value: YearMonth): Rate {
  const off = d.official.avg12[value];
  return off !== undefined
    ? { value: off, official: true }
    : { value: round2(computedAvg12(d, value)), official: false };
}

/** Konut kiralarında %25 sınırının uygulandığı yenileme dönemleri (7409 ve 7456 s. Kanunlar). */
export const RENT_CAP_25 = { from: '2022-06', until: '2024-06' } as const;

export interface RentCap {
  renewal: YearMonth;
  /** Oranın dayandığı TÜFE verisinin ayı (yenilemeden bir önceki ay). */
  dataMonth: YearMonth;
  /** 12 aylık ortalama TÜFE değişimi. */
  avg12: Rate;
  /** Konut için uygulanacak azami oran (yasal %25 sınırı dahil). */
  housingMax: number;
  /** İşyeri için azami oran. */
  commercialMax: number;
  housingCapped: boolean;
}

/**
 * Yenileme ayında uygulanabilecek azami kira artış oranı. Yenileme ayından önce
 * açıklanan son veri, yani bir önceki ayın 12 aylık ortalama TÜFE değişimi esas
 * alınır. Veri henüz açıklanmadıysa null döner.
 */
export function rentCapForRenewal(d: CpiData, renewal: YearMonth): RentCap | null {
  const dataMonth = addMonths(renewal, -1);
  if (!hasMonth(d, dataMonth) || !hasMonth(d, addMonths(dataMonth, -23))) return null;
  const avg12 = avg12Rate(d, dataMonth);
  const housingCapped =
    renewal >= RENT_CAP_25.from && renewal <= RENT_CAP_25.until && avg12.value > 25;
  return {
    renewal,
    dataMonth,
    avg12,
    housingMax: housingCapped ? 25 : avg12.value,
    commercialMax: avg12.value,
    housingCapped,
  };
}

/** Takvim yılı enflasyonu (aralık/aralık). Yıl tamamlanmadıysa son aya kadar. */
export function calendarYearInflation(d: CpiData, year: number): { to: YearMonth; rate: Rate } | null {
  const end = ym(year, 12);
  const to = hasMonth(d, end) ? end : latestMonth(d);
  if (parseYm(to).year !== year || !hasMonth(d, ym(year - 1, 12))) return null;
  if (to === end) return { to, rate: annualRate(d, end) };
  const r = inflationBetween(d, ym(year - 1, 12), to);
  return { to, rate: { value: round2(r.totalPercent), official: false } };
}

/** Son açıklanan yıllık enflasyon (ana sayfadaki varsayılan değer için). */
export function latestAnnual(d: CpiData): { month: YearMonth; rate: Rate } {
  const month = latestMonth(d);
  return { month, rate: annualRate(d, month) };
}
