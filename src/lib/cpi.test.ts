import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addMonths,
  annualRate,
  calendarYearInflation,
  computedAnnual,
  computedAvg12,
  inflationBetween,
  latestAnnual,
  latestMonth,
  rentCapForRenewal,
  type CpiData,
} from './cpi.ts';

const cpi: CpiData = JSON.parse(
  readFileSync(new URL('../data/cpi.json', import.meta.url), 'utf8'),
);

test('endeks serisi kesintisiz ve pozitif', () => {
  const keys = Object.keys(cpi.index).sort();
  for (let i = 1; i < keys.length; i++) {
    assert.equal(keys[i], addMonths(keys[i - 1], 1), `boşluk: ${keys[i - 1]} → ${keys[i]}`);
    assert.ok(cpi.index[keys[i]] > 0);
  }
});

test('resmi yıllık oranlar endeksle tutarlı (±0,01 puan)', () => {
  for (const [month, value] of Object.entries(cpi.official.annual)) {
    assert.ok(Math.abs(computedAnnual(cpi, month) - value) <= 0.011, `${month}: ${value}`);
  }
});

test('resmi 12 aylık ortalama oranlar endeksle tutarlı (±0,01 puan)', () => {
  for (const [month, value] of Object.entries(cpi.official.avg12)) {
    assert.ok(Math.abs(computedAvg12(cpi, month) - value) <= 0.011, `${month}: ${value}`);
  }
});

test('kira artışı: yenileme ayından önceki ayın verisi kullanılır', () => {
  const dec = rentCapForRenewal(cpi, '2026-12');
  assert.ok(dec);
  assert.equal(dec.dataMonth, '2026-11');
  assert.deepEqual(dec.avg12, { value: 31.13, official: true });
  assert.equal(dec.housingMax, 31.13);
  assert.equal(rentCapForRenewal(cpi, '2026-01')?.avg12.value, 34.88);
  assert.equal(rentCapForRenewal(cpi, '2025-01')?.avg12.value, 58.51);
});

test('kira artışı: veri açıklanmadıysa null', () => {
  assert.equal(rentCapForRenewal(cpi, addMonths(latestMonth(cpi), 2)), null);
});

test('kira artışı: 2022-06 – 2024-06 arası konutta %25 sınırı', () => {
  const capped = rentCapForRenewal(cpi, '2023-06');
  assert.ok(capped);
  assert.equal(capped.housingMax, 25);
  assert.ok(capped.commercialMax > 25);
  assert.equal(rentCapForRenewal(cpi, '2024-07')?.housingCapped, false);
});

test('iki tarih arası enflasyon', () => {
  const r = inflationBetween(cpi, '2025-11', '2026-11');
  assert.equal(r.months, 12);
  assert.equal(Math.round(r.totalPercent * 100) / 100, 30.08);
  assert.ok(Math.abs((r.annualizedPercent ?? 0) - r.totalPercent) < 1e-9);
  assert.equal(inflationBetween(cpi, '2026-11', '2026-11').totalPercent, 0);
  assert.equal(inflationBetween(cpi, '2026-10', '2026-11').annualizedPercent, null);
});

test('takvim yılı enflasyonu ve son yıllık oran', () => {
  assert.deepEqual(calendarYearInflation(cpi, 2023)?.rate, { value: 64.77, official: true });
  assert.deepEqual(calendarYearInflation(cpi, 2025)?.rate, annualRate(cpi, '2025-12'));
  assert.equal(calendarYearInflation(cpi, 2026)?.to, latestMonth(cpi));
  assert.deepEqual(latestAnnual(cpi), { month: '2026-11', rate: { value: 30.08, official: true } });
});
