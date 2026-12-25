import { statementFileName, statementHtml, type SlipImage, type Statement } from '@pocket-ledger/core';
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Makes the PDF on the phone and opens the share sheet, where the user picks WhatsApp. */
export async function shareStatement(statement: Statement, preparedBy: string, slips: SlipImage[]): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: statementHtml(statement, { preparedBy, slips }) });

  // Old statements are cleared here and not after sharing, because WhatsApp
  // may still be reading the file when the share sheet closes.
  const dir = new Directory(Paths.cache, 'statements');
  if (dir.exists) dir.delete();
  dir.create();
  const file = new File(dir, statementFileName(statement));
  await new File(uri).move(file);

  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'WhatsApp par bhejein' });
}
