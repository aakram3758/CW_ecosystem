/**
 * Push notifications: the rows in `public.notifications` also pop up on the phone, app open or closed.
 *
 * The phone registers its Expo push token after sign-in and removes it at sign-out; the database posts each
 * new notification to Expo itself (migration 26). Nothing here throws: no permission, Expo Go (which has no
 * remote push on Android) or no network just means no pop-ups, and the in-app list works as before.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { supabase } from '@/data/supabase';

// A notification that arrives while the app is open still shows its banner.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let registered: string | null = null;

export async function registerPush(language: 'ar' | 'en') {
  try {
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
    // High importance is what makes Android show it as a pop-up rather than only an icon in the status bar.
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default',
      { name: 'Clouds Water', importance: Notifications.AndroidImportance.HIGH });
    const permission = await Notifications.getPermissionsAsync();
    const granted = permission.granted || (permission.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
    if (!granted) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: Constants.expoConfig?.extra?.eas?.projectId });
    const { error } = await supabase.rpc('register_push_token', { p_token: data, p_language: language });
    if (!error) registered = data;
  } catch { /* no pop-ups on this phone */ }
}

/** Before signing out, while the session can still call the RPC, so the next account on this phone gets none of these. */
export async function unregisterPush() {
  const token = registered;
  if (!token) return;
  registered = null;
  try { await supabase.rpc('unregister_push_token', { p_token: token }); } catch { /* the token moves to the next account that registers it */ }
}

/** Tapping a notification opens the app; this then opens its notifications page. */
export function useOpenFromPush(open: () => void) {
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response) return;
    open();
    Notifications.clearLastNotificationResponse();
  }, [response]); // only a new tap opens the page
}
