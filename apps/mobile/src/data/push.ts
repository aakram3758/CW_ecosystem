/**
 * Push notifications: the rows in `public.notifications` also pop up on the phone, app open or closed.
 *
 * Permission is asked the first time the app opens, before sign-in (`askPushPermission`, from `AppProviders`).
 * The phone registers its Expo push token after sign-in and removes it at sign-out; the database hands each
 * new notification to the `push` Edge Function, which sends it through Expo (migration 26). Tapping one just
 * opens the app on its normal screen. Nothing here throws: no permission, Expo Go (which has no remote push
 * on Android) or no network just means no pop-ups, and the in-app list works as before.
 *
 * Push needs native code, so it reaches a phone only with a new build, never with an OTA update.
 */

import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { supabase } from '@/data/supabase';

// A notification that arrives while the app is open still shows its banner.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const unsupported = () => Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * When the app opens: asks while permission is missing and the system still allows asking. So the first launch
 * asks, and after one refusal Android may allow a second ask on a later launch, then stops it; iOS asks once.
 * Not `status === 'undetermined'`: a fresh Android 13+ install already reports `denied`, before anyone was asked.
 * To ask at another moment, call this from there instead of `AppProviders`.
 */
let asking: Promise<void> | null = null;
export function askPushPermission() {
  asking ??= ask();
  return asking;
}
async function ask() {
  try {
    if (unsupported()) return;
    // Before the request: Android 13+ shows its prompt only once a channel exists. High importance is what
    // makes Android show a notification as a pop-up rather than only an icon in the status bar.
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default',
      { name: 'Clouds Water', importance: Notifications.AndroidImportance.HIGH });
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) await Notifications.requestPermissionsAsync();
  } catch { /* no pop-ups on this phone */ }
}

let registered: string | null = null;

/**
 * Registers this phone for the signed-in account, when permission was given; it never asks. Called when a
 * branch or driver lands in the app, and again when the language changes, so pop-ups follow it.
 */
export async function registerPush(language: 'ar' | 'en') {
  try {
    await asking; // a prompt still on screen is answered first
    if (unsupported() || !(await Notifications.getPermissionsAsync()).granted) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: Constants.expoConfig?.extra?.eas?.projectId });
    const { error } = await supabase.rpc('register_push_token',
      { p_token: data, p_language: language, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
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
