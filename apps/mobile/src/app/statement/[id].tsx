import { buildStatement, closingLine, formatPaisa, HINTS, monthRange, toDay, type SlipImage } from '@pocket-ledger/core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useTheme } from '@/components/theme';
import { Boxes, Button, DayField, Hint, Page, Problem, Top } from '@/components/ui';
import { useLedger, useLocal } from '@/lib/ledger';
import { slipDataUri } from '@/lib/receipts';
import { shareStatement } from '@/lib/statement';

const MAX_SLIPS = 10; // keeps the PDF small enough to send on mobile data

export default function StatementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { store, user } = useLedger();
  const { s } = useTheme();
  const today = toDay(new Date());
  const [from, setFrom] = useState(monthRange(today).from);
  const [to, setTo] = useState(today);
  const [withVoided, setWithVoided] = useState(false);
  const [withSlips, setWithSlips] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = useLocal(id, async (db) => ({ name: (await db.accounts()).find((a) => a.id === id)?.name ?? '', rows: await db.accountLedger(id) }));
  if (!data) return <Page><Top back title="Statement" /></Page>;

  const statement = buildStatement({
    name: data.name, entries: data.rows, from, to, includeVoided: withVoided,
    receiptCounts: new Map(data.rows.map((r) => [r.id, r.receipt_count])),
  });

  async function share() {
    if (from > to) return setError('Pehli tareekh doosri tareekh se pehle honi chahiye.');
    setBusy(true);
    setError(null);
    try {
      const slips: SlipImage[] = [];
      if (withSlips) {
        for (const row of statement.rows) {
          if (!row.receipts || slips.length >= MAX_SLIPS) continue;
          for (const dataUri of await slipDataUri(store, row.id)) slips.push({ entryId: row.id, dataUri });
        }
      }
      await shareStatement(statement, user.name, slips.slice(0, MAX_SLIPS));
    } catch (e) {
      setError(`PDF nahi bani: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page>
      <Top back title={`Statement, ${data.name}`} />
      <Hint>{HINTS.statement}</Hint>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <DayField label="From" value={from} onChange={setFrom} />
        <DayField label="To" value={to} onChange={setTo} />
      </View>
      <Option label={`Add slip photos (first ${MAX_SLIPS})`} value={withSlips} onChange={setWithSlips} />
      <Option label="Show voided entries" value={withVoided} onChange={setWithVoided} />
      <Boxes items={[
        { label: 'Opening balance', value: formatPaisa(statement.opening_paisa) },
        { label: 'Closing balance', value: formatPaisa(statement.closing_paisa) },
        { label: 'Given', value: formatPaisa(statement.total_out_paisa) },
        { label: 'Received', value: formatPaisa(statement.total_in_paisa) },
      ]} />
      <Text style={s.label}>{closingLine(statement, user.name)}</Text>
      {error && <Problem>{error}</Problem>}
      <Button icon="logo-whatsapp" label={busy ? 'PDF ban rahi hai…' : 'Share on WhatsApp'} onPress={() => void share()} disabled={busy} />
    </Page>
  );
}

function Option({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c, s } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
      <Text style={s.label}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: c.brand, false: c.rule }} thumbColor="#FFFFFF" />
    </View>
  );
}
