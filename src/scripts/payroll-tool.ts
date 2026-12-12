import params from '../data/payroll/2026.json';
import { calculateYear, MONTH_NAMES, type PayrollParams, type YearResult } from '../lib/payroll';
import { bindCopyLink, bindMoneyInput, digitsOnly, formatMoney, withDots, writeQuery } from './form-utils';

const p = params as PayrollParams;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = $<HTMLFormElement>('payrollForm');
const amountInput = $<HTMLInputElement>('amount');
const amountLabel = $('amountLabel');
const discountSelect = $<HTMLSelectElement>('discount');
const errorEl = $('payrollError');
const resultPanel = $('payrollResult');
const rowsEl = $('payrollRows');
const totalsEl = $('payrollTotals');
const copyBtn = $<HTMLButtonElement>('copyLink');
const copyStatus = $('copyStatus');

const money = (n: number) => formatMoney(n);
const moneyTl = (n: number) => `${money(n)} ₺`;
const pct = (r: number) => `%${Math.round(r * 100)}`;


type Mode = 'gross' | 'net';
const getMode = (): Mode =>
  (form.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value as Mode) ?? 'gross';

function setMode(mode: Mode) {
  const radio = form.querySelector<HTMLInputElement>(`input[name="mode"][value="${mode}"]`);
  if (radio) radio.checked = true;
  amountLabel.textContent = mode === 'gross' ? 'Aylık Brüt Maaş' : 'Her Ay Almak İstediğiniz Net Maaş';
}

bindMoneyInput(amountInput, () => {
  errorEl.textContent = '';
});

form.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((radio) =>
  radio.addEventListener('change', () => {
    setMode(getMode());
    if (!resultPanel.hidden) run();
  }),
);
discountSelect.addEventListener('change', () => {
  if (!resultPanel.hidden) run();
});

function render(result: YearResult, mode: Mode) {
  const { rows, totals } = result;
  rowsEl.innerHTML = rows
    .map(
      (r) => `<tr>
        <th scope="row">${MONTH_NAMES[r.month - 1]}</th>
        <td>${money(r.gross)}</td>
        <td>${money(r.sgkEmployee + r.unemploymentEmployee)}</td>
        <td>${money(r.taxBase)}</td>
        <td>${money(r.cumulativeTaxBase)}</td>
        <td>${pct(r.bracketRate)}</td>
        <td>${money(r.incomeTax)}</td>
        <td>${money(r.stampTax)}</td>
        <td class="cell-strong">${money(r.net)}</td>
        <td>${money(r.employerCost)}</td>
      </tr>`,
    )
    .join('');
  totalsEl.innerHTML = `<tr>
      <th scope="row">Toplam</th>
      <td>${money(totals.gross)}</td>
      <td>${money(totals.sgkEmployee + totals.unemploymentEmployee)}</td>
      <td>${money(totals.taxBase)}</td>
      <td>–</td>
      <td>–</td>
      <td>${money(totals.incomeTax)}</td>
      <td>${money(totals.stampTax)}</td>
      <td class="cell-strong">${money(totals.net)}</td>
      <td>${money(totals.employerCost)}</td>
    </tr>`;

  const [jan] = rows;
  if (mode === 'gross') {
    $('statFirstLabel').textContent = 'Ocak ayı net';
    $('statFirst').textContent = moneyTl(jan.net);
    $('statAvgLabel').textContent = 'Aylık ortalama net';
    $('statAvg').textContent = moneyTl(totals.net / 12);
  } else {
    $('statFirstLabel').textContent = 'Ocak ayı brüt';
    $('statFirst').textContent = moneyTl(jan.gross);
    $('statAvgLabel').textContent = 'Aylık ortalama brüt';
    $('statAvg').textContent = moneyTl(totals.gross / 12);
  }
  $('statYearNet').textContent = moneyTl(totals.net);
  $('statYearCost').textContent = moneyTl(totals.employerCost);
  resultPanel.hidden = false;
}

function run(): boolean {
  const amount = Number(digitsOnly(amountInput.value));
  const mode = getMode();
  if (!amount) {
    errorEl.textContent = 'Lütfen geçerli bir maaş tutarı girin.';
    amountInput.focus();
    return false;
  }
  const minimum = mode === 'gross' ? p.minWage.gross : p.minWage.net;
  if (amount < minimum) {
    errorEl.textContent = `Tutar ${p.year} asgari ücretinin (${mode === 'gross' ? 'brüt' : 'net'} ${moneyTl(minimum)}) altında. Tam zamanlı çalışan için hesaplama asgari ücretten başlar.`;
    amountInput.focus();
    return false;
  }
  errorEl.textContent = '';
  render(calculateYear(p, { mode, amount, discountId: discountSelect.value }), mode);

  writeQuery({
    mod: mode === 'gross' ? 'brut' : 'net',
    tutar: String(amount),
    indirim: discountSelect.value,
  });
  return true;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (run()) resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

bindCopyLink(copyBtn, copyStatus);

// Paylaşılan bağlantıdan gelindiyse formu doldurup hesapla.
const query = new URLSearchParams(location.search);
const sharedAmount = digitsOnly(query.get('tutar') ?? '');
setMode(query.get('mod') === 'net' ? 'net' : 'gross');
const sharedDiscount = query.get('indirim');
if (sharedDiscount && p.treasuryDiscounts.some((d) => d.id === sharedDiscount)) {
  discountSelect.value = sharedDiscount;
}
if (sharedAmount) {
  amountInput.value = withDots(sharedAmount);
  run();
}
