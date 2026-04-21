import { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Animated,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OPENAI_KEY } from '@/constants/api-keys';

const REVIEW_KEY = 'wispa_teacher_review';
const API_URL = 'https://wispa-ten.vercel.app/api/claude';
const WHISPER_URL = 'https://api.openai.com/v1/audio/transcriptions';

console.log('[Teacher] OpenAI key present:', !!OPENAI_KEY, 'prefix:', OPENAI_KEY.substring(0, 10));
const TIMER_SECONDS = 60;
const PROJECTS_KEY = 'wispa_projects';

const FALLBACK_BOKI = [
  { title: '仕訳の基本', desc: '借方と貸方の仕組みを説明してみてください。' },
  { title: '売掛金・買掛金', desc: '売掛金と買掛金の違いを説明してみてください。' },
  { title: '減価償却', desc: '減価償却の仕組みと計算方法を説明してみてください。' },
  { title: '貸借対照表', desc: '貸借対照表の構造を説明してみてください。' },
];
const FALLBACK_REG = [
  { title: 'Attachment', desc: '担保権がいつ成立するか、3要件を説明してみてください。' },
  { title: 'Perfection', desc: '担保権の優先順位を確保する手続きを説明してみてください。' },
  { title: 'Filing', desc: 'UCC-1 Financing Statementの仕組みを説明してみてください。' },
];

type Topic = { title: string; desc: string };

async function extractTopicsFromHistory(): Promise<Topic[]> {
  try {
    // Get current project messages
    const raw = await AsyncStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    const project = data.projects?.find((p: any) => p.id === data.currentProjectId);
    if (!project?.messages || project.messages.length < 6) return []; // need at least 3 turns

    const recent = project.messages
      .slice(-20)
      .map((m: any) => `${m.role}: ${m.content?.substring(0, 150)}`)
      .join('\n');

    const courseId = await AsyncStorage.getItem('wispa_course_id');
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{
          role: 'user',
          content: `以下の会話履歴から、ユーザーが学習した概念・トピックを3〜5個抽出してください。JSONで返してください：{"topics":["トピック1","トピック2"]}\n\n${recent}`,
        }],
        ...(courseId ? { courseId } : {}),
      }),
    });

    const text = await res.text();
    // Parse SSE or JSON
    let full = '';
    for (const line of text.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      const d = line.slice(6).trim();
      if (!d || d === '[DONE]') continue;
      try {
        const p = JSON.parse(d);
        const t = p.sentence ?? (typeof p.delta === 'string' ? p.delta : p.delta?.text) ?? p.text ?? '';
        if (t) full += t;
      } catch {}
    }
    if (!full) {
      try { const j = JSON.parse(text); full = j.message ?? ''; } catch { full = text; }
    }

    const match = full.match(/\{[\s\S]*"topics"[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed.topics) && parsed.topics.length > 0) {
        return parsed.topics.map((t: string) => ({
          title: t,
          desc: `${t}について説明してみてください。`,
        }));
      }
    }
  } catch (e) {
    console.log('[Teacher] Topic extraction error:', e);
  }
  return [];
}

async function getFallbackTopics(): Promise<Topic[]> {
  const courseName = await AsyncStorage.getItem('wispa_course_name');
  if (courseName && courseName.includes('簿記')) return FALLBACK_BOKI;
  return FALLBACK_REG;
}

type Phase = 'ready' | 'timer' | 'transcribing' | 'feedback';
type InputMode = 'voice' | 'text';

type Feedback = {
  score: number;
  grade: string;
  good: string;
  unclear: string;
  missing: string;
  model: string;
  message: string;
};

// ─── Helpers ─────────────────────────────────────────────

function parseSSE(raw: string): string[] {
  const sentences: string[] = [];
  for (const line of raw.split('\n')) {
    if (!line.startsWith('data: ')) continue;
    const data = line.slice(6).trim();
    if (!data || data === '[DONE]') continue;
    try {
      const p = JSON.parse(data);
      const rawDelta = typeof p.delta === 'string' ? p.delta : p.delta?.text;
      const t = p.sentence ?? rawDelta ?? p.text ?? p.content ?? '';
      if (t) sentences.push(t);
    } catch { /* skip */ }
  }
  return sentences;
}

async function transcribeAudio(uri: string): Promise<string> {
  console.log('[Teacher] Transcribing audio:', uri);
  console.log('[Teacher] Using API key:', !!OPENAI_KEY, 'prefix:', OPENAI_KEY.substring(0, 10));

  if (!OPENAI_KEY) {
    throw new Error('OPENAI_KEY_NOT_SET');
  }

  const formData = new FormData();
  formData.append('file', {
    uri,
    type: 'audio/m4a',
    name: 'recording.m4a',
  } as any);
  formData.append('model', 'whisper-1');
  formData.append('language', 'ja');

  console.log('[Teacher] Sending to Whisper API...');
  const res = await fetch(WHISPER_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_KEY}`,
    },
    body: formData,
  });

  console.log('[Teacher] Whisper response status:', res.status);
  const json = await res.json();
  console.log('[Teacher] Whisper result:', JSON.stringify(json).slice(0, 200));

  if (json.text) return json.text;
  if (json.error) throw new Error(json.error?.message ?? JSON.stringify(json.error));
  return '';
}

async function getFeedback(topic: string, explanation: string): Promise<Feedback> {
  const evalPrompt =
    `先生モードの採点をしてほしい。トピックは${topic}。私の説明は以下の通り：` +
    `\n\n「${explanation}」` +
    `\n\n100点満点で厳しく採点して。「分からない」等の内容のない回答は10点以下にすること。` +
    ` 良い点、曖昧な点、抜けている点、それと模範解答3文を教えて。` +
    ` 点数：XX点の形式で最初に書いて。`;

  console.log('[Teacher] Sending eval, length:', evalPrompt.length);

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: evalPrompt }], courseId: await AsyncStorage.getItem('wispa_course_id') || undefined }),
    });
    const rawText = await res.text();
    console.log('[Teacher] Raw response (first 300):', rawText.slice(0, 300));

    // Try SSE parsing first, fall back to JSON message field
    let full = parseSSE(rawText).join('\n');
    if (!full) {
      try {
        const json = JSON.parse(rawText);
        full = json.message ?? json.text ?? json.content ?? '';
        console.log('[Teacher] Parsed as JSON message:', full.slice(0, 200));
      } catch {
        full = rawText;
      }
    }
    console.log('[Teacher] Parsed feedback text:', full.slice(0, 500));
    return parseNaturalFeedback(full, topic);
  } catch (e) {
    console.log('[Teacher] Feedback error:', e);
  }
  return {
    score: 0, grade: '要復習', good: '評価できませんでした',
    unclear: '-', missing: '-', model: '-', message: 'もう一度基礎に戻ろう',
  };
}

function parseNaturalFeedback(text: string, topic: string): Feedback {
  const lines = text.split('\n').filter((l) => l.trim());
  let good = '', unclear = '', missing = '', model = '';
  let current: 'good' | 'unclear' | 'missing' | 'model' | '' = '';
  let extractedScore = -1;

  for (const line of lines) {
    const lower = line.toLowerCase();

    // Extract score: "点数：75点" or "75点" or "XX/100"
    const scoreMatch = line.match(/(\d{1,3})\s*[点\/]/);
    if (scoreMatch && extractedScore < 0) {
      extractedScore = parseInt(scoreMatch[1], 10);
    }

    if (lower.includes('良い点') || lower.includes('良かった') || lower.includes('正しい') || lower.includes('👍')) {
      current = 'good'; const a = line.replace(/.*[：:]/,'').trim(); if (a) good += a + ' '; continue;
    }
    if (lower.includes('曖昧') || lower.includes('不明確') || lower.includes('もう少し')) {
      current = 'unclear'; const a = line.replace(/.*[：:]/,'').trim(); if (a) unclear += a + ' '; continue;
    }
    if (lower.includes('抜け') || lower.includes('足りない') || lower.includes('不足') || lower.includes('問題点') || lower.includes('悪い')) {
      current = 'missing'; const a = line.replace(/.*[：:]/,'').trim(); if (a) missing += a + ' '; continue;
    }
    if (lower.includes('模範') || lower.includes('改善') || lower.includes('正確な説明')) {
      current = 'model'; const a = line.replace(/.*[：:]/,'').trim(); if (a) model += a + ' '; continue;
    }
    if (current === 'good') good += line.trim() + ' ';
    else if (current === 'unclear') unclear += line.trim() + ' ';
    else if (current === 'missing') missing += line.trim() + ' ';
    else if (current === 'model') model += line.trim() + ' ';
  }

  // Use AI-extracted score if valid, otherwise calculate
  let score: number;
  if (extractedScore >= 0 && extractedScore <= 100) {
    score = extractedScore;
    console.log('[Teacher] Using AI score:', score);
  } else {
    // Fallback: conservative scoring
    score = 0;
    const goodLen = good.trim().length;
    const unclearLen = unclear.trim().length;
    const missingLen = missing.trim().length;

    // Good content exists → some points
    if (goodLen > 30) score += 35;
    else if (goodLen > 10) score += 15;

    // Less unclear → better
    if (unclearLen < 5 || unclear.trim() === '特になし') score += 20;
    else if (unclearLen < 30) score += 10;

    // Less missing → better
    if (missingLen < 5 || missing.trim() === '特になし') score += 25;
    else if (missingLen < 30) score += 10;

    // Some base for having any content
    if (goodLen > 0 || unclearLen > 0) score += 10;

    score = Math.min(100, Math.max(0, score));
    console.log('[Teacher] Calculated score:', score, '(good:', goodLen, 'unclear:', unclearLen, 'missing:', missingLen, ')');
  }

  const { grade, message } = getGrade(score);

  return {
    score, grade,
    good: good.trim() || '特になし',
    unclear: unclear.trim() || '特になし',
    missing: missing.trim() || '特になし',
    model: model.trim() || `${topic}についての詳細は教材を参照してください。`,
    message,
  };
}

function getGrade(score: number) {
  if (score >= 90) return { grade: '完璧', message: '完璧。試験本番でも使える説明' };
  if (score >= 70) return { grade: '良好', message: '惜しい。あと一歩' };
  if (score >= 50) return { grade: '普通', message: '概念は掴めてる。具体例を加えよう' };
  return { grade: '要復習', message: 'もう一度基礎に戻ろう' };
}

// ─── Component ───────────────────────────────────────────

export default function TeacherScreen() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('ready');
  const [inputMode, setInputMode] = useState<InputMode>('voice');
  const [topics, setTopics] = useState<Topic[]>([]);
  const [topicIdx, setTopicIdx] = useState(0);
  const [topicsLoading, setTopicsLoading] = useState(true);
  const [seconds, setSeconds] = useState(TIMER_SECONDS);
  const [userText, setUserText] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const waveAnims = useRef(Array.from({ length: 9 }, () => new Animated.Value(8))).current;

  // Load topics from conversation history or fallback
  useEffect(() => {
    (async () => {
      const extracted = await extractTopicsFromHistory();
      if (extracted.length > 0) {
        console.log('[Teacher] Extracted topics:', extracted.map((t) => t.title));
        setTopics(extracted);
      } else {
        const fallback = await getFallbackTopics();
        console.log('[Teacher] Using fallback topics:', fallback.map((t) => t.title));
        setTopics(fallback);
      }
      setTopicIdx(0);
      setTopicsLoading(false);
    })();
  }, []);

  const topic = topics[topicIdx] || { title: '...', desc: '読み込み中' };

  // ── Timer ──────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'timer') return;
    timerRef.current = setInterval(() => {
      setSeconds((prev) => {
        if (prev <= 1) { clearInterval(timerRef.current!); handleTimerEnd(); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Wave animation for voice mode ──────────────────
  useEffect(() => {
    if (phase !== 'timer' || inputMode !== 'voice') return;
    const anims = waveAnims.map((anim, i) =>
      Animated.loop(Animated.sequence([
        Animated.timing(anim, { toValue: 6 + Math.random() * 24, duration: 300 + i * 50, useNativeDriver: false }),
        Animated.timing(anim, { toValue: 6, duration: 300 + i * 50, useNativeDriver: false }),
      ])),
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [phase, inputMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Recording ──────────────────────────────────────
  const startRecording = async () => {
    try {
      console.log('[Teacher] Requesting mic permission...');
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) {
        Alert.alert('マイクへのアクセス', 'マイクへのアクセスを許可してください。', [{ text: 'OK' }]);
        return false;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      console.log('[Teacher] Starting recording...');
      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
      );
      setRecording(rec);
      console.log('[Teacher] Recording started');
      return true;
    } catch (e) {
      console.error('[Teacher] Recording start error:', e);
      Alert.alert('録音エラー', 'マイクへのアクセスを許可してください。');
      return false;
    }
  };

  const stopRecording = async (): Promise<string | null> => {
    if (!recording) return null;
    try {
      console.log('[Teacher] Stopping recording...');
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecording(null);
      console.log('[Teacher] Recording URI:', uri);
      return uri;
    } catch (e) {
      console.error('[Teacher] Recording stop error:', e);
      setRecording(null);
      return null;
    }
  };

  // ── Handlers ───────────────────────────────────────
  const handleStartVoice = async () => {
    setInputMode('voice');
    setUserText('');
    setSeconds(TIMER_SECONDS);
    const ok = await startRecording();
    if (ok) setPhase('timer');
  };

  const handleStartText = () => {
    setInputMode('text');
    setUserText('');
    setSeconds(TIMER_SECONDS);
    setPhase('timer');
  };

  const handleTimerEnd = async () => {
    if (timerRef.current) clearInterval(timerRef.current);

    if (inputMode === 'voice') {
      // Stop recording and transcribe
      setPhase('transcribing');
      const uri = await stopRecording();

      if (!uri) {
        console.log('[Teacher] No recording URI');
        setPhase('feedback');
        setFeedback({
          score: 0, grade: '未入力', good: '特になし', unclear: '特になし',
          missing: '音声を録音できませんでした', model: '文字入力モードをお試しください。',
          message: '文字入力でもう一度挑戦しよう',
        });
        return;
      }

      try {
        const transcribed = await transcribeAudio(uri);
        console.log('[Teacher] Transcribed text:', transcribed);

        if (!transcribed.trim()) {
          setPhase('feedback');
          setFeedback({
            score: 0, grade: '未入力', good: '特になし', unclear: '特になし',
            missing: '音声を認識できませんでした', model: '文字入力モードをお試しください。',
            message: '音声が認識できませんでした。文字で入力してください。',
          });
          return;
        }

        setUserText(transcribed);
        setPhase('feedback');
        setLoading(true);
        const fb = await getFeedback(topic.title, transcribed);
        console.log('[Teacher] Feedback:', JSON.stringify(fb));
        setFeedback(fb);
        setLoading(false);
      } catch (e) {
        console.error('[Teacher] Transcription error:', e);
        const isKeyMissing = (e as Error)?.message === 'OPENAI_KEY_NOT_SET';
        setPhase('feedback');
        setFeedback({
          score: 0, grade: '未入力', good: '特になし', unclear: '特になし',
          missing: isKeyMissing
            ? 'OpenAI APIキーが設定されていません。.env.localにEXPO_PUBLIC_OPENAI_KEYを設定してください。'
            : '音声の変換に失敗しました',
          model: '文字入力モードをお試しください。',
          message: isKeyMissing
            ? 'APIキーを設定してください'
            : '音声を認識できませんでした。文字で入力してください。',
        });
      }
    } else {
      // Text mode
      setPhase('feedback');
      const explanation = userText.trim();
      console.log('[Teacher] User text:', JSON.stringify(explanation));

      if (!explanation) {
        setFeedback({
          score: 0, grade: '未入力', good: '特になし', unclear: '特になし',
          missing: '説明が入力されませんでした', model: '説明を入力してから停止してください。',
          message: '文字で入力してもう一度挑戦しよう',
        });
        return;
      }

      setLoading(true);
      const fb = await getFeedback(topic.title, explanation);
      console.log('[Teacher] Feedback:', JSON.stringify(fb));
      setFeedback(fb);
      setLoading(false);
    }
  };

  const handleStop = () => handleTimerEnd();

  const handleRetry = () => {
    setPhase('ready');
    setUserText('');
    setFeedback(null);
    setSeconds(TIMER_SECONDS);
    setLoading(false);
  };

  const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${(sec % 60).toString().padStart(2, '0')}`;

  // ─── READY ─────────────────────────────────────────
  if (phase === 'ready') {
    return (
      <SafeAreaView style={st.safeBg}>
        <View style={st.header}>
          <TouchableOpacity onPress={() => router.back()} style={st.backBtn}>
            <Ionicons name="chevron-back" size={22} color="rgba(255,255,255,0.7)" />
          </TouchableOpacity>
          <Text style={st.headerTitle}>先生になるモード</Text>
          <View style={st.timeBadge}><Text style={st.timeBadgeText}>1分</Text></View>
        </View>
        <View style={st.readyBody}>
          {topicsLoading ? (
            <View style={{ alignItems: 'center', padding: 20 }}>
              <ActivityIndicator size="small" color="#1A3EBF" />
              <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 8 }}>トピックを準備中...</Text>
            </View>
          ) : (
          <>
          <View style={st.topicCard}>
            <Text style={st.topicTitle}>{topic.title}について</Text>
            <Text style={st.topicDesc}>{topic.desc}</Text>
          </View>
          <View style={st.timerWrap}>
            <View style={st.timerCircle}>
              <Text style={st.timerNum}>1:00</Text>
              <Text style={st.timerLabel}>準備OK？</Text>
            </View>
          </View>

          <TouchableOpacity style={st.micBtn} onPress={handleStartVoice} activeOpacity={0.8}>
            <Ionicons name="mic" size={28} color="#FFD600" />
          </TouchableOpacity>
          <Text style={st.hintText}>タップして話す</Text>

          <TouchableOpacity style={st.textToggle} onPress={handleStartText}>
            <Text style={st.textToggleHint}>または</Text>
            <Text style={st.textToggleLink}>文字で入力する</Text>
          </TouchableOpacity>

          <TouchableOpacity style={st.skipBtn} onPress={() => setTopicIdx((i) => (i + 1) % (topics.length || 1))}>
            <Text style={st.skipBtnText}>別の質問をする</Text>
          </TouchableOpacity>
          </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  // ─── TRANSCRIBING ──────────────────────────────────
  if (phase === 'transcribing') {
    return (
      <SafeAreaView style={st.safeDark}>
        <View style={st.timerBody}>
          <ActivityIndicator size="large" color="#FFD600" />
          <Text style={st.transcribingText}>音声を変換中...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // ─── TIMER (voice) ─────────────────────────────────
  if (phase === 'timer' && inputMode === 'voice') {
    return (
      <SafeAreaView style={st.safeDark}>
        <View style={st.timerBody}>
          <Text style={st.timerTopLabel}>説明中</Text>
          <Text style={st.timerTopic}>{topic.title}</Text>
          <View style={st.ringWrap}>
            <View style={st.ringContainer}>
              <View style={st.ringBg} />
              <View style={st.ringFg} />
              <View style={st.ringCenter}>
                <Text style={st.ringTime}>{formatTime(seconds)}</Text>
                <Text style={st.ringRemain}>残り</Text>
              </View>
            </View>
          </View>
          <View style={st.waveRow}>
            {waveAnims.map((anim, i) => (
              <Animated.View key={i} style={[st.waveBar, { height: anim }]} />
            ))}
          </View>
          <TouchableOpacity onPress={() => { stopRecording(); setInputMode('text'); }}>
            <Text style={st.switchText}>文字入力に切り替える</Text>
          </TouchableOpacity>
          <TouchableOpacity style={st.stopBtn} onPress={handleStop} activeOpacity={0.7}>
            <View style={st.stopIcon} />
            <Text style={st.stopBtnText}>停止</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ─── TIMER (text) ─────────────────────────────────
  if (phase === 'timer' && inputMode === 'text') {
    return (
      <SafeAreaView style={st.safeDark}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Compact header with timer */}
          <View style={st.textTimerHeader}>
            <View>
              <Text style={st.textTimerTopic}>{topic.title}</Text>
              <Text style={st.textTimerSub}>説明を入力してください</Text>
            </View>
            <View style={st.textTimerBadge}>
              <Text style={st.textTimerTime}>{formatTime(seconds)}</Text>
            </View>
          </View>

          {/* Text input area — fills available space */}
          <TextInput
            style={st.textModeInput}
            value={userText}
            onChangeText={setUserText}
            placeholder="ここに説明を入力..."
            placeholderTextColor="rgba(255,255,255,0.25)"
            multiline
            autoFocus
            textAlignVertical="top"
          />

          {/* Bottom bar */}
          <View style={st.textModeBottom}>
            <Text style={st.textModeCount}>{userText.length}文字</Text>
            <TouchableOpacity style={st.textModeStopBtn} onPress={handleStop} activeOpacity={0.7}>
              <Text style={st.textModeStopText}>採点する</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ─── FEEDBACK ──────────────────────────────────────
  return (
    <SafeAreaView style={st.safeBg}>
      <ScrollView contentContainerStyle={st.fbScroll}>
        {loading ? (
          <View style={st.loadingWrap}>
            <ActivityIndicator size="large" color="#FFD600" />
            <Text style={st.loadingText}>採点中...</Text>
          </View>
        ) : feedback ? (
          <>
            <View style={st.scoreArea}>
              <Text style={st.scoreNum}>{feedback.score}</Text>
              <View style={st.gradeBadge}>
                <Text style={st.gradeBadgeText}>{feedback.grade}</Text>
              </View>
              <Text style={st.scoreMessage}>{feedback.message}</Text>
              <Text style={st.scoreMeta}>{topic.title}</Text>
            </View>

            {/* Show transcribed text if voice mode */}
            {inputMode === 'voice' && userText ? (
              <View style={st.transcriptCard}>
                <Text style={st.transcriptLabel}>あなたの説明（音声認識結果）</Text>
                <Text style={st.transcriptText}>{userText}</Text>
              </View>
            ) : null}

            <View style={st.fbItems}>
              <View style={[st.fbItem, st.fbItemGood]}>
                <View style={[st.fbDot, st.fbDotGood]}><Text style={st.fbDotTextGood}>✓</Text></View>
                <View style={st.fbItemContent}>
                  <Text style={st.fbItemTitle}>説明できた点</Text>
                  <Text style={st.fbItemDesc}>{feedback.good}</Text>
                </View>
              </View>
              <View style={[st.fbItem, st.fbItemWarn]}>
                <View style={[st.fbDot, st.fbDotWarn]}><Text style={st.fbDotTextWarn}>△</Text></View>
                <View style={st.fbItemContent}>
                  <Text style={st.fbItemTitle}>曖昧だった点</Text>
                  <Text style={st.fbItemDesc}>{feedback.unclear}</Text>
                </View>
              </View>
              <View style={[st.fbItem, st.fbItemBad]}>
                <View style={[st.fbDot, st.fbDotBad]}><Text style={st.fbDotTextBad}>✕</Text></View>
                <View style={st.fbItemContent}>
                  <Text style={st.fbItemTitle}>抜けていた点</Text>
                  <Text style={st.fbItemDesc}>{feedback.missing}</Text>
                </View>
              </View>
            </View>

            <View style={st.modelCard}>
              <Text style={st.modelLabel}>模範解答</Text>
              <Text style={st.modelText}>{feedback.model}</Text>
            </View>

            <View style={st.fbButtons}>
              <TouchableOpacity style={st.retryBtn} onPress={handleRetry} activeOpacity={0.8}>
                <Ionicons name="refresh" size={16} color="#1A3EBF" />
                <Text style={st.retryBtnText}>もう一度挑戦</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={st.reviewBtn}
                onPress={async () => {
                  if (feedback) {
                    await AsyncStorage.setItem(REVIEW_KEY, JSON.stringify({
                      topic: topic.title, missing: feedback.missing, unclear: feedback.unclear,
                    }));
                  }
                  router.back();
                }}
                activeOpacity={0.8}
              >
                <Text style={st.reviewBtnText}>この概念を復習する</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────

const st = StyleSheet.create({
  safeBg: { flex: 1, backgroundColor: '#FFFFFF' },
  safeDark: { flex: 1, backgroundColor: '#0D1E6E' },

  header: {
    backgroundColor: '#1A3EBF', paddingTop: Platform.OS === 'android' ? 40 : 8,
    paddingBottom: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center',
  },
  backBtn: { marginRight: 8 },
  headerTitle: { flex: 1, color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  timeBadge: { backgroundColor: '#FFD600', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3 },
  timeBadgeText: { color: '#111', fontSize: 12, fontWeight: '700' },

  readyBody: { flex: 1, alignItems: 'center', padding: 20, gap: 18 },
  topicCard: {
    backgroundColor: '#EEF1FF', borderRadius: 14, padding: 16, width: '100%',
    borderWidth: 0.5, borderColor: '#E8ECFF',
  },
  topicTitle: { fontSize: 16, fontWeight: '700', color: '#1A2566', marginBottom: 4 },
  topicDesc: { fontSize: 14, color: '#64748B', lineHeight: 22 },
  timerWrap: { marginVertical: 8 },
  timerCircle: {
    width: 110, height: 110, borderRadius: 55, borderWidth: 7, borderColor: '#E8ECFF',
    alignItems: 'center', justifyContent: 'center',
  },
  timerNum: { fontSize: 26, fontWeight: '700', color: '#1A2566' },
  timerLabel: { fontSize: 11, color: '#1A3EBF' },
  micBtn: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: '#1A3EBF',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#1A3EBF', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.3, shadowRadius: 16, elevation: 8,
  },
  hintText: { fontSize: 13, color: '#64748B' },
  textToggle: {
    backgroundColor: '#EEF1FF', borderRadius: 10, padding: 12, width: '100%',
    alignItems: 'center', borderWidth: 0.5, borderColor: '#E8ECFF',
  },
  textToggleHint: { fontSize: 11, color: '#64748B' },
  textToggleLink: { fontSize: 13, color: '#1A3EBF', marginTop: 2 },
  skipBtn: {
    width: '100%', borderWidth: 0.5, borderColor: '#E2E8F0',
    borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 'auto',
  },
  skipBtnText: { fontSize: 14, color: '#94A3B8' },

  // Timer
  timerBody: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 20 },
  timerTopLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 12, letterSpacing: 3 },
  timerTopic: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  ringWrap: { marginVertical: 8 },
  ringContainer: { width: 130, height: 130, alignItems: 'center', justifyContent: 'center' },
  ringBg: { ...StyleSheet.absoluteFillObject, borderRadius: 65, borderWidth: 8, borderColor: 'rgba(255,255,255,0.08)' },
  ringFg: { ...StyleSheet.absoluteFillObject, borderRadius: 65, borderWidth: 8, borderColor: '#FFD600' },
  ringCenter: { alignItems: 'center' },
  ringTime: { fontSize: 34, fontWeight: '700', color: '#FFFFFF' },
  ringRemain: { fontSize: 10, color: '#FFD600', letterSpacing: 2 },
  waveRow: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 32 },
  waveBar: { width: 4, borderRadius: 2, backgroundColor: '#FFD600', opacity: 0.8 },
  switchText: { fontSize: 13, color: 'rgba(255,255,255,0.5)', marginTop: 4 },

  // Text mode — keyboard-friendly layout
  textTimerHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: Platform.OS === 'android' ? 40 : 10, paddingBottom: 14,
  },
  textTimerTopic: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  textTimerSub: { color: 'rgba(255,255,255,0.45)', fontSize: 12, marginTop: 2 },
  textTimerBadge: {
    backgroundColor: '#FFD600', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6,
  },
  textTimerTime: { color: '#111', fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  textModeInput: {
    flex: 1, margin: 14, marginTop: 0,
    backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14,
    borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.15)',
    padding: 16, color: '#FFFFFF', fontSize: 16, lineHeight: 26,
    textAlignVertical: 'top',
  },
  textModeBottom: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 10,
    paddingBottom: Platform.OS === 'ios' ? 4 : 10,
    borderTopWidth: 0.5, borderTopColor: 'rgba(255,255,255,0.1)',
  },
  textModeCount: { color: 'rgba(255,255,255,0.35)', fontSize: 13 },
  textModeStopBtn: {
    backgroundColor: '#FFD600', borderRadius: 10, paddingHorizontal: 24, paddingVertical: 10,
  },
  textModeStopText: { color: '#111', fontSize: 15, fontWeight: '700' },

  timerInput: {
    backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12,
    borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.15)',
    padding: 14, width: '100%', minHeight: 100,
    color: '#FFFFFF', fontSize: 15, lineHeight: 24, textAlignVertical: 'top',
  },
  stopBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12,
  },
  stopIcon: { width: 12, height: 12, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.7)' },
  stopBtnText: { color: 'rgba(255,255,255,0.75)', fontSize: 14 },

  transcribingText: { color: 'rgba(255,255,255,0.6)', fontSize: 15, marginTop: 12 },

  // Feedback
  fbScroll: { flexGrow: 1 },
  loadingWrap: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    padding: 60, gap: 16, backgroundColor: '#1A3EBF',
  },
  loadingText: { color: 'rgba(255,255,255,0.6)', fontSize: 15 },

  scoreArea: {
    backgroundColor: '#1A3EBF', alignItems: 'center', paddingVertical: 24, paddingHorizontal: 20,
    borderBottomWidth: 3, borderBottomColor: '#FFD600',
  },
  scoreNum: { fontSize: 56, fontWeight: '800', color: '#FFD600', lineHeight: 64 },
  gradeBadge: {
    backgroundColor: '#FFD600', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 4, marginTop: 8,
  },
  gradeBadgeText: { color: '#111', fontSize: 14, fontWeight: '700' },
  scoreMessage: { color: '#FFFFFF', fontSize: 16, fontWeight: '500', marginTop: 10, textAlign: 'center' },
  scoreMeta: { color: 'rgba(255,255,255,0.4)', fontSize: 12, marginTop: 6 },

  transcriptCard: {
    backgroundColor: '#F5F7FF', borderRadius: 12, padding: 12, margin: 14, marginBottom: 0,
    borderWidth: 0.5, borderColor: '#E8ECFF',
  },
  transcriptLabel: { fontSize: 10, color: '#94A3B8', fontWeight: '600', letterSpacing: 1, marginBottom: 6 },
  transcriptText: { fontSize: 14, color: '#1A2566', lineHeight: 22 },

  fbItems: { padding: 14, gap: 10 },
  fbItem: { borderRadius: 12, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  fbItemGood: { backgroundColor: '#F0FFF4', borderWidth: 0.5, borderColor: '#BBF7D0' },
  fbItemWarn: { backgroundColor: '#FFFEF0', borderWidth: 0.5, borderColor: '#FDE68A' },
  fbItemBad: { backgroundColor: '#FFF5F5', borderWidth: 0.5, borderColor: '#FECACA' },
  fbDot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fbDotGood: { backgroundColor: '#DCFCE7' },
  fbDotWarn: { backgroundColor: '#FEF9C3' },
  fbDotBad: { backgroundColor: '#FEE2E2' },
  fbDotTextGood: { fontSize: 12, fontWeight: '700', color: '#16A34A' },
  fbDotTextWarn: { fontSize: 12, fontWeight: '700', color: '#A16207' },
  fbDotTextBad: { fontSize: 12, fontWeight: '700', color: '#DC2626' },
  fbItemContent: { flex: 1 },
  fbItemTitle: { fontSize: 14, fontWeight: '600', color: '#1A2566', marginBottom: 2 },
  fbItemDesc: { fontSize: 13, color: '#64748B', lineHeight: 20 },

  modelCard: {
    backgroundColor: '#FFFDE7', borderRadius: 12, padding: 14,
    marginHorizontal: 14, borderWidth: 0.5, borderColor: '#FDE68A',
  },
  modelLabel: { fontSize: 10, color: '#92400E', fontWeight: '600', letterSpacing: 1.5, marginBottom: 6 },
  modelText: { fontSize: 14, color: '#111', lineHeight: 22 },

  fbButtons: { paddingHorizontal: 14, marginTop: 14, marginBottom: 28, gap: 10 },
  retryBtn: {
    backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 14,
    borderWidth: 1, borderColor: '#1A3EBF',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  retryBtnText: { color: '#1A3EBF', fontSize: 15, fontWeight: '600' },
  reviewBtn: { backgroundColor: '#FFD600', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  reviewBtnText: { color: '#111', fontSize: 15, fontWeight: '600' },
});
