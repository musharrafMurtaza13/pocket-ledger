import {
  closingLine, ENTRY_LABELS, formatDay, formatPaisa, hiddenVoidsLine, statementFileName, statementHtml, whatsappText,
  type Statement,
} from '@pocket-ledger/core';

/** jsPDF's built-in fonts cover Latin text only. Urdu script would come out as wrong symbols. */
export function needsPrintRoute(s: Statement, preparedBy: string): boolean {
  return [s.name, preparedBy, ...s.rows.map((r) => r.notes ?? '')].some((t) => /[^\n\r\t\u0020-\u007e\u00a0-\u00ff]/.test(t));
}

async function makePdf(s: Statement, preparedBy: string): Promise<File> {
  // Loaded only when someone asks for a PDF.
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const money = (p: number | null) => (p === null ? '' : formatPaisa(p, { prefix: false }));

  doc.setFont('helvetica', 'bold').setFontSize(16).text(s.name, 14, 20, { maxWidth: 182 });
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90)
    .text(`Account statement, ${formatDay(s.from)} to ${formatDay(s.to)}. Prepared by ${preparedBy}. All amounts in PKR.`, 14, 27, { maxWidth: 182 });

  autoTable(doc, {
    startY: 34,
    theme: 'grid',
    styles: { fontSize: 9, textColor: 25, lineColor: 210 },
    headStyles: { fillColor: false, textColor: 90, fontStyle: 'normal' },
    head: [['Opening balance', 'Given', 'Received', 'Closing balance']],
    body: [[s.opening_paisa, s.total_out_paisa, s.total_in_paisa, s.closing_paisa].map((p) => formatPaisa(p))],
    bodyStyles: { fontStyle: 'bold', fontSize: 11 },
  });
  const afterSummary = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  autoTable(doc, {
    startY: afterSummary + 6,
    theme: 'plain',
    styles: { fontSize: 9, textColor: 25, overflow: 'linebreak', cellPadding: 1.8 },
    headStyles: { textColor: 90, lineWidth: { bottom: 0.4 }, lineColor: 25 },
    bodyStyles: { lineWidth: { bottom: 0.1 }, lineColor: 220 },
    head: [['Date', 'Type', 'Memo', 'Given', 'Received', 'Balance']],
    body: s.rows.length
      ? s.rows.map((r) => [
          formatDay(r.occurred_on),
          ENTRY_LABELS[r.entry_type].label + (r.state === 'posted' ? '' : r.state === 'voided' ? ' (voided)' : ' (void)'),
          [r.notes, r.receipts ? 'Slip on file' : null].filter(Boolean).join('\n'),
          money(r.out_paisa), money(r.in_paisa), money(r.running_paisa),
        ])
      : [[{ content: 'No entries in these dates.', colSpan: 6 }]],
    columnStyles: {
      0: { cellWidth: 24 }, 1: { cellWidth: 24 },
      3: { halign: 'right', cellWidth: 26 }, 4: { halign: 'right', cellWidth: 26 }, 5: { halign: 'right', cellWidth: 28, fontStyle: 'bold' },
    },
    didParseCell: (d) => {
      if (d.section === 'head' && d.column.index >= 3) d.cell.styles.halign = 'right';
    },
  });

  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  if (y > 275) {
    doc.addPage();
    y = 20;
  }
  doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(25).text(closingLine(s, preparedBy), 196, y, { align: 'right', maxWidth: 182 });
  if (s.hidden_voids) doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(90).text(hiddenVoidsLine(s.hidden_voids), 14, y + 8);

  return new File([doc.output('blob')], statementFileName(s), { type: 'application/pdf' });
}

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled' | 'printing';

/**
 * Phones and many desktops: the system share sheet, where the user picks WhatsApp.
 * Elsewhere: download the file and open WhatsApp with the summary text, because a
 * web page cannot attach a file to WhatsApp by itself.
 */
export async function shareStatement(s: Statement, preparedBy: string): Promise<ShareOutcome> {
  if (needsPrintRoute(s, preparedBy)) {
    printStatement(s, preparedBy);
    return 'printing';
  }
  const file = await makePdf(s, preparedBy);
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // Some browsers refuse if making the file took too long after the click. Fall through.
    }
  }
  download(file);
  window.open(`https://wa.me/?text=${encodeURIComponent(whatsappText(s, preparedBy))}`, '_blank', 'noopener');
  return 'downloaded';
}

export async function downloadStatement(s: Statement, preparedBy: string): Promise<ShareOutcome> {
  if (needsPrintRoute(s, preparedBy)) {
    printStatement(s, preparedBy);
    return 'printing';
  }
  download(await makePdf(s, preparedBy));
  return 'downloaded';
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The browser's own "Save as PDF" draws every script correctly, Urdu included. */
function printStatement(s: Statement, preparedBy: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  frame.srcdoc = statementHtml(s, { preparedBy });
  frame.onload = () => {
    frame.contentWindow!.onafterprint = () => frame.remove();
    frame.contentWindow!.print();
  };
  document.body.append(frame);
}
