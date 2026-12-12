/**
 * Push notifications: the rows in `public.notifications` also pop up on the phone, app open or closed.
 *
 * The phone registers its Expo push token after sign-in and removes it at sign-out; the database hands each
 * new notification to the `push` Edge Function, which sends it through Expo (migration 26). Nothing here
 * throws: no permission, Expo Go (which has no remote push on Android) or no network just means no pop-ups,
 * and the in-app list works as before.
 *
 * Push needs native code, so it reaches a phone only with a new build, never with an OTA update.
 */

import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { supabase } from '@/data/supabase';

// A notification that arrives while the app is open still shows its banner.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let registered: string | null = null;

/**
 * Asks for permission (once: a refusal is not asked again) and registers this phone for the signed-in account.
 * Called when a branch or driver lands in the app, and again when the language changes, so pop-ups follow it.
 */
export async function registerPush(language: 'ar' | 'en') {
  try {
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
    // Before the permission request: Android 13+ shows its prompt only once a channel exists. High importance
    // is what makes Android show it as a pop-up rather than only an icon in the status bar.
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default',
      { name: 'Clouds Water', importance: Notifications.AndroidImportance.HIGH });
    const permission = await Notifications.getPermissionsAsync();
    const granted = permission.granted || (permission.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
    if (!granted) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: Constants.expoConfig?.extra?.eas?.projectId });
    const { error } = await supabase.rpc('register_push_token',
      { p_token: data, p_platform: Platform.OS === 'ios' ? 'ios' : 'android', p_language: language });
    if (!error) registered = data;
  } catch { /* no pop-ups on this phone */ }
}

/**
 * Before signing out, while the session can still call the RPC, so the next account on this phone gets none of
 * these. Gives up after 5 s so a bad connection never holds the sign-out; a token left behind moves to the next
 * account that registers it, and stops at once for an account ops deactivates.
 */
export async function unregisterPush() {
  const token = registered;
  if (!token) return;
  registered = null;
  const call = supabase.rpc('unregister_push_token', { p_token: token }).then(() => {}, () => {});
  await Promise.race([call, new Promise(resolve => setTimeout(resolve, 5000))]);
}

/** What a tapped notification points at, from the `data` the `push` function attached. */
export type PushTarget = { notificationId: number | null; requestId: string | null };

/**
 * Tapping a notification opens the app; this hands its target to the role's app once `ready`. Also covers a
 * tap that cold-started the app. Each tap is handled once: the response is cleared before `open` runs.
 */
export function usePushTap(ready: boolean, open: (target: PushTarget) => void) {
  const response = Notifications.useLastNotificationResponse();
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (!response || !ready || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    Notifications.clearLastNotificationResponse();
    const data = response.notification.request.content.data ?? {};
    openRef.current({
      notificationId: typeof data.notificationId === 'number' ? data.notificationId : null,
      requestId: typeof data.requestId === 'string' ? data.requestId : null,
    });
  }, [response, ready]);
}
