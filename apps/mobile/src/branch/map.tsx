/**
 * The branch map: Leaflet with OpenStreetMap tiles, the same map as the dashboard's
 * `BranchMapDialog`, drawn inside a WebView because Leaflet is a browser library.
 *
 * It replaces a hand-drawn SVG street plan that looked the same for every branch, so a GPS fix
 * moved a pin over a picture rather than over the branch's real street.
 *
 * The page is built once from the first props, so a prop change never reloads the tiles. Every
 * later change (the pin, the blue dot, a new centre, whether the pin can be moved) goes in through
 * `window.cwUpdate`, and the page reports a tap or a pin drag back through `postMessage`.
 *
 * The overlays (the "tap to place the pin" pill, the locating scrim and the "map did not load"
 * line) stay React Native views on top of the WebView, as they were on the old map.
 */
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentType, type Ref } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { usePreferences } from '@/providers/preferences';
import { Label } from '@/ui/components';
import { branchArtwork } from '@/ui/tokens';
import { styles } from './shared';

type Point = { lat: number; lng: number };

/** The package types WebView as a plain function component, which leaves no room for its ref. */
type WebViewHandle = { injectJavaScript: (script: string) => void };
const Web = WebView as unknown as ComponentType<ComponentProps<typeof WebView> & { ref?: Ref<WebViewHandle> }>;

/**
 * OpenStreetMap's tile policy asks apps to send a Referer that identifies them. A page loaded
 * from an HTML string has none, so it is given the dashboard's address as its base URL.
 */
const BASE_URL = 'https://cloudswater-dashboard-claude.vercel.app/';

function mapPage(options: { interactive: boolean; center: Point; zoom: number; background: string;
  navy: string; gold: string; dot: string; ring: string; state: object }): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<style>html,body,#m{margin:0;padding:0;height:100%;background:${options.background}}.leaflet-control-attribution{font-size:9px}</style>
</head><body><div id="m"></div><script>
(function () {
  var o = ${JSON.stringify(options)};
  function send(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  if (!window.L) { send({ type: 'failed' }); return; }
  var map = L.map('m', { zoomControl: o.interactive, attributionControl: true, dragging: o.interactive,
    touchZoom: o.interactive, doubleClickZoom: o.interactive, scrollWheelZoom: false, boxZoom: false,
    keyboard: false }).setView([o.center.lat, o.center.lng], o.zoom);
  map.attributionControl.setPrefix(false);
  var errors = 0, failed = false;
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' })
    .on('tileerror', function () { if (++errors > 4 && !failed) { failed = true; send({ type: 'failed' }); } })
    .addTo(map);
  var icon = L.divIcon({ className: '', iconSize: [40, 52], iconAnchor: [20, 51],
    html: '<svg width="40" height="52" viewBox="0 0 40 52"><path d="M20 51s17-15.5 17-30A17 17 0 0 0 3 21c0 14.5 17 30 17 30z" fill="' + o.navy + '" stroke="' + o.gold + '" stroke-width="2"/><circle cx="20" cy="20" r="6.5" fill="' + o.gold + '"/></svg>' });
  var pin = null, ring = null, dot = null, editable = false;
  map.on('click', function (e) { if (editable) send({ type: 'move', lat: e.latlng.lat, lng: e.latlng.lng }); });
  window.cwUpdate = function (s) {
    editable = s.editable;
    if (s.dot) {
      if (!dot) {
        ring = L.circleMarker([s.dot.lat, s.dot.lng], { radius: 18, stroke: false, fillColor: o.ring, fillOpacity: 1, interactive: false }).addTo(map);
        dot = L.circleMarker([s.dot.lat, s.dot.lng], { radius: 8, color: '#FFFFFF', weight: 3, fillColor: o.dot, fillOpacity: 1, interactive: false }).addTo(map);
      } else { ring.setLatLng([s.dot.lat, s.dot.lng]); dot.setLatLng([s.dot.lat, s.dot.lng]); }
    }
    if (!s.pin) { if (pin) { map.removeLayer(pin); pin = null; } }
    else if (!pin) {
      pin = L.marker([s.pin.lat, s.pin.lng], { icon: icon, draggable: true, keyboard: false, autoPan: true }).addTo(map);
      pin.on('dragend', function () { var p = pin.getLatLng(); send({ type: 'move', lat: p.lat, lng: p.lng }); });
    } else pin.setLatLng([s.pin.lat, s.pin.lng]);
    if (pin) { if (editable) pin.dragging.enable(); else pin.dragging.disable(); }
    if (s.recenter) map.setView([s.recenter.lat, s.recenter.lng], Math.max(map.getZoom(), 17));
  };
  window.cwUpdate(o.state);
  send({ type: 'ready' });
})();
</script></body></html>`;
}

export function BranchMap({ lat, lng, onMove, small = false, center = { lat: 21.5812, lng: 39.1689 },
  dot = null, locating = false, hasPin = true }: {
  lat: number; lng: number; onMove?: (lat: number, lng: number) => void; small?: boolean; center?: Point;
  /** Where the phone says it is, drawn as a blue dot: a different thing from the pin, which is where the branch says its door is. */
  dot?: Point | null;
  /** While the device is being asked: the map dims and a spinner pill sits on it. */
  locating?: boolean;
  /** False for a branch with no coordinates yet: no pin, and the map says to tap it instead. `lat`/`lng` are ignored. */
  hasPin?: boolean;
}) {
  const { colors, copy, language, theme } = usePreferences();
  const web = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  const shownCenter = useRef(center);
  const [failed, setFailed] = useState(false);
  const pin = hasPin ? { lat, lng } : null;
  const state = { pin, dot, editable: !!onMove && !locating };

  // Built once: a new page would reload Leaflet and every tile.
  const html = useMemo(() => mapPage({ interactive: !small, center, zoom: hasPin || dot ? (small ? 16 : 17) : 12,
    background: colors.mapBg, navy: colors.navy, gold: colors.gold, dot: branchArtwork.locationDot,
    ring: branchArtwork.locationRing, state }), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready.current) return;
    const moved = center.lat !== shownCenter.current.lat || center.lng !== shownCenter.current.lng;
    shownCenter.current = center;
    web.current?.injectJavaScript(`window.cwUpdate(${JSON.stringify({ ...state, recenter: moved ? center : null })});true;`);
  }, [pin?.lat, pin?.lng, dot?.lat, dot?.lng, state.editable, center.lat, center.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  function onMessage(event: WebViewMessageEvent) {
    let message: { type?: string; lat?: number; lng?: number };
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (message.type === 'ready') {
      ready.current = true;
      // Anything that changed while the page was loading.
      web.current?.injectJavaScript(`window.cwUpdate(${JSON.stringify({ ...state, recenter: center })});true;`);
      shownCenter.current = center;
    } else if (message.type === 'failed') setFailed(true);
    else if (message.type === 'move' && Number.isFinite(message.lat) && Number.isFinite(message.lng)) {
      if (!locating) onMove?.(message.lat!, message.lng!);
    }
  }

  return <View accessible={!onMove} accessibilityRole={onMove ? undefined : 'image'}
    accessibilityLabel={onMove ? undefined : copy.branch.savedLoc}
    // The small map is a picture: it must not take the scroll gesture from the page around it.
    pointerEvents={small ? 'none' : 'auto'}
    style={{ height: small ? 110 : 300, borderRadius: small ? 14 : 20, overflow: 'hidden',
      backgroundColor: colors.mapBg, borderWidth: small ? 0 : 1, borderColor: colors.line }}>
    <Web ref={web} source={{ html, baseUrl: BASE_URL }} originWhitelist={['*']} onMessage={onMessage}
      style={{ backgroundColor: colors.mapBg }} scrollEnabled={false} bounces={false} overScrollMode="never"
      nestedScrollEnabled setSupportMultipleWindows={false} accessibilityLabel={copy.branch.locHint}
      onError={() => setFailed(true)} />
    {failed ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 16 }]}>
      <Label style={[styles.bold, { fontSize: 13, textAlign: 'center', color: colors.muted }]}>{copy.shared.mapFailed}</Label>
    </View> : null}
    {!small && !hasPin && !failed ? <View pointerEvents="none"
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <View style={{ backgroundColor: colors.surface, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14,
        shadowColor: colors.overlayShadow, shadowOffset: { width: 0, height: 12 }, shadowOpacity: theme === 'dark' ? .35 : .16,
        shadowRadius: 30, elevation: 8, direction: language === 'ar' ? 'rtl' : 'ltr' }}>
        <Label style={[styles.bold, { fontSize: 13 }]}>{copy.branch.placePin}</Label>
      </View>
    </View> : null}
    {locating ? <View onStartShouldSetResponder={() => true} accessibilityState={{ busy: true }}
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center' }]}>
      <View style={{ flexDirection: 'row', direction: language === 'ar' ? 'rtl' : 'ltr', alignItems: 'center',
        backgroundColor: colors.surface, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, gap: 8 }}>
        <ActivityIndicator size={18} color={colors.primary} />
        <Label style={[styles.bold, { fontSize: 13 }]}>{copy.branch.locating}</Label>
      </View>
    </View> : null}
  </View>;
}
