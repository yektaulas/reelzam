/** Araç sayfalarında ortak form yardımcıları. */

export const digitsOnly = (s: string) => s.replace(/\D/g, '');
export const withDots = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Tutar alanına yazarken binlik ayraç (nokta) ekler; onInput her değişimde çağrılır. */
export function bindMoneyInput(input: HTMLInputElement, onInput?: () => void) {
  input.addEventListener('input', () => {
    input.value = withDots(digitsOnly(input.value));
    onInput?.();
  });
}

export const readMoney = (input: HTMLInputElement) => Number(digitsOnly(input.value));

export const formatMoney = (n: number, fractionDigits = 2) =>
  n.toLocaleString('tr-TR', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });

export const formatPercent = (n: number) =>
  '%' + n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Sonucu paylaşılabilir kılmak için URL sorgu parametrelerini günceller. */
export function writeQuery(values: Record<string, string>) {
  const url = new URL(location.href);
  for (const [k, v] of Object.entries(values)) url.searchParams.set(k, v);
  history.replaceState(null, '', url);
}

export function bindCopyLink(button: HTMLButtonElement, status: HTMLElement) {
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = 'Kopyalandı.';
    } catch {
      status.textContent = 'Kopyalanamadı; adres çubuğundaki bağlantıyı kullanabilirsiniz.';
    }
  });
}
