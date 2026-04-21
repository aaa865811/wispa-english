import { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  Animated,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WispaColors } from '@/constants/wispa';
import {
  buildSystemPrompt,
  parseSSE,
  stripMarkdown,
  type Phase,
} from '@/lib/chatEngine';
import type { ReadingFormat } from '@/lib/prompts/reading_question';

const API_URL = 'https://wispa-english-web.vercel.app/api/claude';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  rawContent?: string;
};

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

    xhr.open('POST', API_URL);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.timeout = 120000;

    xhr.onreadystatechange = () => {
      if (xhr.readyState >= 3 && xhr.status === 200) {
        try {
          const nd = xhr.responseText.slice(lastLen);
          lastLen = xhr.responseText.length;
          if (nd) {
            const s = parseSSE(nd);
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
        // Switch to dialogue phase after question is generated
        setPhase('dialogue');
      }
    };
    xhr.onerror = () => {
      updateLastMessage('通信エラーが発生しました。戻ってもう一度お試しください。');
      setStreaming(false);
      xhrRef.current = null;
    };
    xhr.send(body);
  }, [updateLastMessage]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      const systemPrompt = buildSystemPrompt('reading', phase, readingFormat);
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
                const s = parseSSE(nd);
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
    [messages, streaming, phase, updateLastMessage],
  );

  const renderMessage = useCallback(
    ({ item, index }: { item: Message; index: number }) => {
      if (item.role === 'user') {
        return (
          <View style={st.userRow}>
            <View style={st.userBubble}>
              <Text selectable style={st.userText}>{item.content}</Text>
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

  return (
    <SafeAreaView style={st.safe}>
      <View style={st.header}>
        <TouchableOpacity onPress={() => router.back()} style={st.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={st.headerTitle}>
          長文読解（{readingFormat === 'story' ? '物語' : readingFormat === 'email' ? 'Eメール' : '説明文'}）
        </Text>
        <View style={st.phaseTag}>
          <Text style={st.phaseTagText}>
            {phase === 'question' ? '出題中...' : '対話中'}
          </Text>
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

        <View style={st.inputBar}>
          <TextInput
            ref={inputRef}
            style={st.input}
            value={input}
            onChangeText={setInput}
            placeholder={phase === 'question' ? '問題を生成中...' : '解答を入力...'}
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
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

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
});
