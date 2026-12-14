import { useEffect } from 'react';
import { I18nManager } from 'react-native';
import { Stack } from 'expo-router';
import { AppProviders } from '@/providers/app';
import { usePreferences } from '@/providers/preferences';
import { AppAlertHost } from '@/ui/app-alert';
import { OfflineScreen } from '@/ui/offline-screen';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Tajawal_400Regular,
  Tajawal_500Medium,
  Tajawal_700Bold,
  Tajawal_800ExtraBold,
} from '@expo-google-fonts/tajawal';

// Arabic first, so the app starts right-to-left. React Native reads the direction once at startup,
// so on a fresh install this lands after one reload — and switching language at runtime needs a
// reload too. That belongs to the language provider, not here.
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Tajawal_400Regular,
    Tajawal_500Medium,
    Tajawal_700Bold,
    Tajawal_800ExtraBold,
  });

  useEffect(() => {
    // Hide on an error too: a missing font should not leave the user staring at the splash.
    if (fontsLoaded || fontError) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <AppProviders>
      <ThemedStack />
      <OfflineScreen />
      <AppAlertHost />
    </AppProviders>
  );
}

// Without a theme the navigator paints its default light gray behind every screen, which shows
// through whenever a screen is still fading in — a flash, worst in dark mode.
function ThemedStack() {
  const { colors } = usePreferences();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
