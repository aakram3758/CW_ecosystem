/**
 * The privacy policy and the account-deletion request — what Apple and Google ask every app with
 * accounts to offer.
 *
 * The policy is a static page on the dashboard's Vercel site (`apps/dashboard/public/privacy.html`).
 *
 * Deleting an account is not done from the app: nothing here touches the database. The button
 * opens a ready email to the company asking for the deletion, and the Operations team deletes the
 * account by hand, as the policy says.
 */
import { Alert, Linking } from 'react-native';
import type { Copy } from '@/i18n/copy';

export const PRIVACY_URL = 'https://cloudswater-dashboard-claude.vercel.app/privacy.html';
export const CONTACT_EMAIL = 'sultan@cloudswater.co';

export function openPrivacy() {
  void Linking.openURL(PRIVACY_URL).catch(() => {});
}

/** Opens the mail app with the deletion request filled in; `account` says which account it is. */
export function requestAccountDeletion(account: string, copy: Copy) {
  const t = copy.shared;
  const url = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t.deleteSubject)}`
    + `&body=${encodeURIComponent(`${t.deleteBody}\n\n${account}`)}`;
  void Linking.openURL(url).catch(() =>
    Alert.alert(t.deleteAccount, `${t.deleteNoMail}\n${CONTACT_EMAIL}`, [{ text: copy.branch.close }]));
}
