import cpiData from '../data/cpi.json';
import { formatYm, rentCapForRenewal, ym, type CpiData } from '../lib/cpi';
import {
  bindCopyLink,
  bindMoneyInput,
  digitsOnly,
  formatMoney,
  formatPercent,
  readMoney,
  withDots,
  writeQuery,
} from './form-utils';

const cpi = cpiData as CpiData;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const form = $<HTMLFormElement>('rentForm');
const rentInput = $<HTMLInputElement>('rent');
const renewalSelect = $<HTMLSelectElement>('renewal');
const contractInput = $<HTMLInputElement>('contractRate');
const errorEl = $('formError');
const resultPanel = $('result');

bindMoneyInput(rentInput, () => (errorEl.textContent = ''));
bindCopyLink($<HTMLButtonElement>('copyLink'), $('copyStatus'));

const hasOption = (value: string) =>
  [...renewalSelect.options].some((o) => o.value === value);

function run(): boolean {
  const rent = readMoney(rentInput);
  if (!rent) {
    errorEl.textContent = 'Lütfen mevcut kira bedelini girin.';
    rentInput.focus();
    return false;
  }
  const cap = rentCapForRenewal(cpi, renewalSelect.value);
  if (!cap) {
    errorEl.textContent = 'Bu ay için kira artış oranı henüz açıklanmadı.';
    return false;
  }
  const contractRaw = contractInput.value.trim();
  const contractRate = contractRaw === '' ? null : Number(contractRaw.replace(',', '.'));
  if (contractRate !== null && (!Number.isFinite(contractRate) || contractRate < 0)) {
    errorEl.textContent = 'Sözleşmedeki artış oranı geçerli bir sayı olmalı.';
    contractInput.focus();
    return false;
  }
  errorEl.textContent = '';

  const legalMax = cap.housingMax;
  const applied = contractRate === null ? legalMax : Math.min(contractRate, legalMax);
  const newRent = rent * (1 + applied / 100);

  $('resultSentence').textContent =
    `${formatYm(cap.renewal)} içinde yenilenen sözleşmede ${formatMoney(rent, 0)} TL olan kira ` +
    `en fazla ${formatMoney(rent * (1 + legalMax / 100))} TL olabilir.`;
  $('statRate').textContent = formatPercent(applied);
  $('statNew').textContent = `${formatMoney(newRent)} ₺`;
  $('statDiff').textContent = `${formatMoney(newRent - rent)} ₺`;
  $('statYear').textContent = `${formatMoney(newRent * 12)} ₺`;

  let note = `Yasal üst sınır ${formatPercent(legalMax)}: ${formatYm(cap.dataMonth)} verisiyle açıklanan 12 aylık ortalama TÜFE değişimi.`;
  if (contractRate !== null && contractRate > legalMax) {
    note += ` Sözleşmedeki ${formatPercent(contractRate)} oranı bu sınırı aştığı için en fazla ${formatPercent(legalMax)} uygulanabilir.`;
  } else if (contractRate !== null && contractRate < legalMax) {
    note += ` Sözleşmedeki oran sınırın altında olduğundan sözleşmedeki ${formatPercent(contractRate)} uygulanır.`;
  }
  if (!cap.avg12.official) note += ' Oran endeks değerlerinden hesaplanmıştır.';
  $('resultNote').textContent = note;
  resultPanel.hidden = false;

  const query: Record<string, string> = { kira: String(rent), ay: cap.renewal };
  if (contractRate !== null) query.sozlesme = String(contractRate);
  writeQuery(query);
  return true;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (run()) resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Varsayılan yenileme ayı: içinde bulunulan ay (listede varsa).
const now = new Date();
const thisMonth = ym(now.getFullYear(), now.getMonth() + 1);
if (hasOption(thisMonth)) renewalSelect.value = thisMonth;

// Paylaşılan bağlantıdan gelindiyse formu doldurup hesapla.
const query = new URLSearchParams(location.search);
const qMonth = query.get('ay');
if (qMonth && hasOption(qMonth)) renewalSelect.value = qMonth;
const qContract = query.get('sozlesme');
if (qContract && Number.isFinite(Number(qContract))) contractInput.value = qContract;
const qRent = digitsOnly(query.get('kira') ?? '');
if (qRent) {
  rentInput.value = withDots(qRent);
  run();
}
