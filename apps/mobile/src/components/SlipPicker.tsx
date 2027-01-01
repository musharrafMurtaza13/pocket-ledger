import type { NewSlip } from '@pocket-ledger/core';
import { Image } from 'expo-image';
import { Text, View } from 'react-native';
import { getSlip } from '@/lib/receipts';
import { useTheme } from './theme';
import { Button } from './ui';

export const SlipButtons = ({ onSlip, onError }: { onSlip: (slip: NewSlip) => void; onError: (message: string) => void }) => {
  const take = (source: 'camera' | 'gallery') =>
    void getSlip(source).then((slip) => slip && onSlip(slip), (e: Error) => onError(e.message));
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <Button grow kind="quiet" icon="camera-outline" label="Camera" onPress={() => take('camera')} />
      <Button grow kind="quiet" icon="image-outline" label="Gallery" onPress={() => take('gallery')} />
    </View>
  );
};

export function SlipPicker({ slip, onSlip, onError }: { slip: NewSlip | null; onSlip: (slip: NewSlip | null) => void; onError: (message: string) => void }) {
  const { s } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>Slip photo (optional)</Text>
      {slip ? (
        <>
          <Image source={{ uri: slip.localUri }} accessibilityLabel="Slip" style={{ height: 180, borderRadius: 16 }} contentFit="contain" />
          <Button kind="quiet" icon="close" label="Photo hatayein" onPress={() => onSlip(null)} />
        </>
      ) : <SlipButtons onSlip={onSlip} onError={onError} />}
    </View>
  );
}
