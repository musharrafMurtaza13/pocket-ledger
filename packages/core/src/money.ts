/** Money is always an integer number of paisa. Rupees exist only as text on screen. */

const MAX_PAISA = 100_000_000_000_000; // same limit as the database check

/** "100,000" -> 10000000. Returns null for anything that is not a clean positive amount. */
export function parseRupees(input: string): number | null {
  const text = input.replace(/[,\s]/g, '').replace(/^rs\.?/i, '');
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const paisa = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return paisa > 0 && paisa <= MAX_PAISA ? paisa : null;
}

/** Like parseRupees, but a bank balance may also be zero. */
export const parseBalance = (input: string): number | null => (/^\s*0+(\.0{1,2})?\s*$/.test(input) ? 0 : parseRupees(input));

/** 10000000 -> "Rs. 100,000". Paisa are shown only when there are any. */
export function formatPaisa(paisa: number, options: { prefix?: boolean } = {}): string {
  const abs = Math.abs(paisa);
  const rupees = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rest = abs % 100;
  const body = rest ? `${rupees}.${String(rest).padStart(2, '0')}` : rupees;
  return `${paisa < 0 ? '-' : ''}${options.prefix === false ? '' : 'Rs. '}${body}`;
}
