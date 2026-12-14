import { useState } from 'react';
import { View } from 'react-native';
import { changeOwnPassword, PasswordError, passwordRules } from '@/data/auth-api';
import { errorMessage } from '@/data/errors';
import { usePreferences } from '@/providers/preferences';
import { Button, Card, ErrorLine, Field, Label, Screen, Title } from './visual';
import { Icon } from './icons';
import { useDriver } from './state';
import { Footer, IconButton, Muted, Tile, styles, useDriverFormat } from './shared';

/** Voluntary change stays inside the driver app: /change-password only admits a mandatory change. */
export function PasswordScreen() {
  const data = useDriver(); const { copy } = usePreferences(); const { t, colors } = useDriverFormat();
  const [current, setCurrent] = useState(''); const [password, setPassword] = useState(''); const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false); const [showErr, setShowErr] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const rules = [...passwordRules(password, confirmation), current.length > 0];
  // Current-password and saved copy is already shared with the branch's voluntary page.
  const labels = [t.rule8, t.ruleNum, t.ruleMatch, copy.branch.r0];
  const wrongCurrent = error instanceof PasswordError && error.code === 'WRONG_PASSWORD';
  async function save() {
    if (busy) return;
    if (!rules.every(Boolean)) { setShowErr(true); return; }
    setBusy(true); setError(null);
    try { await changeOwnPassword(current, password); data.showToast(copy.branch.passSaved); data.back(); }
    catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <Screen contentStyle={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: 24, gap: 22 }} footer={<Footer style={{ paddingHorizontal: 20 }}>
    {/* Not under the rules card, where the footer hid it and a refused change looked like nothing happened. A wrong current password shows under its own field instead. */}
    {error && !wrongCurrent ? <ErrorLine>{errorMessage(error, copy, 'driver')}</ErrorLine> : null}
    <Button endIcon="fwd" fontSize={18} busy={busy} disabled={busy || !rules.every(Boolean)} label={busy ? copy.branch.saving : t.saveContinue} onPress={() => void save()} style={{ minHeight: 58, borderRadius: 16 }} />
  </Footer>}>
    <IconButton icon="back" label={t.back} onPress={data.back} disabled={busy} />
    <Tile icon="password" size={64} radius={20} iconSize={34} color={colors.accent} background={colors.accentSoft} />
    <View style={{ gap: 8 }}><Title style={{ fontSize: 26, lineHeight: 33.8 }}>{t.cpTitle}</Title><Muted style={{ fontSize: 16 }}>{t.cpSubChange}</Muted></View>
    <Field label={copy.branch.curPass} value={current} onChangeText={value => { setCurrent(value); if (wrongCurrent) setError(null); }} password autoComplete="current-password"
      autoCapitalize="none" autoCorrect={false} editable={!busy} style={{ height: 60, paddingHorizontal: 16, paddingVertical: 0, fontFamily: 'Tajawal_800ExtraBold', fontSize: 24, lineHeight: undefined, letterSpacing: 10, textAlign: 'center', writingDirection: 'ltr' }} error={showErr && !current ? copy.branch.r0 : wrongCurrent ? errorMessage(error, copy, 'driver') : undefined} />
    <Field label={t.newPw} placeholder="••••••" value={password} onChangeText={setPassword} password autoComplete="new-password"
      autoCapitalize="none" autoCorrect={false} editable={!busy} style={{ height: 60, paddingHorizontal: 16, paddingVertical: 0, fontFamily: 'Tajawal_800ExtraBold', fontSize: 24, lineHeight: undefined, letterSpacing: 10, textAlign: 'center', writingDirection: 'ltr' }} error={showErr && (!rules[0] || !rules[1]) ? !rules[0] ? t.rule8 : t.ruleNum : undefined} />
    <Field label={t.confirmPw} placeholder="••••••" value={confirmation} onChangeText={setConfirmation} password autoComplete="new-password"
      autoCapitalize="none" autoCorrect={false} editable={!busy} style={{ height: 60, paddingHorizontal: 16, paddingVertical: 0, fontFamily: 'Tajawal_800ExtraBold', fontSize: 24, lineHeight: undefined, letterSpacing: 10, textAlign: 'center', writingDirection: 'ltr', borderColor: confirmation.length && !rules[2] ? colors.danger : colors.line }} onSubmitEditing={() => void save()} error={showErr && !rules[2] ? copy.shared.passwordMismatch : undefined} />
    <Card style={{ padding: 16, borderRadius: 18, gap: 12 }}>{rules.map((checked, i) => <View key={i} accessible accessibilityRole="checkbox"
      accessibilityState={{ checked }} accessibilityLabel={labels[i]} style={[styles.row, { gap: 10 }]}>
      <Icon name={checked ? 'check-circle' : 'circle-dashed'} weight={checked ? 'fill' : 'duotone'} size={22} color={checked ? colors.success : colors.muted} />
      <Label style={[styles.bold, styles.grow, { fontSize: 15, color: checked ? colors.success : colors.muted }]}>{labels[i]}</Label></View>)}</Card>
  </Screen>;
}
