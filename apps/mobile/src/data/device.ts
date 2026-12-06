/**
 * The camera, the photo library and the GPS, behind three functions that never throw and never
 * talk to the user.
 *
 * Both screens that need them already know what to draw for every outcome, so what they want back
 * is a result they can switch on — not a promise that rejects, and not an `Alert` raised from
 * under them. `'denied'` and `'failed'` are separate because they are different sentences: one
 * sends the user to their phone settings, the other just asks them to try again.
 *
 * **Nothing here uploads or persists.** A photo comes back as a local file URI and a location as
 * two numbers; both live in the screen's state until the user submits, and submitting is still
 * mock. Phase B is what writes either of them anywhere.
 *
 * Built to `briefs/04-splash-onboarding-device.md`.
 */

import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Platform } from 'react-native';

/** A photo the user picked, as a local `file://` URI, with the size the picker reported. */
export type Photo = { uri: string; width: number; height: number };


export type PhotoResult =
  | { ok: true; photo: Photo }
  /** The user backed out of the camera or the picker. Say nothing; this is not an error. */
  | { ok: false; reason: 'cancelled' }
  /** Permission refused. The screen shows `camDenied` or `galDenied` and points at settings. */
  | { ok: false; reason: 'denied' }
  /** Anything else — no camera on the device, the picker crashed. The screen shows `photoFail`. */
  | { ok: false; reason: 'failed' };

export type LocationResult =
  | { ok: true; lat: number; lng: number }
  /** Permission refused. The screen shows `locDenied` and leaves the pin where it was. */
  | { ok: false; reason: 'denied' }
  /** Location services are off on the phone. The screen shows `locOff`. */
  | { ok: false; reason: 'off' }
  /** No fix in time. The screen shows `locFailed`. */
  | { ok: false; reason: 'failed' };

/**
 * Opens the camera. Asks for the camera permission first with
 * `ImagePicker.requestCameraPermissionsAsync()`, and returns `'denied'` rather than asking twice
 * if the user says no — the second ask never shows a prompt on either platform, it just returns
 * denied again, so a retry button that silently does nothing is worse than a sentence.
 *
 * `allowsEditing: false` (the branch photographs a scale, not a portrait), `quality: 0.7`, and no
 * `base64` — the file URI is all phase B needs to upload from.
 */
export async function takePhoto(): Promise<PhotoResult> {
  try {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { ok: false, reason: 'denied' };
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: false, quality: .7, base64: false });
    if (result.canceled) return { ok: false, reason: 'cancelled' };
    const asset = result.assets[0];
    if (!asset?.uri) return { ok: false, reason: 'failed' };
    return { ok: true, photo: { uri: asset.uri, width: asset.width, height: asset.height } };
  } catch { return { ok: false, reason: 'failed' }; }
}

/** The same, from the photo library: `requestMediaLibraryPermissionsAsync` then `launchImageLibraryAsync`, images only. */
export async function pickPhoto(): Promise<PhotoResult> {
  try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return { ok: false, reason: 'denied' };
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: .7, base64: false });
    if (result.canceled) return { ok: false, reason: 'cancelled' };
    const asset = result.assets[0];
    if (!asset?.uri) return { ok: false, reason: 'failed' };
    return { ok: true, photo: { uri: asset.uri, width: asset.width, height: asset.height } };
  } catch { return { ok: false, reason: 'failed' }; }
}

/** The promise's value, or null if it rejects or takes longer than `ms`. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise.catch(() => null),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); })]);
  } finally { clearTimeout(timer); }
}

function toResult(position: Location.LocationObject | null): LocationResult {
  const coords = position?.coords;
  return coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
    ? { ok: true, lat: coords.latitude, lng: coords.longitude } : { ok: false, reason: 'failed' };
}

/**
 * One position, foreground only and once: the branch sets its pin while standing in the branch
 * and never again, so nothing here watches a position or runs in the background.
 *
 * Fastest answer first, because waiting for satellites indoors can take far longer than a person
 * will wait:
 * 1. Location services off: on Android, the system's own "turn on location" dialog; still off
 *    (or on iOS, which has no such dialog) returns `'off'`.
 * 2. A fix the phone already has from the last two minutes, good to 50 m: instant.
 * 3. A GPS fix (`Accuracy.High`), given 8 seconds.
 * 4. Wi-Fi and the mobile network (`Accuracy.Balanced`), given 7 more, then any fix from the last
 *    ten minutes. The branch drags the pin onto its door on the map either way.
 */
export async function currentLocation(): Promise<LocationResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { ok: false, reason: 'denied' };
    if (!(await Location.hasServicesEnabledAsync())) {
      if (Platform.OS === 'android') await Location.enableNetworkProviderAsync().catch(() => {});
      if (!(await Location.hasServicesEnabledAsync())) return { ok: false, reason: 'off' };
    }
    const recent = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 50 }).catch(() => null);
    if (recent) return toResult(recent);
    const precise = await within(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 8000);
    if (precise) return toResult(precise);
    const rough = await within(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 7000)
      ?? await Location.getLastKnownPositionAsync({ maxAge: 600_000 }).catch(() => null);
    return toResult(rough);
  } catch { return { ok: false, reason: 'failed' }; }
}
