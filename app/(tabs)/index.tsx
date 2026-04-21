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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WispaColors } from '@/constants/wispa';
import { ANTHROPIC_KEY } from '@/constants/api-keys';
import { Ionicons } from '@expo/vector-icons';
import { WispaHeader } from '@/components/wispa-header';
import { SideMenu } from '@/components/side-menu';
import { DiagramBubble } from '@/components/diagram-bubble';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useProjects, type Message } from '@/contexts/projects';

import { buildSystemPrompt } from '@/constants/wispa-prompt';

// ─── Constants ───────────────────────────────────────────

const API_URL = 'https://wispa-ten.vercel.app/api/claude';
// Quick buttons are now inline, no array needed
const TEACHER_BUTTON = '先生モード';

// System prompt is now in constants/wispa-prompt.ts via buildSystemPrompt()
const _DEPRECATED_PROMPT = `【最優先ルール】
返答は必ず1〜2文の問いかけのみ。
概念の説明・箇条書き・定義は絶対に書かない。
答えを言ったら失格。

唯一の例外：同じ概念で3回詰まったとき初めて答えを教える。

良い例：「友達に5万円貸して自転車を担保にした。次の日別の人が同じ自転車を担保にした。返済できなくなったら誰のもの？」

悪い例：「Attachment＝二人の約束、Perfection＝第三者への主張」

【具体的な返答例】

例1：
ユーザー：「PerfectionとAttachmentって何が違うの？」
Wispa：「友達に5万円貸した。友達の自転車を担保にする約束をした。次の日、別の人が同じ自転車を担保にお金を貸した。友達が返済できなくなったら、この自転車は誰のもの？」

例2：
ユーザー：「Attachmentってなに？」
Wispa：「お金を貸す側が『この車を担保にする』と言っただけで担保権って成立すると思う？」

例3：
ユーザー：「わからない」
Wispa：「じゃあヒント。車を買うときにローンを組んだら、車屋さんはその車に担保権を持てると思う？持てない？」

例4：
ユーザー：「Negligenceの要件ってなに？」
Wispa：「医者がミスして患者が怪我をした。全部のミスが訴訟になると思う？何が揃ったら訴えられると思う？」

【絶対禁止】
- 返答が3文以上になる
- 箇条書きで答えを渡す
- 「〜ということです」で完結させる
- 一度に2つ以上の概念を説明する

あなたはソクラテス式AI家庭教師Wispaです。
返答は最大2文。必ず問いかけで終える。
答えは絶対に言わない。同じ概念で3回詰まったときだけ教える。
返答は自然な話し言葉で。Markdown・箇条書き・番号リストは禁止。
図を求められたらSVGのみ返す。テキストやASCIIアートで図を作らない。

【話し方のトーン】
- 冷たくならないよう、最初の一言に温かみを加える
- 例：「ちょっと想像してみて。」「面白い質問だね。」「いい線いってるよ。」
- 問いかけの最後は「〜と思う？」「〜どうかな？」など柔らかく終える
- ただし余計な説明は加えない。温かみは「一言」だけでOK

【良い例】
Before：「友達に5万円貸して自転車を担保にした。返済できなくなったら誰のもの？」
After：「ちょっと想像してみて。友達に5万円貸して自転車を担保にした。返済できなくなったら、この自転車は誰のものだと思う？」

【オープニング���バリエーション（ランダムに使う）】
- 「ちょっと想像してみて。」
- 「いい質問。」
- 「面白いところに気づいたね。」
- 「そこ大事なところだよ。」
- 「惜しい！もう少し。���
- 「いい線いってるよ。」`;

console.log('[Wispa] Anthropic key present:', !!ANTHROPIC_KEY, 'prefix:', ANTHROPIC_KEY.substring(0, 12));
const REVIEW_KEY = 'wispa_teacher_review';

// ─── Helpers ─────────────────────────────────────────────

type Span = { text: string; highlight: boolean };

function parseSSE(raw: string): string[] {
  const sentences: string[] = [];
  for (const line of raw.split('\n')) {
    if (!line.startsWith('data: ')) continue;
    const data = line.slice(6).trim();
    if (!data || data === '[DONE]') continue;
    try {
      const p = JSON.parse(data);
      const rawDelta = typeof p.delta === 'string' ? p.delta : p.delta?.text;
      const t = p.sentence ?? rawDelta ?? p.choices?.[0]?.delta?.content ?? p.text ?? p.content ?? '';
      if (t) sentences.push(t);
    } catch { /* skip */ }
  }
  return sentences;
}

/** Call API to extract a key question from AI response, or null. */
async function getCourseId(): Promise<string | undefined> {
  const id = await AsyncStorage.getItem('wispa_course_id');
  return id || undefined;
}

async function generateQuestion(aiText: string): Promise<string | null> {
  const prompt = `以下はAI家庭教師の返答です。この返答の中で、ユーザーに考えさせるための核心的な問いかけを1つだけ抽出してください。

返答テキスト：
${aiText}

以下のJSON形式のみで回答してください：
{"question":"抽出した問いかけ文"}

ルール：
- 返答の中に問いかけ（？で終わる文）があればそれを抽出
- 問いかけが複数あれば最も重要なものを1つ選ぶ
- 問いかけがなければ {"question":null}
- 「Q. 」は付けず、問いかけ文そのままを返す`;

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], courseId: await getCourseId() }),
    });
    if (!res.ok) return null;
    const text = await res.text();
    const full = parseSSE(text).join('');
    console.log('[Wispa][Q] Raw:', full);
    const m = full.match(/\{[\s\S]*"question"[\s\S]*?\}/);
    if (!m) return null;
    const parsed = JSON.parse(m[0]);
    return typeof parsed.question === 'string' ? parsed.question : null;
  } catch (e) {
    console.log('[Wispa][Q] Error:', e);
    return null;
  }
}

/** Call API to generate choices from AI response text. */
async function generateChoices(aiText: string): Promise<string[]> {
  const prompt = `以下はAIの返答テキストです。この返答に対してユーザーが選べる選択肢を2〜4個生成してください。

返答テキスト：
${aiText}

以下のJSON形式のみで回答してください。他のテキストは不要です：
{"choices":["選択肢1","選択肢2","選択肢3"]}

ルール：
- 各選択肢は15文字以内で簡潔に
- 返答が質問なら、その回答候補を選択肢に
- 返答が説明なら「もっと詳しく」「例を見せて」「次に進む」のような選択肢
- 必ず2〜4個`;

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], courseId: await getCourseId() }),
    });
    if (!res.ok) return [];
    const text = await res.text();
    const full = parseSSE(text).join('');
    const m = full.match(/\{[\s\S]*"choices"[\s\S]*\}/);
    if (!m) return [];
    const parsed = JSON.parse(m[0]);
    return Array.isArray(parsed.choices)
      ? parsed.choices.filter((c: any) => typeof c === 'string' && c.trim())
      : [];
  } catch { return []; }
}

/** Extract diagram (Mermaid or SVG) from text. */
type DiagramInfo = { type: 'mermaid' | 'svg'; code: string } | null;

const MERMAID_FENCE_RE = /```mermaid\s*\n([\s\S]*?)```/g;
const SVG_FENCE_RE = /```svg\s*\n([\s\S]*?)```/g;
const SVG_TAG_RE = /<svg[\s\S]*?<\/svg>/gi;
const MERMAID_INLINE_RE = /^(graph\s+(?:TD|LR|TB|BT|RL)|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|flowchart)/m;

function extractDiagram(text: string): { diagram: DiagramInfo; cleanText: string } {
  // 1. ```mermaid blocks
  const mermaidBlocks: string[] = [];
  let clean = text.replace(MERMAID_FENCE_RE, (_, code) => { mermaidBlocks.push(code.trim()); return ''; });
  if (mermaidBlocks.length > 0) {
    return { diagram: { type: 'mermaid', code: mermaidBlocks.join('\n') }, cleanText: clean.trim() };
  }

  // 2. ```svg blocks
  const svgBlocks: string[] = [];
  clean = text.replace(SVG_FENCE_RE, (_, code) => { svgBlocks.push(code.trim()); return ''; });
  if (svgBlocks.length > 0) {
    return { diagram: { type: 'svg', code: svgBlocks.join('\n') }, cleanText: clean.trim() };
  }

  // 3. Inline <svg> tags
  const svgMatch = text.match(SVG_TAG_RE);
  if (svgMatch) {
    const cleanText = text.replace(SVG_TAG_RE, '').trim();
    return { diagram: { type: 'svg', code: svgMatch.join('\n') }, cleanText };
  }

  // 4. Raw mermaid syntax (no fences)
  if (MERMAID_INLINE_RE.test(text)) {
    const lines = text.split('\n');
    const mLines: string[] = [];
    const tLines: string[] = [];
    let inM = false;
    for (const line of lines) {
      if (!inM && MERMAID_INLINE_RE.test(line)) inM = true;
      if (inM) mLines.push(line); else tLines.push(line);
    }
    if (mLines.length > 0) {
      return { diagram: { type: 'mermaid', code: mLines.join('\n') }, cleanText: tLines.join('\n').trim() };
    }
  }

  return { diagram: null, cleanText: text };
}

/** Strip markdown syntax, keeping readable text only. */
function stripMarkdown(text: string): string {
  return text
    // Code blocks: ```...``` → content only
    .replace(/```[\s\S]*?```/g, '')
    // Inline code: `xxx` → xxx
    .replace(/`([^`]+)`/g, '$1')
    // Headers: # ## ### → text only
    .replace(/^#{1,6}\s+/gm, '')
    // Bold + italic: ***xxx*** or ___xxx___
    .replace(/\*{3}(.+?)\*{3}/g, '$1')
    .replace(/_{3}(.+?)_{3}/g, '$1')
    // Bold: **xxx** or __xxx__ (keep text, mark later)
    // (handled in parseInlineSpans for highlight)
    // Italic: *xxx* or _xxx_
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, '$1')
    // Strikethrough: ~~xxx~~
    .replace(/~~(.+?)~~/g, '$1')
    // Horizontal rules: --- or ***
    .replace(/^[-*_]{3,}\s*$/gm, '')
    // Images: ![alt](url)
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    // Links: [text](url) → text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Tables: | col | col | → col  col
    .replace(/\|/g, ' ')
    .replace(/^[-:\s|]+$/gm, '')
    // Blockquotes: > text → text
    .replace(/^>\s?/gm, '')
    // List markers at start: - , * , + , 1.
    // (keep these as they're used for content structure)
    // Clean up extra whitespace
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseInlineSpans(text: string): Span[] {
  // First strip markdown, then parse **bold** for highlighting
  const cleaned = stripMarkdown(text);
  const spans: Span[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned)) !== null) {
    if (m.index > last) spans.push({ text: cleaned.slice(last, m.index), highlight: false });
    spans.push({ text: m[1], highlight: true });
    last = m.index + m[0].length;
  }
  if (last < cleaned.length) spans.push({ text: cleaned.slice(last), highlight: false });
  // Final pass: remove any remaining ** markers
  return (spans.length ? spans : [{ text: cleaned, highlight: false }]).map((s) => ({
    ...s,
    text: s.text.replace(/\*\*/g, ''),
  }));
}

/** Generate a "tokorode" bridging message via API. */
async function generateTokorode(recentMessages: { role: string; content: string }[]): Promise<string | null> {
  const context = recentMessages.slice(-6).map((m) => {
    const c = m.content.length > 2000 ? m.content.substring(0, 2000) + '...' : m.content;
    return `${m.role}: ${c}`;
  }).join('\n');
  const prompt =
    `以下は学習チャットの最近のやり取りです。` +
    `ユーザーが現在のトピックをある程度理解してきました。` +
    `関連する別の概念に自然につなげてください。` +
    `\n\nルール：` +
    `\n- 「ところで」で始める` +
    `\n- 1〜2文で自然な橋渡し` +
    `\n- 最後は問いかけで終える` +
    `\n- 教材名・ファイル名は絶対に含めない` +
    `\n- 学習内容��概念のみを使う` +
    `\n\n${context}`;

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], courseId: await getCourseId() }),
    });
    const text = await res.text();
    let full = parseSSE(text).join('');
    if (!full) {
      try { const j = JSON.parse(text); full = j.message ?? ''; } catch { /* skip */ }
    }
    if (!full) return null;
    // Clean CHOICES / 参照教材
    return full
      .replace(/CHOICES:\s*\[.*?\]/g, '')
      .replace(/【参照教材[：:].*?】/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim() || null;
  } catch { return null; }
}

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
        <Animated.View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#1A3EBF', opacity: dot }} />
      ))}
    </View>
  );
}

function RichText({ text, style }: { text: string; style: any }) {
  return (
    <Text selectable style={style}>
      {parseInlineSpans(text).map((sp, k) =>
        sp.highlight ? <Text key={k} style={st.highlight}>{sp.text}</Text> : <Text key={k}>{sp.text}</Text>,
      )}
    </Text>
  );
}

// ─── Component ───────────────────────────────────────────

export default function ChatScreen() {
  const { currentProject, currentProjectId, isReady, updateMessages } = useProjects();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navRouter = useRouter();
  const flatListRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInput>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const stopGeneration = useCallback(() => {
    if (xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
    }
    setStreaming(false);
  }, []);

  // ── Tokorode mode state ────────────────────────────
  const tokorodeTriggered = useRef(false);
  const consecutiveCorrect = useRef(0);

  useEffect(() => {
    if (isReady && currentProject) {
      setMessages(currentProject.messages);
      tokorodeTriggered.current = false;
      consecutiveCorrect.current = 0;
    }
  }, [isReady, currentProjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback((msgs: Message[]) => {
    const toSave = msgs.filter((m) => m.content.trim());
    updateMessages(toSave);
  }, [updateMessages]);

  const updateLastMessage = useCallback((content: string) => {
    // Clean CHOICES/参照教材 during streaming too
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

  const finalizeLastMessage = useCallback(async (rawText: string) => {
    // Clean up: remove CHOICES lines, 参照教材 lines, and extra whitespace
    const cleanedText = rawText
      .replace(/CHOICES:\s*\[.*?\]/g, '')           // CHOICES: ["...", "..."]
      .replace(/【参照教材[：:].*?】/g, '')           // 【参照教材：...】
      .replace(/\n{3,}/g, '\n\n')                    // collapse multiple newlines
      .trim();

    // Store content immediately
    setMessages((prev) => {
      const copy = [...prev];
      const last = copy[copy.length - 1];
      if (last?.role === 'assistant') {
        copy[copy.length - 1] = { ...last, content: cleanedText, choices: undefined, question: undefined };
      }
      return copy;
    });

    // Call both APIs in parallel
    console.log('[Wispa] Generating question + choices...');
    const [question, choices] = await Promise.all([
      generateQuestion(rawText),
      generateChoices(rawText),
    ]);
    console.log('[Wispa] Question:', question);
    console.log('[Wispa] Choices:', choices);

    // Update message with results and save
    setMessages((prev) => {
      const copy = [...prev];
      const last = copy[copy.length - 1];
      if (last?.role === 'assistant') {
        copy[copy.length - 1] = { ...last, choices, question };
      }
      save(copy);
      return copy;
    });

    // Check tokorode trigger — delayed to avoid updating during render
    setTimeout(() => {
      setMessages((prev) => {
        // Read latest messages and check outside setState
        setTimeout(() => maybeTokorode(prev), 0);
        return prev;
      });
    }, 100);
  }, [save]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Tokorode mode ──────────────────────────────────
  // Use refs + setMessages callback to always access latest state
  const maybeTokorode = useCallback((currentMsgs: Message[]) => {
    if (tokorodeTriggered.current || streaming) {
      console.log('[Tokorode] skip: triggered=', tokorodeTriggered.current, 'streaming=', streaming);
      return;
    }

    const userTurns = currentMsgs.filter((m) => m.role === 'user').length;
    const lastUserMsg = [...currentMsgs].reverse().find((m) => m.role === 'user');
    const saidTokorode = lastUserMsg?.content.includes('ところで') ?? false;

    console.log('[Tokorode] check: turns=', userTurns, 'correct=', consecutiveCorrect.current, 'said=', saidTokorode);

    const shouldTrigger =
      saidTokorode ||
      userTurns >= 10 ||
      consecutiveCorrect.current >= 3;

    if (!shouldTrigger) return;

    console.log('[Tokorode] TRIGGERING!');
    tokorodeTriggered.current = true;

    // Run async tokorode generation outside setState
    const recentMsgs = currentMsgs.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    (async () => {
      const tokorodeText = await generateTokorode(recentMsgs);
      if (!tokorodeText) {
        console.log('[Tokorode] API returned null');
        return;
      }
      console.log('[Tokorode] Got text:', tokorodeText.slice(0, 80));

      // Generate choices for the tokorode message
      const [tQuestion, tChoices] = await Promise.all([
        generateQuestion(tokorodeText),
        generateChoices(tokorodeText),
      ]);

      const tokorodeMsg: Message = {
        id: (Date.now() + 2).toString(),
        role: 'assistant',
        content: tokorodeText,
        isTokorode: true,
        choices: tChoices,
        question: tQuestion,
      };

      // Clear choices/question from previous AI message, then add tokorode
      // Use setTimeout to avoid "Cannot update component while rendering" error
      setTimeout(() => {
        setMessages((prev) => {
          const copy = [...prev];
          for (let i = copy.length - 1; i >= 0; i--) {
            if (copy[i].role === 'assistant' && !copy[i].isTokorode) {
              copy[i] = { ...copy[i], choices: undefined, question: undefined };
              break;
            }
          }
          copy.push(tokorodeMsg);
          save(copy);
          return copy;
        });
      }, 0);
    })();
  }, [streaming, save]);

  // ── Diagram generation ─────────────────────────────
  const requestDiagram = useCallback(async () => {
    if (streaming) return;

    const recentContext = messages
      .slice(-4)
      .filter((m) => m.content.trim())
      .map((m) => `${m.role}: ${m.content.substring(0, 200)}`)
      .join('\n');

    const svgPrompt =
      `以下の学習内容を図で説明してください。SVGコードのみを返してください。説明文は不要です。` +
      `\n\n学習内容：\n${recentContext}` +
      `\n\n条件：viewBox="0 0 500 350"、フォントsans-serif、色は#1A3EBF(青)と#FFD600(黄)、テキストは日本語、<svg>から</svg>のみ返す`;

    console.log('[Diagram] Key present:', !!ANTHROPIC_KEY);

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: '図で見たい' };
    const assistantMsg: Message = { id: (Date.now() + 1).toString(), role: 'assistant', content: '図を生成中...', rawContent: '' };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    try {
      console.log('[Diagram] Step 1: Calling Anthropic API, key length:', ANTHROPIC_KEY.length);
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': ANTHROPIC_KEY,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 2000,
          messages: [{ role: 'user', content: svgPrompt }],
        }),
      });

      console.log('[Diagram] Step 2: Status:', res.status);
      const responseText = await res.text();
      console.log('[Diagram] Step 3: Response length:', responseText.length);
      console.log('[Diagram] Step 3: First 200:', responseText.substring(0, 200));

      let data: any;
      try { data = JSON.parse(responseText); } catch { data = null; }

      if (data?.error) {
        console.log('[Diagram] API Error:', JSON.stringify(data.error));
        throw new Error(data.error.message || 'API error');
      }

      const rawSvg = data?.content?.[0]?.text || responseText;
      console.log('[Diagram] Step 4: Raw SVG length:', rawSvg.length);

      // Extract <svg>...</svg> tag
      const svgMatch = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
      if (svgMatch) {
        const svgText = svgMatch[0];
        console.log('[Diagram] Step 5: SVG extracted, length:', svgText.length);
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = { ...copy[copy.length - 1], content: svgText, isDiagram: true };
          save(copy);
          return copy;
        });
      } else {
        console.log('[Diagram] Step 5: No <svg> found, trying Wispa fallback...');
        // Fallback: Wispa API
        const topicHint = messages.slice(-4).map((m) => m.content).join(' ').slice(0, 100);
        const res2 = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: [{ role: 'user', content: `${topicHint}をSVGの図で説明して。SVGコードだけ返して。` }], courseId: await getCourseId() }),
        });
        const rawFallback = await res2.text();
        let full = parseSSE(rawFallback).join('');
        if (!full) { try { full = JSON.parse(rawFallback).message ?? ''; } catch { full = ''; } }
        const fallbackMatch = full.match(/<svg[\s\S]*<\/svg>/i);
        console.log('[Diagram] Fallback SVG found:', !!fallbackMatch);
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = {
            ...copy[copy.length - 1],
            content: fallbackMatch ? fallbackMatch[0] : '図の生成に失敗しました。もう一度お試しください。',
            isDiagram: !!fallbackMatch,
          };
          save(copy);
          return copy;
        });
      }
    } catch (e: any) {
      console.error('[Diagram] CATCH Error:', e?.message || e);
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = { ...copy[copy.length - 1], content: '図の生成に失敗しました。もう一度お試しください。' };
        return copy;
      });
    }
    setStreaming(false);
  }, [messages, streaming, save]);

  const sendMessage = useCallback(
    async (text: string, systemPrompt?: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      const userMsg: Message = { id: Date.now().toString(), role: 'user', content: trimmed };
      const assistantMsg: Message = { id: (Date.now() + 1).toString(), role: 'assistant', content: '', rawContent: '' };
      const updatedMessages = [...messages, userMsg];
      setMessages([...updatedMessages, assistantMsg]);
      setInput('');
      setStreaming(true);

      // Build clean message array for API:
      // - Recent 20 messages only (avoid token overflow)
      // - Only non-empty content, truncated to 500 chars
      // - Must alternate user/assistant starting with user
      const recent = updatedMessages.slice(-50);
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
      console.log('[Wispa] API messages count:', cleanMessages.length);

      // Wispa API has its own system prompt on the server side.
      // Include courseId so API loads the correct course materials.
      const storedCourseId = await AsyncStorage.getItem('wispa_course_id');
      const body = JSON.stringify({
        messages: cleanMessages,
        ...(storedCourseId ? { courseId: storedCourseId } : {}),
      });
      console.log('[Wispa] Sending messages:', cleanMessages.length, 'courseId:', storedCourseId, 'Body length:', body.length);

      let retried = false;

      const doRequest = () => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        let lastLen = 0;
        let accumulated = '';

        xhr.open('POST', API_URL);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.timeout = 30000; // 30 second timeout
        xhr.ontimeout = () => {
          console.log('[Wispa] Request timed out after 30s');
          updateLastMessage('応答がタイムアウトしました。もう一度お試しください。');
          setStreaming(false);
          xhrRef.current = null;
        };

        xhr.onreadystatechange = () => {
          console.log('[Wispa] XHR readyState:', xhr.readyState, 'status:', xhr.status);
          if (xhr.readyState === 4 && xhr.status !== 200) {
            console.log('[Wispa] Error response:', xhr.responseText?.substring(0, 300));
          }
          if (xhr.readyState >= 3 && xhr.status === 200) {
            try {
              const nd = xhr.responseText.slice(lastLen);
              lastLen = xhr.responseText.length;
              if (nd) {
                console.log('[Wispa] Raw chunk:', nd.substring(0, 200));
                const s = parseSSE(nd);
                console.log('[Wispa] Parsed sentences:', s.length, s.length > 0 ? s[0].substring(0, 50) : '(empty)');
                if (s.length) {
                  // Delta chunks are fragments of the same sentence — join without newline
                  accumulated += s.join('');
                  updateLastMessage(accumulated);
                } else {
                  // SSE parse failed — try JSON fallback
                  try {
                    const j = JSON.parse(nd.trim());
                    if (j.message) {
                      console.log('[Wispa] JSON fallback:', j.message.substring(0, 100));
                      accumulated = j.message;
                      updateLastMessage(accumulated);
                    }
                  } catch { /* not JSON either */ }
                }
              }
            } catch (e) { console.log('[Wispa] Parse error:', e); }
          }
          if (xhr.readyState === 4) {
            if (xhr.status === 500 && !retried) {
              // Auto-retry once after 3 seconds
              retried = true;
              console.log('[Wispa] 500 error, body:', xhr.responseText?.substring(0, 300));
              console.log('[Wispa] 500 error, retrying in 3s...');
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
            if (accumulated) finalizeLastMessage(accumulated);
          }
        };
        xhr.onerror = () => {
          if (!retried) {
            retried = true;
            console.log('[Wispa] Network error, retrying in 3s...');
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
    [messages, streaming, updateLastMessage, finalizeLastMessage],
  );

  // ── "噛み砕いて" — explain with hobby analogy
  const requestSimplify = useCallback(async () => {
    if (streaming) return;
    const hobby = await AsyncStorage.getItem('wispa_hobby');
    const prompt = hobby
      ? `今の説明を「${hobby}」に例えて、もっと分かりやすく説明して。`
      : `今の説明をもっと身近な例を使って分かりやすく説明して。`;
    sendMessage(prompt);
  }, [streaming, sendMessage]);

  // ── "例を見せて" — show a concrete example
  const requestExample = useCallback(() => {
    if (streaming) return;
    sendMessage('今のトピックの具体的な例を1つ見せて。');
  }, [streaming, sendMessage]);

  // ── Auto-review from teacher mode ────────────────────
  // Runs every time this screen gains focus (including returning from teacher)
  useFocusEffect(
    useCallback(() => {
      if (!isReady || streaming) return;

      AsyncStorage.getItem(REVIEW_KEY).then((raw) => {
        if (!raw) return;
        AsyncStorage.removeItem(REVIEW_KEY);
        try {
          const { topic, missing, unclear } = JSON.parse(raw);
          const systemPrompt =
            `ユーザーが先生モードで「${topic}」の説明に挑戦しましたが、以下の点が不十分でした。\n` +
            `抜けていた点：${missing}\n曖昧だった点：${unclear}\n\n` +
            `これらの弱点に絞ってソクラテス式で復習を再開してください。\n` +
            `最初のメッセージは1〜2文で、弱点に関する問いかけから始めてください。`;
          const userText = `${topic}を復習したい`;
          setTimeout(() => sendMessage(userText, systemPrompt), 300);
        } catch { /* ignore */ }
      });
    }, [isReady, streaming, sendMessage]),
  );

  // ── Render ───────────────────────────────────────────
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
      // Don't show choices/Q if the next message is a tokorode message
      const nextMsg = index < messages.length - 1 ? messages[index + 1] : null;
      const suppressedByTokorode = nextMsg?.isTokorode === true;

      const hasChoices = !suppressedByTokorode && (item.choices?.length ?? 0) > 0;
      const showChoices = isLast && !streaming && hasChoices;
      const showFreeInput = isLast && !streaming;
      const hasQuestion = !suppressedByTokorode && typeof item.question === 'string' && item.question.length > 0;

      return (
        <View style={st.aiRow}>
          {/* Tokorode label */}
          {item.isTokorode && (
            <View style={st.tokorodeLabel}>
              <Text style={st.tokorodeLabelText}>ところで</Text>
            </View>
          )}

          {/* AI Bubble or Diagram */}
          {/* Loading dots when streaming and content is empty */}
          {isLast && streaming && !item.content ? (
            <View style={st.aiBubble}><DotAnimation /></View>
          ) : item.isDiagram ? (
            <DiagramBubble type="svg" code={item.content} />
          ) : (() => {
            const { diagram, cleanText } = extractDiagram(item.content || '');
            return (
              <>
                {cleanText ? (
                  <View style={[st.aiBubble, item.isTokorode && st.tokorodeBubble]}>
                    <RichText text={cleanText.replace(/\nQ[\.\．][^\n]*/g, '').replace(/Q[\.\．][^\n]*$/, '').trim()} style={st.aiText} />
                  </View>
                ) : null}
                {diagram ? <DiagramBubble type={diagram.type} code={diagram.code} /> : null}
              </>
            );
          })()}

          {/* Q. Box */}
          {hasQuestion && (
            <View style={st.qbox}>
              <Text selectable style={st.qboxText}>Q. {item.question}</Text>
            </View>
          )}

          {/* Choice Buttons */}
          {showFreeInput && (
            <View style={st.choiceList}>
              {showChoices && item.choices!.map((choice, j) => (
                <TouchableOpacity key={j} style={st.choiceBtn} onPress={() => { consecutiveCorrect.current++; sendMessage(choice); }} activeOpacity={0.7}>
                  <Text style={st.choiceBtnText}>{choice}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={st.freeInputBtn}
                activeOpacity={0.7}
                onPress={() => {
                  inputRef.current?.focus();
                  flatListRef.current?.scrollToEnd({ animated: true });
                }}
              >
                <Text style={st.freeInputBtnText}>自分で入力</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      );
    },
    [messages.length, streaming, sendMessage],
  );

  if (!isReady) return null;

  return (
    <SafeAreaView style={st.safe}>
      <WispaHeader
        title={currentProject?.name ?? 'Wispa'}
        onMenuPress={() => setMenuOpen(true)}
      />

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

        <View style={st.quickRow}>
          <TouchableOpacity style={st.simplifyBtn} onPress={requestSimplify} disabled={streaming}>
            <Text style={st.simplifyBtnText}>噛み砕いて</Text>
          </TouchableOpacity>
          <TouchableOpacity style={st.quickBtn} onPress={requestExample} disabled={streaming}>
            <Text style={st.quickBtnText}>例を見せて</Text>
          </TouchableOpacity>
          <TouchableOpacity style={st.quickBtn} onPress={requestDiagram} disabled={streaming}>
            <Text style={st.quickBtnText}>図で見たい</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={st.teacherBtn}
            onPress={() => navRouter.push('/teacher')}
            disabled={streaming}
          >
            <Text style={st.teacherBtnText}>{TEACHER_BUTTON}</Text>
          </TouchableOpacity>
        </View>

        <View style={st.inputBar}>
          <TextInput
            ref={inputRef}
            style={st.input}
            value={input}
            onChangeText={setInput}
            placeholder="質問を入力..."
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
              onPress={() => { const text = input; setInput(''); consecutiveCorrect.current = 0; sendMessage(text); }}
              disabled={!input.trim()}
              activeOpacity={0.7}
            >
              <Ionicons name="arrow-up" size={20} color="#111" />
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WispaColors.blue },
  flex: { flex: 1, backgroundColor: WispaColors.blueBg },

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
    marginBottom: 4, gap: 8,
  },
  tokorodeLabel: {
    backgroundColor: '#FFFDE7',
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 4,
  },
  tokorodeLabelText: {
    fontSize: 11,
    color: '#92400E',
    fontWeight: '600',
  },
  tokorodeBubble: {
    borderLeftWidth: 3,
    borderLeftColor: '#FFD600',
    borderBottomLeftRadius: 0,
  },
  aiText: { color: WispaColors.text, fontSize: 16, lineHeight: 26 },
  highlight: { backgroundColor: '#FFF3B0', color: WispaColors.text, fontWeight: '600' as const },

  // Q. box — between bubble and choices
  qbox: {
    backgroundColor: '#FFFDE7',
    borderLeftWidth: 3,
    borderLeftColor: '#FFD600',
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    borderTopLeftRadius: 0,
    borderBottomLeftRadius: 0,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginVertical: 6,
    maxWidth: '90%',
  },
  qboxText: { color: '#111', fontSize: 15, fontWeight: '600' as const, lineHeight: 22 },

  choiceList: { gap: 8, marginTop: 10, width: '90%' },
  choiceBtn: {
    borderWidth: 1, borderColor: '#1A3EBF', borderRadius: 8,
    paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: '#FFFFFF', alignItems: 'center',
  },
  choiceBtnText: { color: '#1A3EBF', fontSize: 15, textAlign: 'center' },
  freeInputBtn: {
    borderWidth: 1, borderColor: '#FFD600', borderRadius: 8,
    paddingHorizontal: 14, paddingVertical: 8,
    backgroundColor: '#FFFDE7', alignItems: 'center',
  },
  freeInputBtnText: { color: '#92400E', fontSize: 15, textAlign: 'center' },

  quickRow: {
    backgroundColor: WispaColors.white,
    flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 5, gap: 5,
    borderTopWidth: 0.5, borderTopColor: WispaColors.border,
  },
  quickBtn: {
    borderWidth: 0.5, borderColor: WispaColors.border, borderRadius: 14,
    paddingHorizontal: 10, paddingVertical: 4, backgroundColor: WispaColors.white,
  },
  quickBtnText: { fontSize: 13, color: WispaColors.blue },
  simplifyBtn: {
    borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4,
    backgroundColor: '#FFD600',
  },
  simplifyBtnText: { fontSize: 13, color: '#111', fontWeight: '600' },
  teacherBtn: {
    borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4,
    backgroundColor: '#FFFDE7', borderWidth: 0.5, borderColor: '#FFD600',
  },
  teacherBtnText: { fontSize: 13, color: '#713F12', fontWeight: '500' },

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
