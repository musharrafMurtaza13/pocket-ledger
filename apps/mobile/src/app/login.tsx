import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { color } from '@/components/theme';
import { Button, Hint, Problem, Title } from '@/components/ui';
import { signInWithGoogle } from '@/lib/auth';

export default function Login() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      if ((await signInWithGoogle()) === 'ok') router.replace('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: color.page }}>
      <Title>Pocket Ledger</Title>
      <Hint>Apna kharcha aur logon ka len-den ek jagah likhein. Pehli dafa sign in ke liye internet chahiye, us ke baad app offline bhi chalti hai.</Hint>
      <Button label="Sign in with Google" onPress={() => void signIn()} disabled={busy} />
      {error && <Problem>{error}</Problem>}
    </View>
  );
}
