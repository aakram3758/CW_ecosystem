import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise';
import { WifiXIcon } from 'phosphor-react-native/src/icons/WifiX';
import { usePreferences } from '@/providers/preferences';
import { useOnline } from '@/providers/query';
import { Label, Title } from '@/ui/components';

/** A dip shorter than this (a lift, Wi-Fi handing over to mobile data) never covers the screen. */
const DELAY = 1500;

/**
 * No connection: one full screen over the whole app, for both roles and before sign-in.
 *
 * It is drawn over the screens, not instead of them, so a half-filled form is still there when the
 * connection comes back. It leaves by itself then, and React Query refetches on reconnect; the button
 * only asks the phone to check again now.
 */
export function OfflineScreen(): ReactNode {
  const { colors, copy } = usePreferences();
  const online = useOnline();
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (online) { setShown(false); return; }
    const timer = setTimeout(() => { Keyboard.dismiss(); setShown(true); }, DELAY);
    return () => clearTimeout(timer);
  }, [online]);

  // Back would move the page hidden underneath.
  useEffect(() => {
    if (!shown) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [shown]);

  async function retry() {
    setBusy(true);
    // The check can answer at once; the pause lets the spinner be seen, so the press reads as done.
    try { await Promise.all([NetInfo.refresh(), new Promise(resolve => setTimeout(resolve, 800))]); }
    catch { /* still offline: the screen stays */ } finally { setBusy(false); }
  }

  if (!shown) return null;
  return <SafeAreaView accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 28 }]}>
    <View style={{ width: 136, height: 136, borderRadius: 68, backgroundColor: colors.dangerSoft,
      alignItems: 'center', justifyContent: 'center' }}>
      <WifiXIcon size={72} color={colors.dangerText} weight="duotone" />
    </View>
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ gap: 8 }}>
      <Title style={{ fontSize: 24, lineHeight: 32.4, textAlign: 'center' }}>{copy.shared.offlineT}</Title>
      <Label style={{ color: colors.muted, textAlign: 'center' }}>{copy.shared.offlineB}</Label>
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy}
      onPress={() => void retry()} style={({ pressed }) => ({ minHeight: 56, minWidth: 220, borderRadius: 16,
        paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
        backgroundColor: colors.primary, opacity: pressed ? .78 : 1 })}>
      {busy ? <ActivityIndicator size={22} color={colors.onPrimary} />
        : <ArrowClockwiseIcon size={22} color={colors.onPrimary} weight="bold" />}
      <Label style={{ color: colors.onPrimary, fontFamily: 'Tajawal_800ExtraBold', fontSize: 17 }}>{copy.branch.retry}</Label>
    </Pressable>
  </SafeAreaView>;
}
