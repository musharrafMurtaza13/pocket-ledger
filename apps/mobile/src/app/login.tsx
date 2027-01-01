import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { onHero, useTheme } from '@/components/theme';
import { Icon, Press, Rise } from '@/components/ui';
import { signInWithGoogle } from '@/lib/auth';
import { useUser } from '@/lib/ledger';

export default function Login() {
  const { c } = useTheme();
  const again = Boolean(useUser()); // the ledger is open already, only the sync needs a fresh login
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      if ((await signInWithGoogle()) === 'ok') router.replace('/');
    } catch (e) {
      const text = (e as Error).message;
      setError(/network|fetch|abort/i.test(text) ? 'Internet nahi mila. Sirf sign in ke liye internet chahiye, dobara koshish karein.' : text);
    } finally {
      setBusy(false);
    }
  }
  return (
    <LinearGradient colors={c.hero as [string, string, string]} style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
      <Rise style={{ gap: 18, padding: 24, borderRadius: 28, borderWidth: 1, borderColor: onHero.edge, backgroundColor: onHero.glass }}>
        <View style={{ width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: onHero.glass }}>
          <Icon name="wallet-outline" size={28} color={onHero.text} />
        </View>
        <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700', color: onHero.text }}>Pocket Ledger</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: onHero.soft }}>
          Apna kharcha, bank aur logon ka len-den ek jagah. Pehli dafa sign in ke liye internet chahiye, us ke baad app bina internet bhi chalti hai.
        </Text>
        <Press disabled={busy} onPress={() => void signIn()} style={{ minHeight: 54, borderRadius: 18, backgroundColor: '#FFFFFF', flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="logo-google" size={19} color="#0A3D2E" />
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#0A3D2E' }}>{busy ? 'Khul raha hai…' : 'Sign in with Google'}</Text>
        </Press>
        {error && <Text accessibilityRole="alert" style={{ fontSize: 14, lineHeight: 20, color: '#FFD3C4' }}>{error}</Text>}
        {again && <Press onPress={() => router.back()} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: onHero.soft, fontWeight: '600' }}>Baad mein</Text></Press>}
      </Rise>
    </LinearGradient>
  );
}
