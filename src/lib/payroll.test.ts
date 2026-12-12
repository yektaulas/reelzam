import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculateYear,
  cumulativeIncomeTax,
  roundKurus,
  type PayrollParams,
} from './payroll.ts';

const p2026: PayrollParams = JSON.parse(
  readFileSync(new URL('../data/payroll/2026.json', import.meta.url), 'utf8'),
);

test('2026 tarifesinde dilim sınırlarındaki kümülatif vergi tebliğle aynı', () => {
  const b = p2026.incomeTaxBrackets;
  assert.equal(cumulativeIncomeTax(190_000, b), 28_500);
  assert.equal(cumulativeIncomeTax(400_000, b), 70_500);
  assert.equal(cumulativeIncomeTax(1_500_000, b), 367_500);
  assert.equal(cumulativeIncomeTax(5_300_000, b), 1_697_500);
  assert.equal(cumulativeIncomeTax(0, b), 0);
});

test('asgari ücret brütü her ay resmi nete (28.075,50 TL) eşit', () => {
  const { rows } = calculateYear(p2026, { mode: 'gross', amount: p2026.minWage.gross });
  for (const r of rows) {
    assert.equal(r.net, p2026.minWage.net, `ay ${r.month}`);
    assert.equal(r.incomeTax, 0);
    assert.equal(r.stampTax, 0);
  }
});

test('asgari ücretin işverene maliyeti indirim seçeneklerine göre doğru', () => {
  const cost = (discountId: string) =>
    calculateYear(p2026, { mode: 'gross', amount: p2026.minWage.gross, discountId }).rows[0]
      .employerCost;
  assert.equal(cost('none'), 40_874.63);
  assert.equal(cost('standard'), 40_214.03);
  assert.equal(cost('manufacturing'), 39_223.13);
});

test('50.000 TL brüt, ocak ayı kalem kalem', () => {
  const [jan] = calculateYear(p2026, { mode: 'gross', amount: 50_000 }).rows;
  assert.equal(jan.sgkEmployee, 7_000);
  assert.equal(jan.unemploymentEmployee, 500);
  assert.equal(jan.taxBase, 42_500);
  assert.equal(jan.incomeTaxGross, 6_375);
  assert.equal(jan.incomeTaxExemption, 4_211.33);
  assert.equal(jan.incomeTax, 2_163.67);
  assert.equal(jan.stampTaxGross, 379.5);
  assert.equal(jan.stampTaxExemption, 250.7);
  assert.equal(jan.stampTax, 128.8);
  assert.equal(jan.net, 40_207.53);
});

test('50.000 TL brüt: 12 aylık net seyri (dilim geçişi ve kümülatif istisna)', () => {
  const { rows, totals } = calculateYear(p2026, { mode: 'gross', amount: 50_000 });
  assert.deepEqual(
    rows.map((r) => r.net),
    [
      40_207.53, 40_207.53, 40_207.53, 40_207.53, // %15 dilimi
      39_082.53, // mayısta %20 dilimine geçiş
      38_082.53,
      38_408.95, // temmuzda asgari ücret matrahı da %20'ye geçer, istisna artar
      39_486.3, 39_486.3,
      37_736.3, // ekimde %27 dilimine geçiş
      36_511.3, 36_511.3,
    ],
  );
  assert.deepEqual(
    [...new Set(rows.map((r) => r.incomeTaxExemption))],
    [4_211.33, 4_537.75, 5_615.1],
  );
  assert.equal(totals.net, 466_135.63);
});

test('SGK primleri tavanı aşan kısımdan kesilmez', () => {
  const [jan] = calculateYear(p2026, { mode: 'gross', amount: 400_000 }).rows;
  assert.equal(jan.sgkEmployee, roundKurus(p2026.sgk.ceiling * 0.14));
  assert.equal(jan.unemploymentEmployee, roundKurus(p2026.sgk.ceiling * 0.01));
});

test('netten brüte: her ay hedef nete ulaşılır ve brüt yıl içinde artar', () => {
  const target = 60_000;
  const { rows } = calculateYear(p2026, { mode: 'net', amount: target });
  for (const r of rows) {
    assert.ok(r.net >= target && r.net - target < 0.02, `ay ${r.month}: ${r.net}`);
  }
  assert.ok(rows[11].gross > rows[0].gross);
});

test('netten brüte ve brütten nete birbirinin tersi', () => {
  const [jan] = calculateYear(p2026, { mode: 'gross', amount: 50_000 }).rows;
  const [back] = calculateYear(p2026, { mode: 'net', amount: jan.net }).rows;
  assert.equal(back.gross, 50_000);
});

test('yıllık toplamlar aylık satırların toplamı', () => {
  const { rows, totals } = calculateYear(p2026, { mode: 'gross', amount: 75_000 });
  const sum = roundKurus(rows.reduce((s, r) => s + r.net, 0));
  assert.equal(totals.net, sum);
});
