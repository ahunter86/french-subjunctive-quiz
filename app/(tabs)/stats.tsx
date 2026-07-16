import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const LIFETIME_KEY = 'lifetime_stats';
const DAILY_KEY = 'daily_stats';
const VERB_KEY = 'verb_stats';
const STREAK_KEY = 'highest_streak';

type DayData = { correct: number; total: number };
type VerbData = { [verb: string]: { correct: number; wrong: number } };

const RANGES = [7, 30, 0]; // 0 = all time
const RANGE_LABELS = ['7 days', '30 days', 'All time'];

export default function StatsScreen() {
  const router = useRouter();
  const [lifetime, setLifetime] = useState({ correct: 0, total: 0 });
  const [highestStreak, setHighestStreak] = useState(0);
  const [dailyData, setDailyData] = useState<{ date: string; pct: number; total: number }[]>([]);
  const [missedVerbs, setMissedVerbs] = useState<{ verb: string; wrong: number; correct: number }[]>([]);
  const [range, setRange] = useState(0); // index into RANGES

  useFocusEffect(
    useCallback(() => {
        loadStats();
        }, [range])
    );

  async function loadStats() {
    try {
      const raw = await AsyncStorage.getItem(LIFETIME_KEY);
      if (raw) setLifetime(JSON.parse(raw));
    } catch {}

    try {
      const raw = await AsyncStorage.getItem(STREAK_KEY);
      if (raw) setHighestStreak(parseInt(raw));
    } catch {}

    try {
      const raw = await AsyncStorage.getItem(DAILY_KEY);
      const daily: { [date: string]: DayData } = raw ? JSON.parse(raw) : {};
      const allDates = Object.keys(daily).sort();
      const rangeVal = RANGES[range];
      const filtered = rangeVal === 0 ? allDates : allDates.slice(-rangeVal);

      // Fill in missing days with 0
      const result: { date: string; pct: number; total: number }[] = [];
      if (filtered.length > 0) {
        const start = new Date(filtered[0]);
        const end = new Date(filtered[filtered.length - 1]);
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const key = d.toISOString().split('T')[0];
          const entry = daily[key];
          result.push({
            date: key,
            pct: entry && entry.total > 0 ? (entry.correct / entry.total) * 100 : 0,
            total: entry?.total ?? 0,
          });
        }
      }
      setDailyData(result);
    } catch {}

    try {
      const raw = await AsyncStorage.getItem(VERB_KEY);
      const verbStats: VerbData = raw ? JSON.parse(raw) : {};
      const sorted = Object.entries(verbStats)
        .map(([verb, data]) => ({ verb, ...data }))
        .filter(v => v.wrong > 0)
        .sort((a, b) => b.wrong - a.wrong)
        .slice(0, 5);
      setMissedVerbs(sorted);
    } catch {}
  }

  const lifetimePct = lifetime.total > 0
    ? ((lifetime.correct / lifetime.total) * 100).toFixed(2)
    : '0.00';

  const graphHeight = 120;
  const maxPct = 100;

  const shortDate = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };

  return (
    <ScrollView style={ss.container} contentContainerStyle={ss.content}>

      {/* Back button */}
      <TouchableOpacity style={ss.backBtn} onPress={() => router.back()}>
        <Text style={ss.backText}>← Back</Text>
      </TouchableOpacity>

      <Text style={ss.title}>Statistics</Text>

      {/* Lifetime stats row */}
      <View style={ss.cardRow}>
        <View style={ss.card}>
          <Text style={ss.cardLabel}>Lifetime %</Text>
          <Text style={ss.cardValue}>{lifetimePct}%</Text>
          <Text style={ss.cardSub}>{lifetime.correct} / {lifetime.total}</Text>
        </View>
        <View style={ss.card}>
          <Text style={ss.cardLabel}>Highest Streak</Text>
          <Text style={ss.cardValue}>🔥 {highestStreak}</Text>
          <Text style={ss.cardSub}>in a row</Text>
        </View>
      </View>

      {/* Daily graph */}
      <View style={ss.section}>
        <View style={ss.sectionHeader}>
          <Text style={ss.sectionTitle}>Daily Accuracy</Text>
          <View style={ss.rangeRow}>
            {RANGE_LABELS.map((label, i) => (
              <TouchableOpacity
                key={i}
                style={[ss.rangeBtn, range === i && ss.rangeBtnActive]}
                onPress={() => setRange(i)}
              >
                <Text style={[ss.rangeBtnText, range === i && ss.rangeBtnTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {dailyData.length === 0 ? (
          <Text style={ss.empty}>No data yet — start quizzing!</Text>
        ) : (
          <View style={ss.graphContainer}>
            {/* Y axis labels */}
            <View style={ss.yAxis}>
              <Text style={ss.yLabel}>100%</Text>
              <Text style={ss.yLabel}>50%</Text>
              <Text style={ss.yLabel}>0%</Text>
            </View>
            {/* Bars */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={[ss.barsContainer, { height: graphHeight + 24 }]}>
                <View style={[ss.bars, { height: graphHeight }]}>
                  {dailyData.map((day, i) => {
                    const barH = (day.pct / maxPct) * graphHeight;
                    const hasData = day.total > 0;
                    return (
                      <View key={i} style={ss.barWrapper}>
                        <View style={[ss.bar, {
                          height: hasData ? Math.max(barH, 3) : 3,
                          backgroundColor: hasData ? '#7b8cde' : '#2a2a4a',
                          marginTop: graphHeight - (hasData ? Math.max(barH, 3) : 3),
                        }]} />
                        <Text style={ss.barLabel}>{shortDate(day.date)}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </ScrollView>
          </View>
        )}
      </View>

      {/* Most missed verbs */}
      <View style={ss.section}>
        <Text style={ss.sectionTitle}>Most Missed Verbs</Text>
        {missedVerbs.length === 0 ? (
          <Text style={ss.empty}>No missed verbs yet!</Text>
        ) : (
          missedVerbs.map((v, i) => {
            const total = v.correct + v.wrong;
            const pct = ((v.wrong / total) * 100).toFixed(0);
            return (
              <View key={v.verb} style={ss.verbRow}>
                <Text style={ss.verbRank}>{i + 1}</Text>
                <View style={ss.verbInfo}>
                  <Text style={ss.verbName}>{v.verb}</Text>
                  <View style={ss.verbBarBg}>
                    <View style={[ss.verbBarFill, { width: `${pct}%` as any }]} />
                  </View>
                </View>
                <Text style={ss.verbPct}>{v.wrong} wrong</Text>
              </View>
            );
          })
        )}
      </View>

    </ScrollView>
  );
}

const ss = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1a2e' },
  content: { padding: 24, paddingTop: 60 },
  backBtn: { marginBottom: 8 },
  backText: { color: '#7b8cde', fontSize: 16 },
  title: { color: '#fff', fontSize: 28, fontWeight: 'bold', marginBottom: 24 },
  cardRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  card: { flex: 1, backgroundColor: '#2a2a4a', borderRadius: 12, padding: 16, alignItems: 'center' },
  cardLabel: { color: '#888', fontSize: 12, marginBottom: 6, textAlign: 'center' },
  cardValue: { color: '#fff', fontSize: 26, fontWeight: 'bold' },
  cardSub: { color: '#666', fontSize: 12, marginTop: 4 },
  section: { backgroundColor: '#2a2a4a', borderRadius: 12, padding: 16, marginBottom: 24 },
  sectionHeader: { marginBottom: 16 },
  sectionTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 10 },
  rangeRow: { flexDirection: 'row', gap: 8 },
  rangeBtn: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: '#444' },
  rangeBtnActive: { backgroundColor: '#7b8cde', borderColor: '#7b8cde' },
  rangeBtnText: { color: '#888', fontSize: 12 },
  rangeBtnTextActive: { color: '#fff' },
  empty: { color: '#666', fontSize: 14, textAlign: 'center', paddingVertical: 16 },
  graphContainer: { flexDirection: 'row' },
  yAxis: { justifyContent: 'space-between', paddingBottom: 24, marginRight: 6 },
  yLabel: { color: '#666', fontSize: 10 },
  barsContainer: { flex: 1 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  barWrapper: { alignItems: 'center', width: 28 },
  bar: { width: 20, borderRadius: 3 },
  barLabel: { color: '#666', fontSize: 9, marginTop: 4 },
  verbRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 10 },
  verbRank: { color: '#666', fontSize: 14, width: 16 },
  verbInfo: { flex: 1 },
  verbName: { color: '#fff', fontSize: 15, marginBottom: 4 },
  verbBarBg: { height: 6, backgroundColor: '#1a1a2e', borderRadius: 3, overflow: 'hidden' },
  verbBarFill: { height: 6, backgroundColor: '#ef5350', borderRadius: 3 },
  verbPct: { color: '#ef5350', fontSize: 13, minWidth: 60, textAlign: 'right' },
});