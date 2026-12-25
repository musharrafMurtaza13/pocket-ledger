import { formatDay } from './dates';
import { ENTRY_LABELS } from './hints';
import { formatPaisa } from './money';
import type { Statement } from './statement';

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface SlipImage {
  entryId: string;
  /** data:image/jpeg;base64,... */
  dataUri: string;
}

/** A complete printable page. The phone turns it into a PDF; the web uses it for printing. */
export function statementHtml(s: Statement, options: { preparedBy: string; slips?: SlipImage[] }): string {
  const money = (p: number | null) => (p === null ? '' : formatPaisa(p, { prefix: false }));
  const slipNo = new Map<string, number>();
  for (const slip of options.slips ?? []) if (!slipNo.has(slip.entryId)) slipNo.set(slip.entryId, slipNo.size + 1);

  const rows = s.rows
    .map((r) => {
      const no = slipNo.get(r.id);
      const slip = no ? `Slip ${no}` : r.receipts ? 'Slip on file' : '';
      const label = ENTRY_LABELS[r.entry_type].label + (r.state === 'void_entry' ? ' (void)' : r.state === 'voided' ? ' (voided)' : '');
      return `<tr class="${r.state}"><td class="d">${formatDay(r.occurred_on)}</td><td>${label}</td><td>${escapeHtml(r.notes ?? '')}${slip ? `<span class="slip">${slip}</span>` : ''}</td><td class="n">${money(r.out_paisa)}</td><td class="n">${money(r.in_paisa)}</td><td class="n b">${money(r.running_paisa)}</td></tr>`;
    })
    .join('');

  const slips = (options.slips ?? [])
    .filter((x) => /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(x.dataUri))
    .map((x) => `<figure><img src="${x.dataUri}"><figcaption>Slip ${slipNo.get(x.entryId)}</figcaption></figure>`)
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(s.name)} statement</title><style>
@page{size:A4;margin:16mm 14mm}
*{box-sizing:border-box}
body{font-family:Roboto,"Noto Sans","Noto Naskh Arabic",Arial,sans-serif;color:#17211d;font-size:11px;margin:0}
h1{font-size:20px;margin:0 0 2px}
.sub{color:#5a6762;margin:0 0 14px}
.sum{display:flex;border:1px solid #cdd6d1;margin-bottom:14px}
.sum div{flex:1;padding:8px 10px;border-right:1px solid #cdd6d1}.sum div:last-child{border:0}
.sum span{display:block;color:#5a6762;font-size:10px}.sum strong{font-size:13px;font-variant-numeric:tabular-nums}
table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{page-break-inside:avoid}
th{text-align:left;font-size:10px;color:#5a6762;border-bottom:1.5px solid #17211d;padding:5px 6px}
td{padding:6px;border-bottom:1px solid #e4e9e6;vertical-align:top;overflow-wrap:anywhere}
.d{white-space:nowrap}.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.b{font-weight:600}
.voided td,.void_entry td{color:#8a9590}.voided td{text-decoration:line-through}
.slip{display:block;color:#5a6762;font-size:10px}
.close{margin:12px 0;font-size:14px;font-weight:600;text-align:right}
.foot{color:#5a6762;font-size:10px}
.slips{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}figure{margin:0;width:48%;page-break-inside:avoid}
figure img{max-width:100%;max-height:110mm;border:1px solid #cdd6d1}figcaption{font-size:10px;color:#5a6762}
</style></head><body>
<h1>${escapeHtml(s.name)}</h1>
<p class="sub">Account statement, ${formatDay(s.from)} to ${formatDay(s.to)}. Prepared by ${escapeHtml(options.preparedBy)}. All amounts in PKR.</p>
<div class="sum"><div><span>Opening balance</span><strong>${formatPaisa(s.opening_paisa)}</strong></div><div><span>Given</span><strong>${formatPaisa(s.total_out_paisa)}</strong></div><div><span>Received</span><strong>${formatPaisa(s.total_in_paisa)}</strong></div><div><span>Closing balance</span><strong>${formatPaisa(s.closing_paisa)}</strong></div></div>
<table><thead><tr><th>Date</th><th>Type</th><th>Memo</th><th class="n">Given</th><th class="n">Received</th><th class="n">Balance</th></tr></thead>
<tbody>${rows || '<tr><td colspan="6">No entries in these dates.</td></tr>'}</tbody></table>
<p class="close">${escapeHtml(closingLine(s, options.preparedBy))}</p>
${s.hidden_voids ? `<p class="foot">${hiddenVoidsLine(s.hidden_voids)}</p>` : ''}
${slips ? `<div class="slips">${slips}</div>` : ''}
</body></html>`;
}

/** The reader is the other person, so this line names both sides instead of saying "you". */
export function closingLine(s: Statement, preparedBy: string): string {
  if (s.closing_paisa === 0) return 'Account is settled';
  const amount = formatPaisa(Math.abs(s.closing_paisa));
  return s.closing_paisa > 0 ? `${s.name} owes ${preparedBy} ${amount}` : `${preparedBy} owes ${s.name} ${amount}`;
}

export const hiddenVoidsLine = (n: number) =>
  `${n} cancelled ${n === 1 ? 'entry is' : 'entries are'} not shown. The balance is not affected.`;

export function whatsappText(s: Statement, preparedBy: string): string {
  return `${s.name}: statement ${formatDay(s.from)} to ${formatDay(s.to)}. ${closingLine(s, preparedBy)}.`;
}
