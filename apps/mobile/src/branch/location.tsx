import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/data/errors';
import { currentLocation } from '@/data/device';
import { ltr } from '@/i18n/copy';
import { usePreferences } from '@/providers/preferences';
import { Button, ErrorLine, Icon, Label, Sheet, Title } from '@/ui/components';
import { softFill } from '@/ui/tokens';
import { BranchMap } from './map';
import { useBranch } from './state';
import { Footer, Muted, PageFrame, Pill, styles, Tile } from './shared';

/**
 * Where to centre the map when the phone gives no fix. `cities` has no coordinates, so these are
 * the three seeded city codes (migration 07); anything else falls back to Jeddah.
 */
const cityCentres: Record<string, { lat: number; lng: number }> = {
  jed: { lat: 21.5812, lng: 39.1689 }, mak: { lat: 21.4225, lng: 39.8262 }, ruh: { lat: 24.7136, lng: 46.6753 },
};
export function LocationScreen() {
  const data = useBranch();
  const { branch, city, confirmLocation } = data;
  const { colors, copy } = usePreferences();
  const t = copy.branch;
  // The pin — or null for a branch whose row has no coordinates at all, which two of them have.
  // This used to default to the middle of Jeddah, so the screen drew a pin nobody had placed and
  // «تأكيد الموقع» would have saved it as the branch's door. The canvas's answer is to draw no pin,
  // say «اضغط على الخريطة لوضع الدبوس» on the map, and keep the confirm button disabled until the
  // branch taps it or the phone answers.
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    branch.lat !== null && branch.lng !== null ? { lat: branch.lat, lng: branch.lng } : null);
  // The saved pin if staff entered one, otherwise the branch's own city — never another city's
  // centre, which is what turned a hand-placed pin into coordinates in the wrong city.
  const [center, setCenter] = useState(coords ?? cityCentres[city.code] ?? cityCentres.jed);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  // A refused permission is a state of the screen, not a passing message: the canvas keeps the
  // card up for as long as the permission is off, because the way out of it — place the pin by
  // hand — is a thing you do next, not a thing you acknowledge. A failure that is not about
  // permission stays a one-line error, since retrying is the answer to that one.
  const [denied, setDenied] = useState(false);
  // Where the phone says it is, once it has said. Separate from `coords`, which is the pin.
  const [device, setDevice] = useState<{ lat: number; lng: number } | null>(null);
  const pending = useRef(false);
  async function locate() {
    if (pending.current) return;
    pending.current = true; setLocating(true); setLocationError('');
    const result = await currentLocation();
    pending.current = false; setLocating(false);
    if (result.ok) {
      const point = { lat: result.lat, lng: result.lng };
      setDenied(false); setDevice(point); setCoords(point); setCenter(point);
    } else if (result.reason === 'denied') setDenied(true);
    else setLocationError(result.reason === 'off' ? copy.shared.locOff : copy.shared.locFailed);
  }
  // GPS first: ask once on arrival. The map takes a hand-placed pin only after the phone has
  // answered — a fix (then the pin can be nudged around it), a refusal, or a failure or timeout.
  useEffect(() => { void locate(); }, []);
  const manual = device !== null || denied || locationError !== '';
  const [confirming, setConfirming] = useState(false);
  return <>
    <PageFrame title={t.locT} trailing={<Pill>{t.locOnce}</Pill>} footer={<Footer>
      <Button variant="branch" tone="outline" icon="target" label={locating ? t.locating : t.useMine} disabled={locating} onPress={() => void locate()} />
      {/* The canvas's own `disabled="{{ lc.noPin }}"`. The exception to this app's "reveal the
          error on press" rule, because there is no error to reveal: the instruction is already on
          the map, in the pill. */}
      <Button variant="branch" busy={data.locating} disabled={data.locating || coords === null}
        label={t.confirmLoc} onPress={() => setConfirming(true)} />
    </Footer>}>
      <View style={[styles.row, { alignItems: 'flex-start', backgroundColor: colors.accentSoft, borderRadius: 16, padding: 14 }]}>
        <Tile icon="store" color={colors.accentText} background={colors.accentSoft} />
        <View style={styles.grow}><Label style={[styles.heavy, { fontSize: 16 }]}>{t.locWarnT}</Label>
          <Label style={{ fontSize: 13.5, lineHeight: 21.6 }}>{t.locWarnB}</Label></View>
      </View>
      {/* Between the warning and the map, which is where the canvas puts it, because what it tells
          you to do is on the map: a `colors.dangerSoft` block, `borderRadius: 14`, `padding: 12`,
          a row with `gap: 10` and `alignItems: 'flex-start'`, the `pinOff` icon at 24 in
          `colors.dangerText`, then `deniedT` as Tajawal_800ExtraBold 14 above `deniedB` at 13 /
          lineHeight 20.15 in `colors.muted`, the pair with `gap: 2`. Give the block
          `accessibilityRole="alert"` so it is read when it appears. */}
      {denied ? <View accessibilityRole="alert" style={{ backgroundColor: colors.dangerSoft, borderRadius: 14,
        padding: 12, flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Icon name="pinOff" size={24} color={colors.dangerText} tint={softFill(colors.dangerText)} />
        <View style={[styles.grow, { gap: 2 }]}>
          <Label style={[styles.heavy, { fontSize: 14 }]}>{t.deniedT}</Label>
          <Muted style={{ fontSize: 13, lineHeight: 20.15 }}>{t.deniedB}</Muted>
        </View>
      </View> : null}
      <BranchMap {...(coords ?? center)} hasPin={coords !== null} center={center} dot={device} locating={locating}
        onMove={manual ? (lat, lng) => setCoords({ lat, lng }) : undefined} />
      {locationError ? <ErrorLine>{locationError}</ErrorLine> : null}
      <View style={{ gap: 8 }}><Muted style={{ fontSize: 12.5 }}>{t.locHint}</Muted>
        {/* The canvas's own em dash while there is nothing to read out. */}
        <Muted style={{ fontSize: 12.5 }}>{coords ? ltr(`${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`) : '—'}</Muted></View>
    </PageFrame>
    {confirming ? <Sheet onClose={() => setConfirming(false)}>
      <Tile icon="pin" size={56} iconSize={28} color={colors.accentText} background={colors.accentSoft} />
      <Title style={{ fontSize: 20 }}>{t.locConfT}</Title><Label>{t.locConfB}</Label>
      {/* `confirmLocation` leaves for the home screen, and the toast lands there — which is the
          canvas's own `enterHome(t.locSaved)`. It can, because the Toast is mounted above the
          pages in `app.tsx` rather than inside one. */}
      {data.locationError ? <ErrorLine>{errorMessage(data.locationError, copy, 'branch')}</ErrorLine> : null}
      <Button variant="branch" busy={data.locating} disabled={data.locating} label={t.yesLoc}
        onPress={() => coords && confirmLocation(coords.lat, coords.lng)} />
      <Button variant="branch" tone="muted" label={t.back} onPress={() => setConfirming(false)} />
    </Sheet> : null}
  </>;
}
