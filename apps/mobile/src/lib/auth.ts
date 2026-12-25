import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabase';

/** Google sign-in in a system browser tab. PKCE means a stolen redirect link is useless on its own. */
export async function signInWithGoogle(): Promise<'ok' | 'cancelled'> {
  const redirectTo = Linking.createURL('login');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return 'cancelled';

  const params = Linking.parse(result.url).queryParams ?? {};
  if (typeof params.code !== 'string') {
    throw new Error('Sign in did not work. If you are new here, ask the owner to add your Google email first.');
  }
  const exchanged = await supabase.auth.exchangeCodeForSession(params.code);
  if (exchanged.error) throw exchanged.error;
  return 'ok';
}
