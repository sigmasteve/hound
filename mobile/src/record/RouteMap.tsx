import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Constants from 'expo-constants';
import Svg, { Circle, Polyline, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha } from '../theme/tokens';
import { hasLiveFeatures } from '../packFun/packFunSensors';
import type { RoutePoint } from '../health/types';

// A recorded route (0317): Apple Maps on iPhone, Google Maps on Android
// when the build has a key (as the Pack Activity map), else a drawing of
// the line, north up.

let maps: typeof import('react-native-maps') | null | undefined;
function mapsModule() {
  if (maps !== undefined) return maps;
  maps = null;
  if (!hasLiveFeatures()) return maps;
  if (Platform.OS === 'android' && !Constants.expoConfig?.extra?.androidMaps) return maps;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    maps = require('react-native-maps');
  } catch {
    maps = null;
  }
  return maps;
}

const LINE = '#7b6ee0';
const START = '#2f9e6a';

// finish: your hound (Steve: "my Hound will show up on the screen ... so
// I can share the route", and on the live map, "for users who just want
// to take their Hound out for a walk"): at the end of a finished route,
// and where you are on a live one, in place of the dot. finishSize its box. drawing: the drawn line even where there's
// a map (a share picture can't capture the map).
export function RouteMap({
  points,
  here,
  height,
  live,
  finish,
  finishSize = 44,
  drawing,
}: {
  points: Pick<RoutePoint, 'lat' | 'lng'>[];
  here?: { lat: number; lng: number } | null;
  height: number;
  live?: boolean;
  finish?: React.ReactNode;
  finishSize?: number;
  drawing?: boolean;
}) {
  const { colors } = useTheme();
  const [w, setW] = useState(0);
  const M = drawing ? null : mapsModule();
  const last = points.length ? points[points.length - 1] : null;
  const end = !finish ? null : live ? (here ?? last) : points.length > 1 ? last : null;
  const all = useMemo(() => [...points.map((p) => ({ lat: p.lat, lng: p.lng })), ...(here ? [here] : [])], [points, here]);
  if (all.length === 0) {
    return <View style={[styles.frame, { height, backgroundColor: withAlpha(colors.text, 0.06) }]} />;
  }
  const lats = all.map((s) => s.lat);
  const lngs = all.map((s) => s.lng);
  const centre = { lat: (Math.max(...lats) + Math.min(...lats)) / 2, lng: (Math.max(...lngs) + Math.min(...lngs)) / 2 };
  const latSpan = Math.max(0.004, (Math.max(...lats) - Math.min(...lats)) * 1.5);
  const lngSpan = Math.max(0.004, (Math.max(...lngs) - Math.min(...lngs)) * 1.5);

  if (M) {
    const MapView = M.default;
    const { Polyline: MapLine, Marker } = M;
    const region = { latitude: centre.lat, longitude: centre.lng, latitudeDelta: latSpan, longitudeDelta: lngSpan };
    return (
      // A finished route is a picture: it doesn't move under your finger, so
      // the page scrolls past it (Steve, Dec 2026: "the map still moves
      // afterwards"). The live one while recording keeps its gestures.
      <View style={[styles.frame, { height }]} pointerEvents={live ? 'auto' : 'none'}>
        <MapView
          style={StyleSheet.absoluteFill}
          scrollEnabled={!!live}
          zoomEnabled={!!live}
          rotateEnabled={!!live}
          region={live ? region : undefined}
          initialRegion={region}
          provider={Platform.OS === 'android' ? M.PROVIDER_GOOGLE : undefined}
          showsUserLocation={!!live && !end}
          showsPointsOfInterests={false}
          toolbarEnabled={false}
          pitchEnabled={false}
        >
          {points.length >= 2 && <MapLine coordinates={points.map((p) => ({ latitude: p.lat, longitude: p.lng }))} strokeColor={LINE} strokeWidth={5} />}
          {points.length > 0 && (
            <Marker coordinate={{ latitude: points[0].lat, longitude: points[0].lng }} anchor={{ x: 0.5, y: 0.5 }}>
              <View style={styles.startDot} />
            </Marker>
          )}
          {end && (
            <Marker coordinate={{ latitude: end.lat, longitude: end.lng }} anchor={{ x: 0.5, y: 0.95 }}>
              <View style={{ width: finishSize, height: finishSize, alignItems: 'center', justifyContent: 'flex-end' }}>{finish}</View>
            </Marker>
          )}
        </MapView>
      </View>
    );
  }

  // The drawing: x by longitude (scaled by latitude), y by latitude.
  const k = Math.cos((centre.lat * Math.PI) / 180);
  const spanX = lngSpan * k;
  const scale = w > 0 ? Math.min(w / spanX, height / latSpan) : 0;
  const X = (lng: number) => w / 2 + (lng - centre.lng) * k * scale;
  const Y = (lat: number) => height / 2 - (lat - centre.lat) * scale;
  return (
    <View style={[styles.frame, { height, backgroundColor: '#e3ecdd' }]} onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}>
      {w > 0 && (
        <Svg width={w} height={height} accessibilityLabel="Your route">
          <Rect width={w} height={height} fill="#e3ecdd" />
          {points.length >= 2 && (
            <Polyline
              points={points.map((p) => `${X(p.lng).toFixed(1)},${Y(p.lat).toFixed(1)}`).join(' ')}
              stroke={LINE}
              strokeWidth={5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {points.length > 0 && <Circle cx={X(points[0].lng)} cy={Y(points[0].lat)} r={7} fill={START} stroke="#fff" strokeWidth={3} />}
          {(() => {
            const last = here ?? (points.length ? points[points.length - 1] : null);
            return last && live && !end ? (
              <>
                <Circle cx={X(last.lng)} cy={Y(last.lat)} r={16} fill={LINE} opacity={0.2} />
                <Circle cx={X(last.lng)} cy={Y(last.lat)} r={7} fill={LINE} stroke="#fff" strokeWidth={3} />
              </>
            ) : null;
          })()}
        </Svg>
      )}
      {w > 0 && end && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: X(end.lng) - finishSize / 2, top: Y(end.lat) - finishSize * 0.95, width: finishSize, height: finishSize, alignItems: 'center', justifyContent: 'flex-end' }}
        >
          {finish}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', alignSelf: 'stretch' },
  startDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: START, borderWidth: 3, borderColor: '#fff' },
});
