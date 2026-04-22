import { READING_SOCRATIC_PROMPT } from './prompts/reading_socratic';
import { buildReadingPrompt, type ReadingFormat } from './prompts/reading_question';
import { WRITING_SOCRATIC_PROMPT } from './prompts/writing_socratic';
import { WRITING_QUESTION_PROMPT } from './prompts/writing_question';
import { WRITING_MODEL_PROMPT } from './prompts/writing_model';

export type Mode = 'reading' | 'writing';
export type Phase = 'question' | 'dialogue' | 'model';

const API_URL = 'https://wispa-english-web.vercel.app/api/claude';

export function buildSystemPrompt(mode: Mode, phase: Phase, readingFormat?: ReadingFormat): string {
  if (mode === 'reading') {
    if (phase === 'question') return buildReadingPrompt(readingFormat ?? 'story');
    if (phase === 'dialogue') return READING_SOCRATIC_PROMPT;
  }
  if (mode === 'writing') {
    if (phase === 'question') return WRITING_QUESTION_PROMPT;
    if (phase === 'dialogue') return WRITING_SOCRATIC_PROMPT;
    if (phase === 'model') return WRITING_MODEL_PROMPT;
  }
  throw new Error(`Invalid mode/phase: ${mode}/${phase}`);
}

export function parseSSE(raw: string): string[] {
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

/**
 * Stateful SSE parser that buffers incomplete lines across chunks.
 * Call parser(chunk) for each new chunk; it returns parsed delta strings.
 */
export function createSSEParser(): (chunk: string) => string[] {
  let lineBuffer = '';
  return (chunk: string): string[] => {
    const results: string[] = [];
    const text = lineBuffer + chunk;
    const lines = text.split('\n');
    // Last element may be incomplete — keep it for next call
    lineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const p = JSON.parse(data);
        const rawDelta = typeof p.delta === 'string' ? p.delta : p.delta?.text;
        const t = p.sentence ?? rawDelta ?? p.choices?.[0]?.delta?.content ?? p.text ?? p.content ?? '';
        if (t) results.push(t);
      } catch { /* skip */ }
    }
    return results;
  };
}

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export async function callChatAPI(
  messages: ChatMessage[],
  systemPrompt: string,
): Promise<string> {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, systemPrompt }),
  });

  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }

  const text = await res.text();
  const parsed = parseSSE(text);
  if (parsed.length > 0) {
    return parsed.join('');
  }

  // Fallback: try JSON
  try {
    const j = JSON.parse(text);
    return j.message ?? j.content ?? '';
  } catch {
    return text;
  }
}

/** Strip markdown for display */
export function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*{3}(.+?)\*{3}/g, '$1')
    .replace(/_{3}(.+?)_{3}/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '$1')
    .replace(/(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/^[-*_]{3,}\s*$/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\|/g, ' ')
    .replace(/^[-:\s|]+$/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
