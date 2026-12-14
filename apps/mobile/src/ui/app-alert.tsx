import { useEffect, useState, type ReactNode } from 'react';
import { Modal, View } from 'react-native';
import { usePreferences } from '@/providers/preferences';
import { Button, Icon, Label, Title } from '@/ui/components';
import { softFill } from '@/ui/tokens';

type AppAlert = { title: string; body?: string; tone?: 'success' | 'info' };

let present: ((alert: AppAlert) => void) | null = null;

/**
 * A message in the app's own design, in place of the system's grey `Alert.alert` box. `AppAlertHost`
 * draws it from the root, so it stays up while the screen that raised it is replaced.
 *
 * Not for a screen with a `Sheet` open: iOS shows one Modal at a time.
 */
export function showAppAlert(alert: AppAlert) { present?.(alert); }

export function AppAlertHost(): ReactNode {
  const { colors, copy, language, theme } = usePreferences();
  const [alert, setAlert] = useState<AppAlert | null>(null);
  useEffect(() => { present = setAlert; return () => { present = null; }; }, []);
  if (!alert) return null;
  const success = alert.tone === 'success';
  const color = success ? colors.success : colors.primary;
  const close = () => setAlert(null);
  // A Modal is outside the tree that sets the direction, so it repeats it (see `Sheet`).
  return <Modal transparent statusBarTranslucent animationType="fade" onRequestClose={close}>
    <View style={{ flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center',
      padding: 24, direction: language === 'ar' ? 'rtl' : 'ltr' }}>
      <View accessibilityViewIsModal accessibilityRole="alert" style={{ width: '100%', maxWidth: 380,
        backgroundColor: colors.surface, borderRadius: 28, padding: 24, paddingTop: 32, gap: 24,
        shadowColor: colors.overlayShadow, shadowOffset: { width: 0, height: 12 },
        shadowOpacity: theme === 'dark' ? .35 : .16, shadowRadius: 30, elevation: 8 }}>
        <View style={{ alignItems: 'center', gap: 16 }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center',
            backgroundColor: success ? colors.successSoft : colors.primarySoft }}>
            <Icon name={success ? 'seal' : 'info'} size={48} color={color} tint={softFill(color)} />
          </View>
          <View style={{ gap: 6 }}>
            <Title style={{ fontSize: 21, lineHeight: 29, textAlign: 'center' }}>{alert.title}</Title>
            {alert.body ? <Label style={{ color: colors.muted, textAlign: 'center' }}>{alert.body}</Label> : null}
          </View>
        </View>
        <Button variant="branch" label={copy.shared.gotIt} onPress={close} />
      </View>
    </View>
  </Modal>;
}
