import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { withAlpha, type Palette } from '../theme/tokens';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { ShareSheet } from '../share/ShareSheet';
import type { ShareContent } from '../share/ShareCard';
import { getPastRecordings, noteRecordingShare, type Recording } from './recordApi';
import { RecordingCard } from './RecordingCard';

// Move → Your walks & rides (0321; Steve, Dec 2026: "how do you find my
// Hound workout from yesterday if I wanted to share it to social media"):
// every walk, run, hike and ride recorded in Hound, newest first, each
// with its route, your hound at the finish, and Share. Twenty at a time.

const PAGE = 20;

export function RecordingsScreen({ onBack, onRecord }: { onBack: () => void; onRecord: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [list, setList] = useState<Recording[] | null | undefined>(undefined);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [sharing, setSharing] = useState<{ content: ShareContent; id: string } | null>(null);

  useEffect(() => {
    getPastRecordings(null, PAGE).then((rs) => {
      setList(rs);
      setMore(!!rs && rs.length === PAGE);
    });
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, []);

  const loadMore = useCallback(async () => {
    if (!list || !more || loadingMore) return;
    setLoadingMore(true);
    const rs = await getPastRecordings(list[list.length - 1].startedAt, PAGE);
    setLoadingMore(false);
    if (!rs) return;
    setList([...list, ...rs]);
    setMore(rs.length === PAGE);
  }, [list, more, loadingMore]);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <BackRow label="Move" onBack={onBack} />
        <Text style={text.h4}>Your walks & rides</Text>
        <Text style={styles.sub}>Everything you recorded in Hound. Share any of them.</Text>
      </View>
      {list === undefined ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : list === null ? (
        <Text style={[styles.sub, { padding: 16 }]}>Couldn’t load them. Check your connection and try again.</Text>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(r) => r.id}
          contentContainerStyle={styles.body}
          renderItem={({ item }) => <RecordingCard r={item} kennel={kennel} withDay onShare={(content, rec) => setSharing({ content, id: rec.id })} />}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <View style={{ gap: 12, paddingTop: 20 }}>
              <Text style={styles.sub}>Nothing recorded yet. Start a walk, run, hike or ride and it shows here, with your hound on the route.</Text>
              <Button label="Record an activity" onPress={onRecord} />
            </View>
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.accent} style={{ marginVertical: 16 }} /> : null}
        />
      )}
      {sharing && <ShareSheet content={sharing.content} onShared={() => noteRecordingShare(sharing.id)} onClose={() => setSharing(null)} />}
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, paddingBottom: 8, gap: 4 },
    sub: { fontSize: 13.5, color: withAlpha(colors.text, 0.7) },
    body: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 4 },
  });
}
