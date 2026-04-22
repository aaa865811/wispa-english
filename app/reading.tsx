import { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WispaColors } from '@/constants/wispa';
import {
  buildSystemPrompt,
  parseSSE,
  createSSEParser,
  stripMarkdown,
  type Phase,
} from '@/lib/chatEngine';
import type { ReadingFormat } from '@/lib/prompts/reading_question';

const API_URL = 'https://wispa-english-web.vercel.app/api/claude';

// ─── Types ───────────────────────────────────────────

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  rawContent?: string;
};

type ParsedQuestion = {
  number: number;
  text: string;
  choices: string[];
  answer: number;
};

type ParsedProblem = {
  passage: string;
  questions: ParsedQuestion[];
};

// ─── Parser ──────────────────────────────────────────

function parseQuestionData(raw: string): ParsedProblem | null {
  const startMarker = '===QUESTION_DATA_START===';
  const endMarker = '===QUESTION_DATA_END===';
  const startIdx = raw.indexOf(startMarker);
  const endIdx = raw.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return null;

  const block = raw.slice(startIdx + startMarker.length, endIdx).trim();

  // Extract passage
  const passageMarker = '===PASSAGE===';
  const firstQuestionMarker = '===QUESTION===';
  const passageStart = block.indexOf(passageMarker);
  const firstQuestion = block.indexOf(firstQuestionMarker);
  if (passageStart === -1 || firstQuestion === -1) return null;

  const passage = block.slice(passageStart + passageMarker.length, firstQuestion).trim();

  // Extract questions
  const questionBlocks = block.split(firstQuestionMarker).slice(1); // skip before first marker
  const questions: ParsedQuestion[] = [];

  for (const qBlock of questionBlocks) {
    const lines = qBlock.trim().split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length < 6) continue; // number + text + 4 choices + answer

    const number = parseInt(lines[0], 10);
    if (isNaN(number)) continue;

    const text = lines[1];
    const choices: string[] = [];
    let answer = 0;

    for (let i = 2; i < lines.length; i++) {
      const choiceMatch = lines[i].match(/^([1-4]):\s*(.+)$/);
      if (choiceMatch) {
        choices[parseInt(choiceMatch[1], 10) - 1] = choiceMatch[2];
        continue;
      }
      const answerMatch = lines[i].match(/^ANSWER:\s*([1-4])$/);
      if (answerMatch) {
        answer = parseInt(answerMatch[1], 10);
      }
    }

    if (choices.length === 4 && choices.every(c => c) && answer >= 1 && answer <= 4) {
      questions.push({ number, text, choices, answer });
    }
  }

  if (questions.length === 0) return null;
  return { passage, questions };
}

// ─── Dot Animation ───────────────────────────────────

function DotAnimation() {
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    const animate = (dot: Animated.Value, delay: number) => {
      Animated.loop(Animated.sequence([
        Animated.delay(delay),
        Animated.timing(dot, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(dot, { toValue: 0.3, duration: 400, useNativeDriver: true }),
      ])).start();
    };
    animate(dot1, 0);
    animate(dot2, 150);
    animate(dot3, 300);
  }, []);
  return (
    <View style={{ flexDirection: 'row', gap: 4, padding: 8 }}>
      {[dot1, dot2, dot3].map((dot, i) => (
        <Animated.View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: WispaColors.blue, opacity: dot }} />
      ))}
    </View>
  );
}

// ─── Format label helper ─────────────────────────────

function formatLabel(f: ReadingFormat): string {
  return f === 'story' ? '物語' : f === 'email' ? 'Eメール' : '説明文';
}

// ─── Main Screen ─────────────────────────────────────

export default function ReadingScreen() {
  const router = useRouter();
  const [readingFormat] = useState<ReadingFormat>(() => {
    const formats: ReadingFormat[] = ['story', 'email', 'essay'];
    return formats[Math.floor(Math.random() * formats.length)];
  });
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [phase, setPhase] = useState<Phase>('question');
  const flatListRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInput>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const hasGeneratedQuestion = useRef(false);

  // Answering phase state
  const [parsedProblem, setParsedProblem] = useState<ParsedProblem | null>(null);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<number, number>>({});
  const [showPassage, setShowPassage] = useState(true);
  const answeringDone = useRef(false);

  // Auto-generate question on mount
  useEffect(() => {
    if (!hasGeneratedQuestion.current) {
      hasGeneratedQuestion.current = true;
      generateQuestion();
    }
  }, []);

  const stopGeneration = useCallback(() => {
    if (xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
    }
    setStreaming(false);
  }, []);

  const updateLastMessage = useCallback((content: string) => {
    const display = content
      .replace(/===QUESTION_DATA_START===[\s\S]*?===QUESTION_DATA_END===/g, '')
      .replace(/CHOICES:\s*\[.*?\]/g, '')
      .replace(/【参照教材[：:].*?】/g, '')
      .trim();
    setMessages((prev) => {
      const copy = [...prev];
      copy[copy.length - 1] = { ...copy[copy.length - 1], content: display, rawContent: content };
      return copy;
    });
  }, []);

  const generateQuestion = useCallback(async () => {
    const systemPrompt = buildSystemPrompt('reading', 'question', readingFormat);
    const assistantMsg: Message = {
      id: Date.now().toString(),
      role: 'assistant',
      content: '',
      rawContent: '',
    };
    setMessages([assistantMsg]);
    setStreaming(true);

    const body = JSON.stringify({
      messages: [{ role: 'user', content: '英検準2級の長文読解問題を1回分作成してください。' }],
      systemPrompt,
    });

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    let accumulated = '';
    let lastLen = 0;
    const sseParser = createSSEParser();

    xhr.open('POST', API_URL);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.timeout = 120000;

    xhr.onreadystatechange = () => {
      if (xhr.readyState >= 3 && xhr.status === 200) {
        try {
          const nd = xhr.responseText.slice(lastLen);
          lastLen = xhr.responseText.length;
          if (nd) {
            const s = sseParser(nd);
            if (s.length) {
              accumulated += s.join('');
              updateLastMessage(accumulated);
            }
          }
        } catch { /* skip */ }
      }
      if (xhr.readyState === 4) {
        if (xhr.status !== 200 && !accumulated) {
          updateLastMessage('問題の生成に失敗しました。戻ってもう一度お試しください。');
        } else if (!accumulated) {
          const s = parseSSE(xhr.responseText);
          accumulated = s.length ? s.join('') : '';
          if (accumulated) updateLastMessage(accumulated);
        }
        setStreaming(false);
        xhrRef.current = null;

        // Try to parse structured data
        const parsed = parseQuestionData(accumulated);
        if (parsed) {
          setParsedProblem(parsed);
          setPhase('question'); // stay in question phase for answering UI
        } else {
          // Fallback: no structured data, go straight to dialogue
          setPhase('dialogue');
        }
      }
    };
    xhr.onerror = () => {
      updateLastMessage('通信エラーが発生しました。戻ってもう一度お試しください。');
      setStreaming(false);
      xhrRef.current = null;
    };
    xhr.send(body);
  }, [readingFormat, updateLastMessage]);

  // Handle choice selection during answering phase
  const handleChoiceSelect = useCallback((questionNumber: number, choice: number) => {
    setUserAnswers(prev => ({ ...prev, [questionNumber]: choice }));
  }, []);

  // Move to next question or trigger submission
  const handleNextQuestion = useCallback(() => {
    if (!parsedProblem) return;
    const currentQ = parsedProblem.questions[currentQuestionIdx];
    if (!userAnswers[currentQ.number]) return; // not answered yet

    if (currentQuestionIdx < parsedProblem.questions.length - 1) {
      setCurrentQuestionIdx(prev => prev + 1);
    } else {
      // All questions answered — submit to dialogue engine
      submitAnswers();
    }
  }, [parsedProblem, currentQuestionIdx, userAnswers]);

  const submitAnswers = useCallback(() => {
    if (!parsedProblem || answeringDone.current) return;
    answeringDone.current = true;

    // Build answer string: "解答：(21)3, (22)1"
    const answerParts = parsedProblem.questions.map(q => {
      return `(${q.number})${userAnswers[q.number]}`;
    });
    const answerText = `解答：${answerParts.join(', ')}`;

    // Include the question text + correct answers for the AI to grade
    const contextParts = parsedProblem.questions.map(q => {
      return `(${q.number}) 正解:${q.answer} 生徒の解答:${userAnswers[q.number]}`;
    });
    const contextText = `\n\n【採点データ（生徒には見えません）】\n${contextParts.join('\n')}`;

    // Clear answering UI, switch to dialogue
    setParsedProblem(null);
    setPhase('dialogue');

    // Send as user message
    sendMessage(answerText + contextText);
  }, [parsedProblem, userAnswers]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      const systemPrompt = buildSystemPrompt('reading', 'dialogue', readingFormat);
      const userMsg: Message = { id: Date.now().toString(), role: 'user', content: trimmed };
      const assistantMsg: Message = { id: (Date.now() + 1).toString(), role: 'assistant', content: '', rawContent: '' };
      const updatedMessages = [...messages, userMsg];
      setMessages([...updatedMessages, assistantMsg]);
      setInput('');
      setStreaming(true);

      // Build clean message array
      const recent = updatedMessages.slice(-30);
      const cleanMessages: { role: string; content: string }[] = [];
      for (const m of recent) {
        const raw = m.content.trim();
        if (!raw) continue;
        const lastRole = cleanMessages.length > 0 ? cleanMessages[cleanMessages.length - 1].role : null;
        if (lastRole === m.role) continue;
        const content = raw.length > 2000 ? raw.substring(0, 2000) + '...' : raw;
        cleanMessages.push({ role: m.role, content });
      }
      while (cleanMessages.length > 0 && cleanMessages[0].role !== 'user') {
        cleanMessages.shift();
      }
      if (cleanMessages.length > 0 && cleanMessages[cleanMessages.length - 1].role !== 'user') {
        cleanMessages.push({ role: 'user', content: trimmed });
      }

      const body = JSON.stringify({ messages: cleanMessages, systemPrompt });
      let retried = false;
      let accumulated = '';

      const doRequest = () => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        let lastLen = 0;
        accumulated = '';
        const sseParser = createSSEParser();

        xhr.open('POST', API_URL);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.timeout = 30000;
        xhr.ontimeout = () => {
          updateLastMessage('応答がタイムアウトしました。もう一度お試しください。');
          setStreaming(false);
          xhrRef.current = null;
        };

        xhr.onreadystatechange = () => {
          if (xhr.readyState >= 3 && xhr.status === 200) {
            try {
              const nd = xhr.responseText.slice(lastLen);
              lastLen = xhr.responseText.length;
              if (nd) {
                const s = sseParser(nd);
                if (s.length) {
                  accumulated += s.join('');
                  updateLastMessage(accumulated);
                } else {
                  try {
                    const j = JSON.parse(nd.trim());
                    if (j.message) { accumulated = j.message; updateLastMessage(accumulated); }
                  } catch { /* skip */ }
                }
              }
            } catch { /* skip */ }
          }
          if (xhr.readyState === 4) {
            if (xhr.status === 500 && !retried) {
              retried = true;
              updateLastMessage('接続エラーが発生しました。再試行中...');
              setTimeout(doRequest, 3000);
              return;
            }
            if (xhr.status !== 200) {
              updateLastMessage('接続エラーが発生しました。少し待ってから再試行してください。');
            } else if (!accumulated) {
              const s = parseSSE(xhr.responseText);
              accumulated = s.length ? s.join('') : '応答を取得できませんでした。';
              updateLastMessage(accumulated);
            }
            setStreaming(false);
            xhrRef.current = null;
          }
        };
        xhr.onerror = () => {
          if (!retried) {
            retried = true;
            updateLastMessage('通信エラーが発生しました。再試行中...');
            setTimeout(doRequest, 3000);
            return;
          }
          updateLastMessage('通信エラーが発生しました。少し待ってから再試行してください。');
          setStreaming(false);
          xhrRef.current = null;
        };
        xhr.send(body);
      };

      doRequest();
    },
    [messages, streaming, readingFormat, updateLastMessage],
  );

  const renderMessage = useCallback(
    ({ item, index }: { item: Message; index: number }) => {
      if (item.role === 'user') {
        // Hide the grading context data from display
        const displayContent = item.content.replace(/\n\n【採点データ（生徒には見えません）】[\s\S]*$/, '');
        return (
          <View style={st.userRow}>
            <View style={st.userBubble}>
              <Text selectable style={st.userText}>{displayContent}</Text>
            </View>
          </View>
        );
      }
      const isLast = index === messages.length - 1;
      return (
        <View style={st.aiRow}>
          {isLast && streaming && !item.content ? (
            <View style={st.aiBubble}><DotAnimation /></View>
          ) : (
            <View style={st.aiBubble}>
              <Text selectable style={st.aiText}>{stripMarkdown(item.content)}</Text>
            </View>
          )}
        </View>
      );
    },
    [messages.length, streaming],
  );

  // ─── Answering Phase UI ──────────────────────────────

  if (parsedProblem && phase === 'question' && !streaming) {
    const q = parsedProblem.questions[currentQuestionIdx];
    const totalQ = parsedProblem.questions.length;
    const selectedChoice = userAnswers[q.number];
    const isLastQuestion = currentQuestionIdx === totalQ - 1;

    return (
      <SafeAreaView style={st.safe}>
        <View style={st.header}>
          <TouchableOpacity onPress={() => router.back()} style={st.backBtn}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={st.headerTitle}>長文読解（{formatLabel(readingFormat)}）</Text>
          <View style={st.phaseTag}>
            <Text style={st.phaseTagText}>問 {currentQuestionIdx + 1}/{totalQ}</Text>
          </View>
        </View>

        <ScrollView style={st.answerContainer} contentContainerStyle={st.answerContent}>
          {/* Passage toggle */}
          <TouchableOpacity
            style={st.passageToggle}
            onPress={() => setShowPassage(prev => !prev)}
            activeOpacity={0.7}
          >
            <Ionicons name={showPassage ? 'chevron-up' : 'chevron-down'} size={18} color={WispaColors.blue} />
            <Text style={st.passageToggleText}>
              {showPassage ? '本文を閉じる' : '本文を開く'}
            </Text>
          </TouchableOpacity>

          {showPassage && (
            <View style={st.passageBox}>
              <Text selectable style={st.passageText}>{parsedProblem.passage}</Text>
            </View>
          )}

          {/* Question */}
          <View style={st.questionBox}>
            <Text style={st.questionNumber}>({q.number})</Text>
            <Text style={st.questionText}>{q.text}</Text>
          </View>

          {/* Choices */}
          {q.choices.map((choice, idx) => {
            const choiceNum = idx + 1;
            const isSelected = selectedChoice === choiceNum;
            return (
              <TouchableOpacity
                key={choiceNum}
                style={[st.choiceBtn, isSelected && st.choiceBtnSelected]}
                onPress={() => handleChoiceSelect(q.number, choiceNum)}
                activeOpacity={0.7}
              >
                <View style={[st.choiceNumber, isSelected && st.choiceNumberSelected]}>
                  <Text style={[st.choiceNumberText, isSelected && st.choiceNumberTextSelected]}>
                    {choiceNum}
                  </Text>
                </View>
                <Text style={[st.choiceText, isSelected && st.choiceTextSelected]}>
                  {choice}
                </Text>
              </TouchableOpacity>
            );
          })}

          {/* Next / Submit button */}
          <TouchableOpacity
            style={[st.nextBtn, !selectedChoice && st.nextBtnDisabled]}
            onPress={handleNextQuestion}
            disabled={!selectedChoice}
            activeOpacity={0.7}
          >
            <Text style={st.nextBtnText}>
              {isLastQuestion ? '答え合わせ' : '次の問題へ'}
            </Text>
            <Ionicons
              name={isLastQuestion ? 'checkmark-circle' : 'arrow-forward'}
              size={20}
              color="#FFFFFF"
            />
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ─── Generating / Dialogue Phase UI ────────────────

  const phaseLabel = phase === 'question' ? '出題中...'
    : parsedProblem ? '解答中' : '対話中';

  return (
    <SafeAreaView style={st.safe}>
      <View style={st.header}>
        <TouchableOpacity onPress={() => router.back()} style={st.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={st.headerTitle}>長文読解（{formatLabel(readingFormat)}）</Text>
        <View style={st.phaseTag}>
          <Text style={st.phaseTagText}>{phaseLabel}</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={st.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          style={st.messageList}
          contentContainerStyle={st.messageContent}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        />

        {phase === 'dialogue' && (
          <View style={st.inputBar}>
            <TextInput
              ref={inputRef}
              style={st.input}
              value={input}
              onChangeText={setInput}
              placeholder="メッセージを入力..."
              placeholderTextColor={WispaColors.muted}
              multiline
              maxLength={2000}
              editable={!streaming}
              blurOnSubmit={false}
            />
            {streaming ? (
              <TouchableOpacity style={st.stopBtn} onPress={stopGeneration} activeOpacity={0.7}>
                <Ionicons name="stop" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[st.sendBtn, !input.trim() && st.sendBtnDisabled]}
                onPress={() => sendMessage(input)}
                disabled={!input.trim()}
                activeOpacity={0.7}
              >
                <Ionicons name="arrow-up" size={20} color="#111" />
              </TouchableOpacity>
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WispaColors.blue },
  flex: { flex: 1, backgroundColor: WispaColors.blueBg },
  header: {
    backgroundColor: WispaColors.blue,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backBtn: { padding: 4, marginRight: 8 },
  headerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', flex: 1 },
  phaseTag: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  phaseTagText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },

  // Chat styles
  messageList: { flex: 1, backgroundColor: WispaColors.blueBg },
  messageContent: { padding: 12, paddingBottom: 4, flexGrow: 1 },

  userRow: { alignItems: 'flex-end', marginBottom: 10 },
  userBubble: {
    backgroundColor: WispaColors.blue,
    borderRadius: 16, borderBottomRightRadius: 4,
    paddingHorizontal: 14, paddingVertical: 10, maxWidth: '80%',
  },
  userText: { color: '#FFFFFF', fontSize: 16, lineHeight: 24 },

  aiRow: { alignItems: 'flex-start', marginBottom: 10 },
  aiBubble: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12, borderBottomLeftRadius: 3,
    paddingHorizontal: 13, paddingVertical: 10,
    maxWidth: '90%',
    borderWidth: 0.5, borderColor: '#E8ECFF',
    marginBottom: 4,
  },
  aiText: { color: WispaColors.text, fontSize: 16, lineHeight: 26 },

  inputBar: {
    backgroundColor: WispaColors.white,
    paddingHorizontal: 10, paddingVertical: 6,
    paddingBottom: Platform.OS === 'ios' ? 2 : 6,
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    borderTopWidth: 0.5, borderTopColor: WispaColors.border,
  },
  input: {
    flex: 1, borderWidth: 0.5, borderColor: WispaColors.border,
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8,
    fontSize: 16, color: WispaColors.text, backgroundColor: WispaColors.blueBg,
    maxHeight: 100,
  },
  sendBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: WispaColors.yellow, alignItems: 'center', justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },
  stopBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: '#FF4444', alignItems: 'center', justifyContent: 'center',
  },

  // Answering phase styles
  answerContainer: { flex: 1, backgroundColor: WispaColors.blueBg },
  answerContent: { padding: 16, paddingBottom: 40 },

  passageToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  passageToggleText: {
    color: WispaColors.blue,
    fontSize: 14,
    fontWeight: '600',
  },
  passageBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 0.5,
    borderColor: WispaColors.border,
  },
  passageText: {
    color: WispaColors.text,
    fontSize: 15,
    lineHeight: 24,
  },

  questionBox: {
    marginBottom: 16,
  },
  questionNumber: {
    fontSize: 14,
    fontWeight: '700',
    color: WispaColors.blue,
    marginBottom: 4,
  },
  questionText: {
    fontSize: 16,
    fontWeight: '600',
    color: WispaColors.text,
    lineHeight: 24,
  },

  choiceBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: WispaColors.border,
  },
  choiceBtnSelected: {
    borderColor: WispaColors.blue,
    backgroundColor: '#EEF1FF',
  },
  choiceNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  choiceNumberSelected: {
    backgroundColor: WispaColors.blue,
  },
  choiceNumberText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  choiceNumberTextSelected: {
    color: '#FFFFFF',
  },
  choiceText: {
    flex: 1,
    fontSize: 15,
    color: WispaColors.text,
    lineHeight: 22,
  },
  choiceTextSelected: {
    color: WispaColors.blue,
    fontWeight: '600',
  },

  nextBtn: {
    backgroundColor: WispaColors.blue,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  nextBtnDisabled: {
    opacity: 0.4,
  },
  nextBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
