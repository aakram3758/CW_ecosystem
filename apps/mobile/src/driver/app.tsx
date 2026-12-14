import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Toast } from '@/ui/components';
import { Skeleton } from './visual';
import { usePreferences } from '@/providers/preferences';
import { Button, ErrorLine, Label, Sheet, Title, Card, Screen, useShadows } from './visual';
import { DriverProvider, useDriver, type Page } from './state';
import { HomeScreen, PlanScreen } from './home';
import { StopScreen } from './stop';
import { OutcomeScreen } from './outcome';
import { HistoryScreen } from './history';
import { AccountScreen, NextPlanScreen, NotificationsScreen, SuccessScreen } from './screens';
import { PasswordScreen } from './password';
import { BottomNav, ErrorState, LoadingCards, Muted, Tile, openDeviceUrl, styles, useDriverFormat } from './shared';

const startupNavy = '#0B2340', startupLine = 'rgba(255,255,255,.08)', startupGoldLine = 'rgba(232,206,132,.22)';

const navPages: Page[] = ['home', 'plan', 'upcoming', 'history', 'account'];
function DriverNavigation() {
  const data = useDriver(); const f = useDriverFormat(); const { colors } = usePreferences();
  const [opsError, setOpsError] = useState(false);
  useEffect(() => { setOpsError(false); }, [data.ops]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (data.sending) return true;
      if (data.ops) { data.closeOps(); return true; }
      if (data.page !== 'home') { data.back(); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [data]);
  // The nav sits outside the pages so it stays put while the page above it changes.
  return <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <View style={{ flex: 1 }}>{data.page === 'home' ? <HomeScreen /> : data.page === 'plan' ? <PlanScreen /> : data.page === 'stop' ? <StopScreen />
      : data.page === 'outcome' ? <OutcomeScreen /> : data.page === 'success' ? <SuccessScreen />
        : data.page === 'upcoming' ? <NextPlanScreen /> : data.page === 'history' ? <HistoryScreen />
          : data.page === 'notifications' ? <NotificationsScreen /> : data.page === 'pwd' ? <PasswordScreen /> : <AccountScreen />}</View>
    {navPages.includes(data.page) ? <BottomNav /> : null}
    {data.ops && data.context.opsPhone ? <Sheet onClose={data.closeOps}>
      <View style={[styles.row, { gap: 14 }]}><Tile icon="headset" size={56} radius={18} iconSize={30} /><View style={styles.grow}><Title style={{ fontSize: 20 }}>{f.t.opsTitle}</Title><Muted>{f.t.opsBody}</Muted></View></View>
      <View style={[styles.row, { padding: 14, borderRadius: 14, backgroundColor: f.colors.surface2, justifyContent: 'space-between' }]}>
        <Muted style={[styles.bold, { fontSize: 14 }]}>{f.t.mobileLabel}</Muted><Label style={[styles.heavy, { fontSize: 17 }]}>{f.phone(data.context.opsPhone)}</Label></View>
      <Button cwPress fontSize={18} textColor={f.colors.onSuccess} icon="phone" label={f.t.call} style={{ minHeight: 58, borderRadius: 16, backgroundColor: f.colors.success, gap: 10 }}
        onPress={() => { setOpsError(false); void openDeviceUrl(`tel:${data.context.opsPhone}`, () => setOpsError(true)); }} />
      {opsError ? <ErrorLine>{f.t.errBody}</ErrorLine> : null}
    </Sheet> : null}
    <Toast text={data.toast} onDone={data.dismissToast} />
  </View>;
}
export function DriverApp() { return <DriverProvider renderPending={state => <DriverStartup {...state} />}><DriverNavigation /></DriverProvider>; }

function DriverStartup({ error, retry }: { error: boolean; retry: () => void }) {
  const insets = useSafeAreaInsets(); const { shadowLg } = useShadows();
  return <Screen topInset={false} contentStyle={{ padding: 0, gap: 0 }}>
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 84, borderBottomStartRadius: 32, borderBottomEndRadius: 32, backgroundColor: startupNavy, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', width: 260, height: 260, borderRadius: 130, borderWidth: 1, borderColor: startupLine, left: -90, top: -60 }} /><View style={{ position: 'absolute', width: 180, height: 180, borderRadius: 90, borderWidth: 1, borderColor: startupGoldLine, right: -60, bottom: -40 }} />
      <Image source={require('../../assets/cw-mark.png')} accessible={false} resizeMode="contain" style={{ width: 61, height: 32 }} />
      <View style={{ gap: 12, paddingTop: 22 }}><Skeleton width="72%" height={30} style={{ backgroundColor: startupLine }} /><Skeleton width="44%" height={30} style={{ backgroundColor: startupLine }} /></View>
    </View><Card style={[shadowLg, { marginTop: -56, marginHorizontal: 16, padding: 18, borderRadius: 22, gap: 16 }]}>{error ? <ErrorState home onRetry={retry} /> : <LoadingCards home />}</Card>
    </Screen>;
}
