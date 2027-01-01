import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';

const light = {
  dark: false,
  page: '#F1F5F3', ink: '#111815', soft: '#55615B', rule: '#DBE3DF', brand: '#0B6349', onBrand: '#FFFFFF', tint: '#DCEFE6',
  in: '#0A6B49', inTint: '#DDF2E8', out: '#AB3A1C', outTint: '#FBE6DE', wait: '#7A5200', waitTint: '#FBEBC8',
  /** Panels let the page's colour through: the glass look without a live blur, which is slow on many phones. */
  glass: 'rgba(255,255,255,0.74)', glassEdge: 'rgba(255,255,255,0.95)', bar: 'rgba(255,255,255,0.94)', field: '#FFFFFF',
  hero: ['#12805F', '#0B6349', '#0A3D2E'], wash: ['#BFE3D3', '#DDEEE6', '#F1F5F3'],
};
export type Palette = typeof light;
const dark: Palette = {
  dark: true,
  page: '#0A0B0B', ink: '#F2F5F3', soft: '#A5AFAA', rule: '#2B302E', brand: '#3ECF9A', onBrand: '#04130D', tint: '#14322A',
  in: '#52D9A5', inTint: '#12302A', out: '#FF9474', outTint: '#3A1D14', wait: '#F2C666', waitTint: '#33280F',
  glass: 'rgba(255,255,255,0.065)', glassEdge: 'rgba(255,255,255,0.13)', bar: 'rgba(20,24,23,0.96)', field: '#121514',
  hero: ['#15735A', '#0F5A44', '#0B2F25'], wash: ['#0F4535', '#0B231C', '#0A0B0B'],
};
/** On the green card, in both themes. */
export const onHero = { text: '#FFFFFF', soft: '#C9E4D9', glass: 'rgba(255,255,255,0.13)', edge: 'rgba(255,255,255,0.24)' };

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'theme';
const makeStyles = (c: Palette) => StyleSheet.create({
  title: { fontSize: 26, fontWeight: '700', color: c.ink, letterSpacing: -0.4 },
  heading: { fontSize: 17, fontWeight: '700', color: c.ink },
  text: { fontSize: 15, color: c.ink },
  hint: { fontSize: 14, color: c.soft, lineHeight: 20 },
  small: { fontSize: 12.5, color: c.soft },
  label: { fontSize: 14, fontWeight: '600', color: c.ink },
  money: { fontVariant: ['tabular-nums'] },
  glass: { backgroundColor: c.glass, borderWidth: 1, borderColor: c.glassEdge, borderRadius: 20 },
  input: { minHeight: 50, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: c.rule, backgroundColor: c.field, fontSize: 16, color: c.ink },
});
type Theme = { c: Palette; s: ReturnType<typeof makeStyles>; choice: ThemeChoice; choose: (t: ThemeChoice) => void };
const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  // Read before the first frame, so the app never flashes in the wrong theme.
  const [choice, setChoice] = useState<ThemeChoice>(() => (SecureStore.getItem(KEY) as ThemeChoice | null) ?? 'system');
  const isDark = choice === 'system' ? system === 'dark' : choice === 'dark';
  const theme = useMemo<Theme>(() => {
    const c = isDark ? dark : light;
    return { c, s: makeStyles(c), choice, choose: (t) => { setChoice(t); void SecureStore.setItemAsync(KEY, t); } };
  }, [isDark, choice]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}
export const useTheme = (): Theme => useContext(ThemeContext)!;
