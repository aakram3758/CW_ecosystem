import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View } from 'react-native';
import type { MaterialRow } from '@/data/rows';
import { interpolate, ltr } from '@/i18n/copy';
import { useAuth } from '@/providers/auth';
import { usePreferences } from '@/providers/preferences';
import { errorMessage } from '@/data/errors';
import { Button, Card, EmptyState, ErrorState, Icon, Label, OverscrollFill, PreferencesControls, Screen, Sheet, Skeleton, TextLink, Title } from '@/ui/components';
import { branchArtwork } from '@/ui/tokens';
import { BranchMap } from './map';
import { opsDay } from '@/ui/date';
import { openPrivacy, requestAccountDeletion } from '@/data/legal';
import { isOpen, useBranch } from './state';
import { BottomNav, Footer, Muted, PageFrame, Pill, RequestCard, styles, Tile, useBranchFormat } from './shared';

/**
 * Who to call about a material, and how to open the sheet that calls them.
 *
 * The rule the whole app follows, in one place now instead of repeated at each of the four screens
 * that offer this: the material's own manager if ops has given that material a number, otherwise
 * the unified operations number, and **if neither exists the button is not drawn** — never a button
 * that cannot work. `phoneFor` is what the screens check to decide that; `open` is what they call.
 *
 * Pass null for the material to reach operations directly, which is what the home hero's headset
 * button and the account screen's row mean.
 */
export function useContact(): {
  phoneFor: (material?: MaterialRow | null) => string | null;
  open: (material?: MaterialRow | null) => void;
} {
  const f = useBranchFormat();
  const { opsPhone, openContact } = useBranch();
  const phoneFor = (material?: MaterialRow | null) => material?.contact_phone || opsPhone || null;
  return {
    phoneFor,
    open: (material?: MaterialRow | null) => {
      const phone = phoneFor(material);
      if (!phone) return;
      // Tinted like the material it is about, the way every other material row in the app is —
      // but only when it is the material's own manager being called. Falling back to operations
      // is not about the material, so it keeps the sheet's own primary colours.
      openContact(material?.contact_phone
        ? { title: interpolate(f.t.mgrT, { m: f.name(material) }), body: interpolate(f.t.mgrB, { m: f.name(material) }),
          phone, ...f.materialStyle(material) }
        : { title: f.t.opsT, body: f.t.opsB, phone, icon: 'headset' });
    },
  };
}
/**
 * The branch's name in the current language, falling back to its district (PLAN.md:284) so a
 * branch with no name never reads « · جدة».
 */
function useBranchName() {
  const { branch, district } = useBranch();
  const f = useBranchFormat();
  return (f.language === 'en' ? branch.name_en : branch.name) ?? f.name(district);
}
/**
 * The note that takes the next-visit card's place when there is no visit to show: «لا توجد زيارة
 * محددة بعد» while requests are waiting for a day, and «لا توجد طلبات حالية» when the branch has
 * none at all.
 *
 * The canvas draws the two identically — a tile, a heavy line, a smaller sub, inside the same
 * overlapping card — and they take turns in the same slot, so they are one component here. Not
 * `EmptyState`: that is the requests list's state, a 72px circle with 48 of padding under it, and
 * it is far too tall to sit in a card that overlaps the hero by 52.
 */
function HomeNote({ icon, color, background, title, body }: {
  icon: string; color: string; background: string; title: string; body: string;
}) {
  return <Card style={[styles.row, { marginTop: -52, marginHorizontal: 16, borderRadius: 22, alignItems: 'flex-start' }]}>
    <Tile icon={icon} color={color} background={background} />
    <View style={[styles.grow, { gap: 2 }]}>
      <Label style={[styles.heavy, { fontSize: 16 }]}>{title}</Label>
      <Muted style={{ fontSize: 13.5 }}>{body}</Muted>
    </View>
  </Card>;
}

export function HomeScreen() {
  const data = useBranch();
  const f = useBranchFormat();
  const { colors, t } = f;
  const contact = useContact();
  const open = data.requests.filter(isOpen);
  const next = open.filter(r => r.status === 'scheduled' && r.visit_day)
    .sort((a, b) => a.visit_day!.localeCompare(b.visit_day!))[0];
  const material = data.materials.find(m => m.id === next?.material_id);
  const days = next?.visit_day ? Math.round((Date.parse(next.visit_day) - Date.parse(data.today)) / 86400000) : 0;
  const unread = data.notifications.some(n => !n.read_at);
  const branchName = useBranchName();
  return <Screen safeColor={colors.navy} contentStyle={{ padding: 0, paddingBottom: 28, gap: 0 }} footer={<BottomNav />}>
    <OverscrollFill color={colors.navy} />
    <View style={{ backgroundColor: colors.navy, borderBottomLeftRadius: 32, borderBottomRightRadius: 32,
      paddingTop: 8, paddingBottom: 76, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', width: 260, height: 260, borderRadius: 130, borderWidth: 1,
        borderColor: branchArtwork.heroLine, left: -90, top: -60 }} />
      <View style={{ position: 'absolute', width: 180, height: 180, borderRadius: 90, borderWidth: 1,
        borderColor: branchArtwork.heroGoldLine, right: -60, bottom: -40 }} />
      <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 20 }]}>
        {/* The design's mark, the same file and size as the driver home header. */}
        <Image source={require('../../assets/cw-mark.png')} accessible={false} resizeMode="contain" style={{ width: 61, height: 32 }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {contact.phoneFor() ? <Pressable accessibilityRole="button" accessibilityLabel={t.support} onPress={() => contact.open()}
            style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: branchArtwork.heroTile, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="headset" color={colors.onPrimary} />
          </Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t.notifs} onPress={() => data.navigate('notifs')}
            style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: branchArtwork.heroTile, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="bell" color={colors.onPrimary} />
            {unread ? <View style={{ position: 'absolute', top: 9, end: 10, width: 9, height: 9, borderRadius: 5,
              backgroundColor: colors.gold, borderWidth: 2, borderColor: colors.navy }} /> : null}
          </Pressable>
        </View>
      </View>
      <View style={{ paddingTop: 22, paddingHorizontal: 20, gap: 14 }}>
        <View style={[styles.row, { gap: 6 }]}><Icon name="pin" size={18} color={colors.gold} />
          <Label style={[styles.bold, { color: colors.gold, fontSize: 14, flexShrink: 1 }]}>{branchName} · {f.name(data.city)}</Label></View>
        <Title style={{ fontSize: 30, lineHeight: 39, color: colors.onPrimary }}>{t.heroQ}{'\n'}
          <Label style={{ fontSize: 30, lineHeight: 39, color: colors.gold, fontFamily: 'Tajawal_800ExtraBold' }}>{t.heroA}</Label>
        </Title>
        <Button variant="branch" tone="gold" icon="plus" label={t.newReq} disabled={data.loading || data.error} onPress={() => data.startCreate()} style={{ alignSelf: 'flex-start', paddingHorizontal: 22 }} />
      </View>
    </View>
    {data.loading ? <Card style={{ marginTop: -52, marginHorizontal: 16,
      borderRadius: 22, padding: 16, gap: 12 }}>
      <Skeleton width={110} height={14} /><Skeleton width={220} height={26} /><Skeleton height={40} />
    </Card> : data.error ? <Card style={{ marginTop: -52, marginHorizontal: 16, borderRadius: 22, padding: 0 }}>
      <ErrorState onRetry={data.retry} />
    </Card> : next && material ? <Pressable accessibilityRole="button" onPress={() => next.id && data.openRequest(next.id)} style={{ marginTop: -52, marginHorizontal: 16 }}>
      <Card style={{ borderRadius: 22, padding: 16, gap: 10 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}><Muted style={[styles.bold, { fontSize: 13 }]}>{t.nextVisit}</Muted>
          <Pill color={colors.link} background={colors.primarySoft}>{days <= 0 ? t.today : days === 1 ? t.tomorrow : days === 2 ? t.in2 : interpolate(t.inDays, { n: days })}</Pill>
        </View>
        <Title style={{ fontSize: 24, lineHeight: 30 }}>{f.date(next.visit_day, true)}</Title>
        <View style={[styles.row, { paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line }]}>
          <Tile {...f.materialStyle(material)} size={40} /><Label style={[styles.grow, styles.bold]}>{f.requestName(next)} · {f.kg(next.kg)}</Label>
          <Icon name={f.language === 'ar' ? 'caretL' : 'caretR'} color={colors.muted} />
        </View>
      </Card>
    </Pressable> : open.length
      ? <HomeNote icon="cal" color={colors.muted} background={colors.surface2} title={t.noVisitT} body={t.noVisitB} />
      : <HomeNote icon="box" color={colors.accentText} background={colors.accentSoft} title={t.emptyT} body={t.emptyB} />}
    {data.loading ? <View accessibilityState={{ busy: true }} style={{ paddingTop: 26, paddingHorizontal: 20, gap: 12 }}>
      <Skeleton width={140} height={20} /><Skeleton height={78} radius={18} /><Skeleton height={78} radius={18} />
    </View> : !data.error && open.length > 0 ? <View style={{ paddingTop: 26, paddingHorizontal: 16, gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 4 }]}>
        <Title style={[styles.h2, styles.grow]}>{t.activeReqs} ({open.length})</Title><TextLink label={t.seeAll} onPress={() => data.navigate('reqs')} />
      </View>
      {open.slice(0, 3).map(r => <RequestCard key={r.id} row={r} />)}
    </View> : null}
    <View style={{ paddingTop: 26, paddingHorizontal: 16, gap: 10 }}>
      <Title style={styles.h2}>{t.tipsT}</Title>
      <Card style={{ borderRadius: 18, paddingHorizontal: 14, paddingVertical: 0, gap: 0 }}>
        {[{ icon: 'stack', label: t.tip1 }, { icon: 'truck', label: t.tip2 }, { icon: 'scale', label: t.tip3 }].map((tip, i) =>
          <View key={tip.icon} style={[styles.row, { minHeight: 56, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }]}>
            <Tile icon={tip.icon} size={40} /><Label style={styles.grow}>{tip.label}</Label>
          </View>)}
      </Card>
    </View>
  </Screen>;
}
export function RequestsScreen() {
  const data = useBranch();
  const { colors, t, name, materialStyle } = useBranchFormat();
  const active = data.requests.filter(isOpen);
  const past = data.requests.filter(r => !isOpen(r));
  const tabRows = data.past ? past : active;
  const hiddenByFilter = !!data.filter && tabRows.length > 0;
  const filterMaterial = data.materials.find(m => m.id === data.filter);
  const rows = tabRows.filter(r => !data.filter || r.material_id === data.filter);
  return <PageFrame title={t.reqsT} footer={<BottomNav />} top={<View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>
    <View style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: colors.surface2 }}>
      {[{ label: t.tabActive, past: false, count: active.length }, { label: t.tabPast, past: true, count: past.length }].map(item =>
        <Pressable key={item.label} accessibilityRole="tab" accessibilityState={{ selected: item.past === data.past }}
          onPress={() => data.setPast(item.past)} style={{ flex: 1, minHeight: 44, borderRadius: 11,
            backgroundColor: item.past === data.past ? colors.surface : 'transparent', justifyContent: 'center' }}>
          <Label style={[styles.bold, { textAlign: 'center', fontSize: 14, color: item.past === data.past ? colors.text : colors.muted }]}>{item.label} ({item.count})</Label>
        </Pressable>)}
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {[{ id: null, label: t.all, color: colors.muted }, ...data.materials.map(m => ({ id: m.id, label: name(m), color: materialStyle(m).color }))].map(item =>
        <Pressable key={item.id ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: item.id === data.filter }}
          onPress={() => data.setFilter(item.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6,
            minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
            borderColor: item.id === data.filter ? colors.text : colors.line, backgroundColor: item.id === data.filter ? colors.text : colors.surface }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: item.color }} />
          <Label style={[styles.bold, { fontSize: 14, color: item.id === data.filter ? colors.bg : colors.text }]}>{item.label}</Label>
        </Pressable>)}
    </ScrollView>
  </View>}>
    {data.loading ? <View accessibilityState={{ busy: true }} style={{ gap: 10 }}>
      <Skeleton height={78} radius={18} /><Skeleton height={78} radius={18} /><Skeleton height={78} radius={18} />
    </View> : data.requestsError ? <Card style={{ borderRadius: 22, padding: 0 }}><ErrorState onRetry={data.retry} /></Card>
    : rows.length ? rows.map(row => <RequestCard key={row.id} row={row} />) : <EmptyState
      title={hiddenByFilter ? interpolate(t.noFilterT, { m: filterMaterial ? name(filterMaterial) : '' }) : data.past ? t.noPastT : t.noActiveT}
      body={hiddenByFilter ? t.noFilterB : data.past ? t.noPastB : t.noActiveB}
      action={hiddenByFilter ? { label: t.showAll, onPress: () => data.setFilter(null) }
        : data.past ? undefined : { label: t.newReq, icon: 'plus', primary: true, onPress: () => data.startCreate() }} />}
  </PageFrame>;
}
export function NotificationsScreen() {
  const data = useBranch();
  const { copy } = usePreferences();
  const f = useBranchFormat();
  const { t, colors } = f;
  const contact = useContact();
  // Keyed by the kinds the database writes to a branch (migrations 04, 05, 13); the prototype's own
  // `sched` / `mis` / `done`… never arrive. Partial and failed visits are both `request_follow_up`.
  const icons: Record<string, string> = { visit_scheduled: 'cal', visit_today: 'truck', request_follow_up: 'headset',
    request_completed: 'seal', request_closed: 'lock', request_cancelled: 'x' };
  // The manager's number stays on an open request's newest notification, whatever its status, so a
  // rescheduled visit does not take it away.
  const newest = new Map(data.notifications.map(n => [n.request_id, n.id] as const).reverse());
  return <PageFrame title={t.notifsT} footer={<BottomNav />}>
    {data.notificationsLoading ? <View accessibilityState={{ busy: true }} style={{ gap: 10 }}>
      <Skeleton height={86} radius={18} /><Skeleton height={86} radius={18} /><Skeleton height={86} radius={18} />
    </View> : data.notificationsError ? <Card style={{ borderRadius: 22, padding: 0 }}><ErrorState onRetry={data.retry} /></Card>
    : !data.notifications.length ? <EmptyState icon="bell" title={t.noNotifT} body={t.noNotifB} /> : null}
    {data.notifications.some(n => !n.read_at) ? <View style={{ alignSelf: 'flex-end' }}><TextLink label={t.markAll} onPress={data.markAllRead} /></View> : null}
    {data.notifications.map(n => {
      const material = data.materials.find(m => m.id === n.material_id);
      const request = data.requests.find(r => r.id === n.request_id);
      const open = request?.status === 'waiting' || request?.status === 'scheduled' || request?.status === 'needs_decision';
      const action = open && newest.get(n.request_id) === n.id && contact.phoneFor(material);
      // Written at 8:00 on the visit day and never rewritten: from the next day on, or once the visit
      // moved, «اليوم» would name the wrong day.
      const sentDay = opsDay(new Date(n.created_at));
      const visitWas = n.kind === 'visit_today' && (sentDay !== data.today || (!!request && request.visit_day !== sentDay))
        ? interpolate(copy.shared.visitWas, { d: ltr(`${sentDay.slice(8)}/${sentDay.slice(5, 7)}`) }) : null;
      const warning = n.kind === 'request_follow_up';
      const done = n.kind === 'request_completed';
      return <Card key={n.id} style={{ borderRadius: 18, padding: 14, gap: 10, backgroundColor: n.read_at ? colors.surface : colors.primarySoft }}>
        <Pressable accessibilityRole="button" onPress={() => data.openNotification(n)} style={[styles.row, { alignItems: 'flex-start', minHeight: 44 }]}>
          <Tile icon={icons[n.kind] ?? 'bell'} color={warning ? colors.warning : done ? colors.success : colors.link}
            background={warning ? colors.warningSoft : done ? colors.successSoft : colors.primarySoft} />
          <View style={[styles.grow, { gap: 3 }]}>
            <View style={[styles.row, { alignItems: 'flex-start', gap: 8 }]}>
              <Label style={[styles.heavy, styles.grow, { lineHeight: 21.75 }]}>{visitWas ?? (f.language === 'ar' ? n.title_ar : n.title_en)}</Label>
              {!n.read_at ? <View accessible accessibilityLabel={t.newL} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary, marginTop: 7 }} /> : null}
            </View>
            <Muted style={{ lineHeight: 21.7 }}>{f.language === 'ar' ? n.body_ar : n.body_en}</Muted>
            <Muted style={{ fontSize: 12 }}>{f.stamp(n.created_at)}</Muted>
          </View>
        </Pressable>
        {action ? <Button variant="branch" tone="muted" icon="phone" label={t.contactMgr}
          style={{ minHeight: 44 }} onPress={() => contact.open(material)} /> : null}
      </Card>;
    })}
  </PageFrame>;
}
export function AccountScreen() {
  const data = useBranch();
  const f = useBranchFormat();
  const { colors, t } = f;
  const { copy } = usePreferences();
  const auth = useAuth();
  const contact = useContact();
  const [logout, setLogout] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const branchName = useBranchName();
  const accountRows = [{ label: t.chain, value: f.name(data.chain) }, { label: t.branchNo, value: data.branch.branch_number },
    { label: t.city, value: f.name(data.city) }, { label: t.district, value: f.name(data.district) }];
  return <>
    <PageFrame title={t.accT} footer={<BottomNav />}>
      <View style={{ backgroundColor: colors.navy, borderRadius: 22, padding: 18, gap: 14, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', width: 160, height: 160, borderRadius: 80, borderWidth: 1,
          borderColor: branchArtwork.heroGoldLine, start: -50, bottom: -70 }} />
        <View style={styles.row}><Tile icon="store" size={52} iconSize={28} color={colors.gold} background={branchArtwork.heroTile} />
          <View style={styles.grow}><Label style={[styles.heavy, { fontSize: 19, color: colors.onPrimary }]}>{branchName}</Label>
            <Label style={{ fontSize: 13, color: colors.onPrimary, opacity: .75 }}>{t.sharedAcc}</Label></View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, columnGap: 16 }}>
          {accountRows.map(row => <View key={row.label} style={{ width: '46%', gap: 1 }}>
            <Label style={[styles.bold, { fontSize: 12, color: colors.onPrimary, opacity: .65 }]}>{row.label}</Label>
            <Label style={[styles.bold, { fontSize: 14, color: colors.onPrimary }]}>{row.value}</Label>
          </View>)}
        </View>
        <View style={{ paddingTop: 12, borderTopWidth: 1, borderTopColor: branchArtwork.accountLine, gap: 1 }}>
          <Label style={[styles.bold, { fontSize: 12, color: colors.onPrimary, opacity: .65 }]}>{t.address}</Label>
          <Label style={[styles.bold, { fontSize: 14, color: colors.onPrimary }]}>{data.branch.address}</Label>
        </View>
      </View>
      <Card style={{ borderRadius: 18, padding: 14, gap: 10 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}><Title style={{ fontSize: 16 }}>{t.savedLoc}</Title><Pill icon="lock">{t.viewOnly}</Pill></View>
        {/* Centred on the saved pin: the map's default centre is Jeddah, which put a Riyadh or
            Makkah branch's pin off this small map. */}
        <BranchMap lat={data.branch.lat!} lng={data.branch.lng!} small center={{ lat: data.branch.lat!, lng: data.branch.lng! }} />
        <Muted style={{ fontSize: 13 }}>{t.locLocked}</Muted>
        <Muted style={{ fontSize: 13 }}>{ltr(`${data.branch.lat?.toFixed(5)}, ${data.branch.lng?.toFixed(5)}`)}</Muted>
      </Card>
      <Card style={{ borderRadius: 18, padding: 16 }}><PreferencesControls /></Card>
      <Card style={{ borderRadius: 18, paddingHorizontal: 14, paddingVertical: 0, gap: 0 }}>
        <Pressable accessibilityRole="button" onPress={() => data.openPassword()}
          style={[styles.row, { minHeight: 56 }]}>
          <Tile icon="key" size={40} /><Label style={[styles.grow, styles.bold]}>{t.changePass}</Label>
          <Icon name={f.language === 'ar' ? 'caretL' : 'caretR'} color={colors.muted} />
        </Pressable>
        {contact.phoneFor() ? <Pressable accessibilityRole="button" onPress={() => contact.open()}
          style={[styles.row, { minHeight: 56, borderTopWidth: 1, borderTopColor: colors.line }]}>
          <Tile icon="headset" size={40} /><Label style={[styles.grow, styles.bold]}>{t.contactOps}</Label>
          <Icon name={f.language === 'ar' ? 'caretL' : 'caretR'} color={colors.muted} />
        </Pressable> : null}
        <Pressable accessibilityRole="button" onPress={openPrivacy}
          style={[styles.row, { minHeight: 56, borderTopWidth: 1, borderTopColor: colors.line }]}>
          <Tile icon="lock" size={40} /><Label style={[styles.grow, styles.bold]}>{copy.shared.privacy}</Label>
          <Icon name={f.language === 'ar' ? 'caretL' : 'caretR'} color={colors.muted} />
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setDeleting(true)}
          style={[styles.row, { minHeight: 56, borderTopWidth: 1, borderTopColor: colors.line }]}>
          <Tile icon="x-circle" size={40} color={colors.dangerText} background={colors.dangerSoft} />
          <Label style={[styles.grow, styles.bold, { color: colors.dangerText }]}>{copy.shared.deleteAccount}</Label>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setLogout(true)} style={[styles.row, { minHeight: 56, borderTopWidth: 1, borderTopColor: colors.line }]}>
          <Tile icon="out" size={40} color={colors.dangerText} background={colors.dangerSoft} /><Label style={[styles.bold, { color: colors.dangerText }]}>{t.logout}</Label>
        </Pressable>
      </Card>
      <Muted style={{ fontSize: 12.5, textAlign: 'center' }}>{t.version}</Muted>
    </PageFrame>
    {logout ? <Sheet onClose={() => !busy && setLogout(false)}>
      <Tile icon="out" size={56} color={colors.dangerText} background={colors.dangerSoft} />
      <Title style={{ fontSize: 20 }}>{t.logoutQ}</Title><Label>{t.logoutB}</Label>
      <Button variant="branch" tone="danger" label={t.yesLogout} disabled={busy} onPress={() => {
        setBusy(true);
        void auth.signOut().catch(error => Alert.alert(t.loadErrT, errorMessage(error, copy, 'branch'), [{ text: t.close }]))
          .finally(() => setBusy(false));
      }} />
      <Button variant="branch" tone="muted" label={t.back} disabled={busy} onPress={() => setLogout(false)} />
    </Sheet> : null}
    {/* Nothing is deleted here: this opens an email asking the company to delete the account. */}
    {deleting ? <Sheet onClose={() => setDeleting(false)}>
      <Tile icon="x-circle" size={56} color={colors.dangerText} background={colors.dangerSoft} />
      <Title style={{ fontSize: 20 }}>{copy.shared.deleteQ}</Title><Label>{copy.shared.deleteB}</Label>
      <Button variant="branch" tone="danger" label={copy.shared.deleteYes} onPress={() => {
        setDeleting(false);
        requestAccountDeletion(`${f.name(data.chain)} — ${t.branchNo} ${data.branch.branch_number}`, copy);
      }} />
      <Button variant="branch" tone="muted" label={t.back} onPress={() => setDeleting(false)} />
    </Sheet> : null}
  </>;
}
export function SuccessScreen() {
  const { selected, navigate, openRequest } = useBranch();
  const f = useBranchFormat();
  return <Screen contentStyle={{ padding: 24, paddingBottom: 28, gap: 12 }} footer={<Footer>
    <Button variant="branch" label={f.t.goHome} onPress={() => navigate('home')} />
    <Button variant="branch" tone="muted" label={f.t.viewReq} onPress={() => selected?.id && openRequest(selected.id)} />
  </Footer>}>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: f.colors.successSoft, justifyContent: 'center', alignItems: 'center' }}>
        <Icon name="seal" size={64} color={f.colors.success} />
      </View>
      <Title style={[styles.h1, { marginTop: 8, textAlign: 'center' }]}>{f.t.okT}</Title>
      {selected ? <View style={{ alignItems: 'center' }}><Pill>{interpolate(f.t.no, { id: selected.number ?? '' })} · {f.requestName(selected)} · {f.kg(selected.kg)}</Pill></View> : null}
      <Muted style={{ maxWidth: 310, textAlign: 'center' }}>{f.t.okB}</Muted>
    </View>
  </Screen>;
}
