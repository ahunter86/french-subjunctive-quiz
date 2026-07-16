import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform,
  StyleSheet, Text, TextInput, TouchableOpacity,
  View
} from 'react-native';

const PRONOUNS = [
  { label: 'je', col: 1 },
  { label: 'tu', col: 2 },
  { label: 'il/elle', col: 3 },
  { label: 'nous', col: 4 },
  { label: 'vous', col: 5 },
  { label: 'ils/elles', col: 6 },
];

const ACCENTS = ['â', 'æ', 'ç', 'è', 'é', 'ê', 'î', 'ï', 'ô', 'û', 'ü', 'œ'];

const QUEUE_KEY = 'verb_queue';
const HIDE_WELCOME_KEY = 'hide_welcome';
const LIFETIME_KEY = 'lifetime_stats';
const DAILY_KEY = 'daily_stats';
const VERB_KEY = 'verb_stats';
const STREAK_KEY = 'highest_streak';

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function todayKey() {
  return new Date().toISOString().split('T')[0];
}

export default function QuizScreen() {
  const router = useRouter();
  const [verbs, setVerbs] = useState<string[][]>([]);
  const [verb, setVerb] = useState<string[]>([]);
  const [pronoun, setPronoun] = useState(PRONOUNS[0]);
  const [guess, setGuess] = useState('');
  const [feedback, setFeedback] = useState('');
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [streak, setStreak] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showWelcome, setShowWelcome] = useState(false);
  const queueRef = useRef<number[]>([]);
  const inputRef = useRef<TextInput>(null);
  const streakRef = useRef(0);
  const hasStarted = useRef(false);

  useEffect(() => {
    loadCSV();
  }, []);

  async function loadCSV() {
    const asset = Asset.fromModule(require('../../assets/frenchsubjonctiveconjugation.csv'));
    await asset.downloadAsync();
    const text = await FileSystem.readAsStringAsync(asset.localUri!);
    const rows = text.trim().split('\n').slice(1);
    const parsed = rows.map(row => row.split(','));
    setVerbs(parsed);

    try {
      const saved = await AsyncStorage.getItem(QUEUE_KEY);
      if (saved) {
        const parsedQueue = JSON.parse(saved);
        queueRef.current = parsedQueue.length > 0 ? parsedQueue : shuffled(parsed.map((_, i) => i));
      } else {
        queueRef.current = shuffled(parsed.map((_, i) => i));
      }
    } catch {
      queueRef.current = shuffled(parsed.map((_, i) => i));
    }

    try {
      const hideWelcome = await AsyncStorage.getItem(HIDE_WELCOME_KEY);
      if (hideWelcome !== 'true') setShowWelcome(true);
    } catch {
      setShowWelcome(true);
    }

    setLoading(false);
    pickQuestion(parsed);
  }

  async function dismissWelcome(permanent: boolean) {
    if (permanent) await AsyncStorage.setItem(HIDE_WELCOME_KEY, 'true');
    setShowWelcome(false);
  }

  async function pickQuestion(data: string[][]) {
    if (queueRef.current.length === 0) {
      queueRef.current = shuffled(data.map((_, i) => i));
    }
    const nextIndex = queueRef.current.shift()!;
    const selectedVerb = data[nextIndex];
    const isFalloir = selectedVerb[0]?.trim().toLowerCase() === 'falloir';
    const randomPronoun = isFalloir
      ? PRONOUNS[2]
      : PRONOUNS[Math.floor(Math.random() * PRONOUNS.length)];

    try {
      await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queueRef.current));
    } catch {}
    setVerb(selectedVerb);
    setPronoun(randomPronoun);
    setGuess('');
    setFeedback('');
    if (hasStarted.current) {
      setTimeout(() => inputRef.current?.focus(), 100);
    } else {
      hasStarted.current = true;
    }
  }

  async function recordAnswer(isCorrect: boolean, verbName: string) {
    const today = todayKey();

    // Lifetime
    try {
      const raw = await AsyncStorage.getItem(LIFETIME_KEY);
      const lifetime = raw ? JSON.parse(raw) : { correct: 0, total: 0 };
      lifetime.correct += isCorrect ? 1 : 0;
      lifetime.total += 1;
      await AsyncStorage.setItem(LIFETIME_KEY, JSON.stringify(lifetime));
    } catch {}

    // Daily
    try {
      const raw = await AsyncStorage.getItem(DAILY_KEY);
      const daily = raw ? JSON.parse(raw) : {};
      if (!daily[today]) daily[today] = { correct: 0, total: 0 };
      daily[today].correct += isCorrect ? 1 : 0;
      daily[today].total += 1;
      await AsyncStorage.setItem(DAILY_KEY, JSON.stringify(daily));
    } catch {}

    // Per verb
    try {
      const raw = await AsyncStorage.getItem(VERB_KEY);
      const verbStats = raw ? JSON.parse(raw) : {};
      if (!verbStats[verbName]) verbStats[verbName] = { correct: 0, wrong: 0 };
      if (isCorrect) verbStats[verbName].correct += 1;
      else verbStats[verbName].wrong += 1;
      await AsyncStorage.setItem(VERB_KEY, JSON.stringify(verbStats));
    } catch {}

    // Highest streak
    try {
      const newStreak = isCorrect ? streakRef.current + 1 : 0;
      streakRef.current = newStreak;
      const raw = await AsyncStorage.getItem(STREAK_KEY);
      const highest = raw ? parseInt(raw) : 0;
      if (newStreak > highest) {
        await AsyncStorage.setItem(STREAK_KEY, String(newStreak));
      }
    } catch {}
  }

  function checkAnswer() {
    if (!guess.trim()) return;
    const raw = verb[pronoun.col]?.trim().toLowerCase();
    const accepted = raw.split(';').map(s => s.trim());
    const isCorrect = accepted.includes(guess.trim().toLowerCase());
    const verbName = verb[0]?.trim().toLowerCase();
    setScore(s => ({ correct: s.correct + (isCorrect ? 1 : 0), total: s.total + 1 }));
    setStreak(s => {
      const next = isCorrect ? s + 1 : 0;
      streakRef.current = next;
      return next;
    });
    recordAnswer(isCorrect, verbName);
    setFeedback(isCorrect ? 'correct' : 'incorrect');
  }

  function next() {
    pickQuestion(verbs);
  }

  function insertAccent(accent: string) {
    setGuess(g => g + accent);
    inputRef.current?.focus();
  }

  const percentage = score.total > 0
    ? ((score.correct / score.total) * 100).toFixed(2)
    : '0.00';

  if (loading) return (
    <View style={s.container}>
      <Text style={s.loading}>Loading verbs...</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={s.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <Modal visible={showWelcome} transparent animationType="fade">
        <View style={s.modalOverlay}>
          <View style={s.modalBox}>
            <Text style={s.modalTitle}>Bienvenue 👋</Text>
            <Text style={s.modalBody}>
              This app quizzes you on French subjunctive conjugations.{'\n\n'}
              You'll be shown a verb in its infinitive form and asked to conjugate it for a given pronoun in the present subjunctive.{'\n\n'}
              After answering, you'll see the correct conjugation and the verb's meaning.{'\n\n'}
              The app works through all 195 verbs before repeating any, and remembers your progress between sessions.{'\n\n'}
              Use the accent buttons above the keyboard if you need special characters like é, è, ç, etc.
            </Text>
            <View style={s.modalButtons}>
              <TouchableOpacity style={[s.modalBtn, s.modalBtnSecondary]} onPress={() => dismissWelcome(true)}>
                <Text style={s.modalBtnSecondaryText}>Don't show again</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.modalBtn, s.modalBtnPrimary]} onPress={() => dismissWelcome(false)}>
                <Text style={s.modalBtnPrimaryText}>OK</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <TouchableOpacity style={s.statsButton} onPress={() => router.push('/(tabs)/stats')}>
        <View style={s.iconBox}>
          <View style={s.iconBars}>
            <View style={[s.iconBar, { height: 8 }]} />
            <View style={[s.iconBar, { height: 14 }]} />
            <View style={[s.iconBar, { height: 10 }]} />
            <View style={[s.iconBar, { height: 18 }]} />
          </View>
        </View>
      </TouchableOpacity>

      <View style={s.statsRow}>
        <Text style={s.score}>{score.correct} / {score.total} ({percentage}%)</Text>
        {streak >= 2 && <Text style={s.streak}>🔥 {streak}</Text>}
      </View>

      {!feedback ? (
        <>
          <Text style={s.infinitive}>{verb[0]}</Text>
          <Text style={s.prompt}>
            Conjugate for <Text style={s.pronoun}>{pronoun.label}</Text>
          </Text>
          <TextInput
            ref={inputRef}
            style={s.input}
            value={guess}
            onChangeText={setGuess}
            placeholder="your answer..."
            placeholderTextColor="#666"
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={checkAnswer}
          />
          <View style={s.accentRow}>
            {ACCENTS.map(a => (
              <TouchableOpacity key={a} style={s.accentBtn} onPress={() => insertAccent(a)}>
                <Text style={s.accentText}>{a}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity style={s.button} onPress={checkAnswer}>
            <Text style={s.buttonText}>Check</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={s.infinitive}>{verb[0]}</Text>
          <Text style={s.meaning}>{verb[7]}</Text>
          <Text style={s.prompt}>
            <Text style={s.pronoun}>{pronoun.label}</Text>
            {' → '}
          <Text style={s.correctAnswerGreen}>{verb[pronoun.col]?.trim().split(';').join(' or ')}</Text>          </Text>
          <Text style={feedback === 'correct' ? s.correct : s.incorrect}>
            {feedback === 'correct' ? '✅ Correct!' : `❌ Your answer: ${guess}`}
          </Text>
          <TouchableOpacity style={s.button} onPress={next}>
            <Text style={s.buttonText}>Next →</Text>
          </TouchableOpacity>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1a2e', alignItems: 'center', justifyContent: 'center', padding: 24 },
  loading: { color: '#fff', fontSize: 18 },
  statsButton: { position: 'absolute', top: 56, right: 24 },
  iconBox: { width: 36, height: 36, backgroundColor: '#2a2a4a', borderRadius: 8, alignItems: 'center', justifyContent: 'flex-end', padding: 6 },
  iconBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 20 },
  iconBar: { width: 5, backgroundColor: '#7b8cde', borderRadius: 2 },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 32 },
  score: { color: '#888', fontSize: 15 },
  streak: { color: '#ff9800', fontSize: 15, fontWeight: 'bold' },
  meaning: { color: '#a0a0c0', fontSize: 18, marginBottom: 16 },
  infinitive: { color: '#fff', fontSize: 36, fontWeight: 'bold', marginBottom: 8 },
  prompt: { color: '#ccc', fontSize: 18, marginBottom: 24 },
  pronoun: { color: '#7b8cde', fontWeight: 'bold' },
  correctAnswer: { color: '#7b8cde', fontWeight: 'bold' },
  correctAnswerGreen: { color: '#4caf50', fontWeight: 'bold' },
  input: { width: '100%', backgroundColor: '#2a2a4a', color: '#fff', fontSize: 20, padding: 16, borderRadius: 12, marginBottom: 12, textAlign: 'center' },
  accentRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 16 },
  accentBtn: { backgroundColor: '#2a2a4a', paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8 },
  accentText: { color: '#fff', fontSize: 16 },
  button: { backgroundColor: '#7b8cde', paddingVertical: 14, paddingHorizontal: 40, borderRadius: 12 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  correct: { fontSize: 18, marginBottom: 16, color: '#4caf50' },
  incorrect: { fontSize: 18, marginBottom: 16, color: '#ef5350' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalBox: { backgroundColor: '#2a2a4a', borderRadius: 16, padding: 24, width: '100%' },
  modalTitle: { color: '#fff', fontSize: 24, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
  modalBody: { color: '#ccc', fontSize: 15, lineHeight: 22 },
  modalButtons: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24, gap: 12 },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  modalBtnPrimary: { backgroundColor: '#7b8cde' },
  modalBtnPrimaryText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  modalBtnSecondary: { backgroundColor: '#1a1a2e', borderWidth: 1, borderColor: '#555' },
  modalBtnSecondaryText: { color: '#aaa', fontSize: 14 },
});