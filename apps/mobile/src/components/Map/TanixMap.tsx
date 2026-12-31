// This build has its own signing certificate. A bundled coastline keeps the
// host map available without a Google Maps key or Play Services on the box.
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { palette } from '../../styles/colors'
import { land } from './land'

type Point = { latitude: number; longitude: number }
type Marker = Point & { id: string; title: string }

const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180
const clamp = (lat: number) => Math.min(90, Math.max(-90, lat))

function Control({ label, text, press }: { label: string; text: string; press: () => void }) {
  const [focused, setFocused] = useState(false)
  return (
    <Pressable
      focusable
      accessibilityRole="button"
      accessibilityLabel={label}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={press}
      style={({ pressed }) => [styles.control, (focused || pressed) && styles.focus]}
    >
      <Text style={styles.glyph}>{text}</Text>
    </Pressable>
  )
}

export function TanixMap({ markers }: { markers: Marker[] }) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [zoom, setZoom] = useState(1)
  const [center, setCenter] = useState<Point>({ latitude: 0, longitude: 0 })
  const [selected, setSelected] = useState<string>()
  const points = markers.filter(
    (p) =>
      Number.isFinite(p.latitude) &&
      Number.isFinite(p.longitude) &&
      Math.abs(p.latitude) <= 90 &&
      Math.abs(p.longitude) <= 180,
  )
  const index = points.findIndex((p) => p.id === selected)
  const active = points[index]
  const scale = Math.min(size.width / 360, size.height / 180) * zoom
  const w = size.width / (scale || 1)
  const h = size.height / (scale || 1)

  function select(point: Marker) {
    setSelected(point.id)
    setCenter({ longitude: point.longitude, latitude: point.latitude })
  }
  function pan(x: number, y: number) {
    setCenter({
      longitude: wrap(center.longitude + (x * Math.min(w, 360)) / 5),
      latitude: clamp(center.latitude + (y * Math.min(h, 180)) / 5),
    })
  }
  function reset() {
    setSelected(undefined)
    setCenter({ longitude: 0, latitude: 0 })
    setZoom(1)
  }

  return (
    <View style={styles.root}>
      <View
        style={styles.viewport}
        testID="host-viewport"
        onLayout={({ nativeEvent: { layout } }) => setSize(layout)}
      >
        {scale > 0 && (
          <View
            style={{
              width: Math.min(size.width, 360 * scale),
              height: size.height,
              overflow: 'hidden',
            }}
          >
            <Svg
              width="100%"
              height="100%"
              viewBox={`${(180 + center.longitude - Math.min(w, 360) / 2) * 10} ${(90 - center.latitude - h / 2) * 10} ${Math.min(w, 360) * 10} ${h * 10}`}
            >
              <Path d={land} fill={palette.gray[500]} fillRule="evenodd" />
              {Math.abs(center.longitude) + Math.min(w, 360) / 2 > 180 && (
                <Path
                  d={land}
                  fill={palette.gray[500]}
                  fillRule="evenodd"
                  translateX={center.longitude > 0 ? 3600 : -3600}
                />
              )}
            </Svg>
            {points.map((point) => {
              const x = (Math.min(w, 360) / 2 + wrap(point.longitude - center.longitude)) * scale
              const y = size.height / 2 - (point.latitude - center.latitude) * scale
              if (x < 0 || y < 0 || x > size.width || y > size.height) return null
              return (
                <Pressable
                  key={point.id}
                  accessibilityLabel={point.title}
                  accessibilityRole="button"
                  focusable={false}
                  hitSlop={6}
                  onPress={() => select(point)}
                  style={[
                    styles.marker,
                    { left: x - 6, top: y - 6 },
                    point.id === selected && styles.selected,
                  ]}
                />
              )
            })}
          </View>
        )}
      </View>
      <View style={styles.bar}>
        {points.length > 0 && (
          <Control
            label="Next host"
            text="›"
            press={() => select(points[(index + 1) % points.length])}
          />
        )}
        <Text style={styles.title} numberOfLines={1}>
          {active
            ? `${(index + 1).toLocaleString()}/${points.length.toLocaleString()} · ${active.title}`
            : `Hosts: ${points.length.toLocaleString()}`}
        </Text>
      </View>
      <View style={styles.bar}>
        <Control label="Zoom out" text="−" press={() => setZoom(Math.max(1, zoom / 2))} />
        <Control label="Zoom in" text="+" press={() => setZoom(Math.min(32, zoom * 2))} />
        <Control label="Pan west" text="←" press={() => pan(-1, 0)} />
        <Control label="Pan north" text="↑" press={() => pan(0, 1)} />
        <Control label="Pan south" text="↓" press={() => pan(0, -1)} />
        <Control label="Pan east" text="→" press={() => pan(1, 0)} />
        <Control label="Show all hosts" text="⤢" press={reset} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.gray[900] },
  viewport: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: palette.slate[700],
    overflow: 'hidden',
  },
  marker: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: palette.gray[50],
    backgroundColor: palette.red[500],
  },
  selected: { backgroundColor: palette.yellow[400], zIndex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  control: { alignItems: 'center', justifyContent: 'center', width: 42, height: 40, flexShrink: 1 },
  focus: { backgroundColor: palette.blue[500], borderRadius: 8 },
  glyph: { color: palette.gray[50], fontSize: 22 },
  title: { flex: 1, color: palette.gray[100], fontSize: 14, paddingHorizontal: 8 },
})
