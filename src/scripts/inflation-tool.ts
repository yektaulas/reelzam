import cpiData from '../data/cpi.json';
import {
  firstMonth,
  formatYm,
  hasMonth,
  inflationBetween,
  latestMonth,
  ym,
  type CpiData,
  type YearMonth,
} from '../lib/cpi';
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

const form = $<HTMLFormElement>('inflationForm');
const amountInput = $<HTMLInputElement>('amount');
const errorEl = $('formError');
const resultPanel = $('result');
const pickers = {
  from: { month: $<HTMLSelectElement>('fromMonth'), year: $<HTMLSelectElement>('fromYear') },
  to: { month: $<HTMLSelectElement>('toMonth'), year: $<HTMLSelectElement>('toYear') },
};

const readYm = (key: keyof typeof pickers): YearMonth =>
  ym(Number(pickers[key].year.value), Number(pickers[key].month.value));

function setYm(key: keyof typeof pickers, value: YearMonth) {
  const [y, m] = value.split('-');
  pickers[key].year.value = String(Number(y));
  pickers[key].month.value = String(Number(m));
}

bindMoneyInput(amountInput, () => (errorEl.textContent = ''));
bindCopyLink($<HTMLButtonElement>('copyLink'), $('copyStatus'));

function run(): boolean {
  const amount = readMoney(amountInput);
  const from = readYm('from');
  const to = readYm('to');

  if (!amount) {
    errorEl.textContent = 'Lütfen geçerli bir tutar girin.';
    amountInput.focus();
    return false;
  }
  for (const [label, value] of [['Başlangıç', from], ['Bitiş', to]] as const) {
    if (!hasMonth(cpi, value)) {
      errorEl.textContent = `${label} için veri yok. Veriler ${formatYm(firstMonth(cpi))} – ${formatYm(latestMonth(cpi))} dönemini kapsar.`;
      return false;
    }
  }
  if (from > to) {
    errorEl.textContent = 'Başlangıç ayı bitiş ayından sonra olamaz.';
    return false;
  }
  errorEl.textContent = '';

  const r = inflationBetween(cpi, from, to);
  const value = amount * r.ratio;
  $('resultSentence').textContent =
    `${formatYm(from)} tarihindeki ${formatMoney(amount, 0)} TL, ${formatYm(to)} tarihinde ` +
    `${formatMoney(value)} TL'nin alım gücüne denk gelir.`;
  $('statValue').textContent = `${formatMoney(value)} ₺`;
  $('statTotal').textContent = formatPercent(r.totalPercent);
  $('statAnnual').textContent =
    r.annualizedPercent === null ? '12 aydan kısa' : formatPercent(r.annualizedPercent);
  $('statLoss').textContent = formatPercent((1 - 1 / r.ratio) * 100);
  resultPanel.hidden = false;

  writeQuery({ tutar: String(amount), baslangic: from, bitis: to });
  return true;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (run()) resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Paylaşılan bağlantıdan gelindiyse formu doldurup hesapla.
const query = new URLSearchParams(location.search);
const isYm = (v: string | null): v is YearMonth => !!v && /^\d{4}-\d{2}$/.test(v) && hasMonth(cpi, v);
const qFrom = query.get('baslangic');
const qTo = query.get('bitis');
if (isYm(qFrom)) setYm('from', qFrom);
if (isYm(qTo)) setYm('to', qTo);
const qAmount = digitsOnly(query.get('tutar') ?? '');
if (qAmount) {
  amountInput.value = withDots(qAmount);
  run();
}
