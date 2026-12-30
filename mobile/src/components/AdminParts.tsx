import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { GameGlanceStrip } from './GamesGlanceCard';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { CaretDownIcon, CaretRightIcon, XIcon } from 'phosphor-react-native';
import { AdminPortal } from './adminPortal';
import { Card } from './Card';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';

// Pieces of the Admin screen's layout (AdminScreen.tsx): the row of
// section pills, a card that's one line until tapped open, and a note
// that shows its first sentence with "More" for the rest.

// Admin on a computer (W1-W2 on the design canvas; Steve, Dec 2026: "If
// there's a way to make it roomier on the web, that would be amazing"): the
// folds inside an AdminGrid are cards three across, and the one opened is
// drawn in the pane beside them (`detail`, a DOM node on the web), not under
// its row. `query` is Admin's search: an AdminGrid then shows only the folds
// that match, wherever they live. On a phone, `wide` is false and only the
// search changes anything.
export interface AdminLayout {
  wide: boolean;
  query: string;
  openKey: string | null;
  setOpenKey: (key: string | null) => void;
  detail: unknown;
  // How many folds each AdminGrid's search matched, for "Nothing matches".
  noteMatches?: (group: string, n: number) => void;
}
const LayoutCtx = createContext<AdminLayout>({ wide: false, query: '', openKey: null, setOpenKey: () => {}, detail: null });
export const AdminLayoutProvider = LayoutCtx.Provider;
export const useAdminLayout = () => useContext(LayoutCtx);
// Inside an AdminGrid: its name (for the search's results) and, on a
// computer, each card's width.
const GridCtx = createContext<{ group: string; tileW: number | null } | null>(null);

// Every word of the search somewhere in the title, the summary or the group.
export function adminMatches(query: string, ...parts: (string | null | undefined)[]): boolean {
  const hay = parts.filter(Boolean).join(' ').toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

function flatten(children: React.ReactNode, out: React.ReactElement[] = []): React.ReactElement[] {
  React.Children.forEach(children, (c) => {
    if (!React.isValidElement(c)) return;
    if (c.type === React.Fragment) flatten((c.props as { children?: React.ReactNode }).children, out);
    else out.push(c);
  });
  return out;
}

// A fold, or a View holding just one (App versions, which Needs you scrolls to).
function foldOf(el: React.ReactElement): React.ReactElement | null {
  if (el.type === AdminFold) return el;
  if (el.type === View) {
    const inner = flatten((el.props as { children?: React.ReactNode }).children);
    if (inner.length === 1 && inner[0].type === AdminFold) return inner[0];
  }
  return null;
}

const TILE_MIN = 240;
const GAP = 12;

// A section of Admin made of folds. On a phone it draws its children as they
// are; on a computer (`grid`) the folds become cards across the width and
// anything else spans it; while Admin's search has words in it, only the
// folds that match are drawn.
export function AdminGrid({ group, grid = true, children }: { group: string; grid?: boolean; children: React.ReactNode }) {
  const { wide, query, noteMatches } = useAdminLayout();
  const [w, setW] = useState(0);
  const items = flatten(children);
  const searching = query.trim().length > 0;
  const shown = searching
    ? items.flatMap((el) => {
        const f = foldOf(el);
        if (!f) return [];
        const p = f.props as { title: string; summary?: string | null; words?: string };
        return adminMatches(query, p.title, p.summary, p.words, group) ? [f] : [];
      })
    : items;
  const matched = searching ? shown.length : -1;
  useEffect(() => {
    if (matched >= 0) noteMatches?.(group, matched);
  }, [matched, group, noteMatches]);
  useEffect(() => () => noteMatches?.(group, 0), [group, noteMatches]);
  const tiles = wide && (grid || searching);
  const cols = Math.max(1, Math.floor((w + GAP) / (TILE_MIN + GAP)));
  const tileW = tiles && w > 0 ? Math.floor((w - GAP * (cols - 1)) / cols) : null;
  const ctx = useMemo(() => ({ group, tileW }), [group, tileW]);
  if (searching && shown.length === 0) return null;
  if (!tiles) {
    return (
      <GridCtx.Provider value={ctx}>
        {searching ? <View style={{ gap: 14 }}>{shown}</View> : children}
      </GridCtx.Provider>
    );
  }
  return (
    <GridCtx.Provider value={ctx}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
        {w > 0 &&
          shown.map((el, i) => {
            const f = foldOf(el);
            return f ? (
              <React.Fragment key={el.key ?? i}>{f}</React.Fragment>
            ) : (
              <View key={el.key ?? i} style={{ width: '100%' }}>
                {el}
              </View>
            );
          })}
      </View>
    </GridCtx.Provider>
  );
}

export function AdminTabs<T extends string>({
  tabs,
  value,
  onChange,
  wrap,
}: {
  tabs: { id: T; label: string; badge?: number }[];
  value: T;
  onChange: (id: T) => void;
  // More than fit on one row (Admin's eight tabs, People's six pills): wrap
  // onto a second row rather than shrink the words.
  wrap?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={[styles.tabs, wrap && styles.tabsWrap]}>
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <Pressable
            key={t.id}
            onPress={() => onChange(t.id)}
            style={[styles.tab, wrap && styles.tabWrap, on && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.badge ? `${t.label}, ${t.badge} waiting` : t.label}
          >
            <Text
              style={[styles.tabLabel, on && styles.tabLabelOn]}
              numberOfLines={1}
              adjustsFontSizeToFit={!wrap}
              minimumFontScale={0.75}
              maxFontSizeMultiplier={1.2}
            >
              {t.label}
            </Text>
            {!!t.badge && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{t.badge}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

// One line (title, a short summary, a caret) until tapped; then the full
// card underneath. Pass `open`/`onOpenChange` to open it from elsewhere
// (Overview's "Needs you"). `words` are more for Admin's search to find it
// by. On a computer, inside an AdminGrid, it's a card, and opened it's drawn
// in the pane beside the grid.
export function AdminFold({
  title,
  icon,
  summary,
  words: _words,
  glance,
  open: openProp,
  onOpenChange,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  summary?: string | null;
  words?: string;
  // A game's card: its play tables (0528's game ids), so the card opens with
  // At a glance's four numbers.
  glance?: string[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const layout = useAdminLayout();
  const grid = useContext(GridCtx);
  const searching = layout.query.trim().length > 0;
  const key = `${grid?.group ?? ''}:${title}`;
  const asTile = layout.wide && grid?.tileW != null;
  const [openState, setOpenState] = useState(false);
  // Opened from elsewhere (Needs you) while it's a card: open it in the pane.
  const prevProp = useRef(openProp);
  useEffect(() => {
    if (asTile && openProp && !prevProp.current) layout.setOpenKey(key);
    prevProp.current = openProp;
  }, [asTile, openProp, key, layout]);
  if (asTile) {
    const on = layout.openKey === key;
    const pick = () => {
      layout.setOpenKey(on ? null : key);
      onOpenChange?.(!on);
    };
    return (
      <>
        <Pressable
          onPress={pick}
          style={{ width: grid!.tileW! }}
          accessibilityRole="button"
          accessibilityState={{ expanded: on }}
          accessibilityLabel={summary ? `${title}. ${summary}` : title}
        >
          <Card style={on ? [styles.tile, styles.tileOn] : styles.tile} elevated={false}>
            <View style={styles.tileHead}>
              {icon}
              <Text style={[styles.foldTitle, { flex: 1 }]} numberOfLines={1}>
                {title}
              </Text>
              <CaretRightIcon size={14} color={on ? colors.accent : withAlpha(colors.text, 0.45)} />
            </View>
            {searching && <Text style={styles.group}>{grid!.group}</Text>}
            <Text style={styles.tileSummary} numberOfLines={2}>
              {summary ?? ''}
            </Text>
          </Card>
        </Pressable>
        {on && (
          <AdminPortal target={layout.detail}>
            <View style={{ gap: 12 }}>
              <View style={styles.detailHead}>
                {/* Most cards say their own name, so the pane's header is small. */}
                <Text style={[styles.group, { flex: 1, paddingTop: 8 }]} numberOfLines={1}>
                  {grid!.group} · {title}
                </Text>
                <Pressable
                  onPress={() => {
                    layout.setOpenKey(null);
                    onOpenChange?.(false);
                  }}
                  hitSlop={8}
                  style={styles.detailClose}
                  accessibilityRole="button"
                  accessibilityLabel={`Close ${title}`}
                >
                  <XIcon size={16} color={withAlpha(colors.text, 0.7)} />
                </Pressable>
              </View>
              {glance && <GameGlanceStrip games={glance} />}
              {children}
            </View>
          </AdminPortal>
        )}
      </>
    );
  }
  const open = openProp ?? openState;
  const toggle = () => {
    setOpenState(!open);
    onOpenChange?.(!open);
  };
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Card style={styles.foldRow} elevated={false}>
          {icon}
          {searching && grid ? (
            <View style={{ gap: 1 }}>
              <Text style={styles.foldTitle}>{title}</Text>
              <Text style={styles.group}>{grid.group}</Text>
            </View>
          ) : (
            <Text style={styles.foldTitle}>{title}</Text>
          )}
          <Text style={styles.foldSummary} numberOfLines={1}>
            {summary ?? ''}
          </Text>
          {open ? (
            <CaretDownIcon size={14} color={withAlpha(colors.text, 0.45)} />
          ) : (
            <CaretRightIcon size={14} color={withAlpha(colors.text, 0.45)} />
          )}
        </Card>
      </Pressable>
      {open && glance && <GameGlanceStrip games={glance} />}
      {open && children}
    </View>
  );
}

// The first sentence up front, the rest behind "More".
export function AdminNote({ short, more }: { short: string; more?: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  return (
    <Text style={styles.note}>
      {short}
      {more ? (
        open ? (
          <>
            {' '}
            {more}{' '}
            <Text style={styles.more} onPress={() => setOpen(false)}>
              Less
            </Text>
          </>
        ) : (
          <Text style={styles.more} onPress={() => setOpen(true)}>
            {' '}
            More ›
          </Text>
        )
      ) : null}
    </Text>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    // One row: each tab as wide as its label, sharing what's left over,
    // so all five fit on a phone.
    tabs: { flexDirection: 'row', gap: 4 },
    tabsWrap: { flexWrap: 'wrap', rowGap: 6 },
    tabWrap: { flexGrow: 0, flexShrink: 0, paddingHorizontal: 11, minHeight: 34 },
    tab: {
      flexGrow: 1,
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.15),
    },
    tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    tabLabel: { flexShrink: 1, fontSize: 12.5, fontFamily: font.heading, color: withAlpha(colors.text, 0.8) },
    tabLabelOn: { color: '#161826', fontFamily: font.headingSemibold },
    badge: {
      minWidth: 16,
      height: 16,
      paddingHorizontal: 4,
      borderRadius: 9,
      backgroundColor: colors.amber,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { fontSize: 11, fontFamily: font.headingSemibold, color: '#1b1d29' },
    foldRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
    foldTitle: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    foldSummary: { flex: 1, textAlign: 'right', fontSize: 13, color: withAlpha(colors.text, 0.55) },
    tile: { gap: 6, minHeight: 84, paddingVertical: 14 },
    tileOn: { borderWidth: 1.5, borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.1) },
    tileHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    tileSummary: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    group: { fontSize: 11, fontFamily: font.headingSemibold, color: colors.accent400 },
    detailHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    detailClose: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: withAlpha(colors.text, 0.08),
    },
    note: { fontSize: 12.5, lineHeight: 17.5, color: withAlpha(colors.text, 0.55) },
    more: { color: colors.accent400, fontFamily: font.heading },
  });
}
