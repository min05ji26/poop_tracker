import Anthropic from '@anthropic-ai/sdk';

// 모델 호출 부분만 분리. 다른 모델로 바꾸거나 테스트할 때 여기만 교체한다

export interface ModelResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface Model {
  generate(system: string, user: string): Promise<ModelResult>;
}

// 한 줄 평은 보통 1~2초면 오지만, 넘으면 끊고 앱이 기본 문구를 쓰게 한다
export const MODEL_TIMEOUT_MS = 15_000;

// Claude API (Anthropic). AI_PROVIDER=claude 일 때. 키는 ANTHROPIC_API_KEY에서만 받는다
export function createClaudeModel(
  apiKey: string,
  model: string,
  fetcher: typeof fetch = fetch,
  timeoutMs: number = MODEL_TIMEOUT_MS
): Model {
  // 재시도하면 앱 쪽 대기 시간이 길어지므로 한 번만 부르고, 실패하면 기본 문구로
  // 주소는 고정 (로컬 환경변수 ANTHROPIC_BASE_URL 등에 끌려가지 않게)
  const client = new Anthropic({ apiKey, baseURL: 'https://api.anthropic.com', fetch: fetcher, timeout: timeoutMs, maxRetries: 0 });
  return {
    async generate(system, user) {
      const res = await client.messages.create({
        model,
        max_tokens: 200,
        // 30자 한 줄이라 생각(thinking) 없이 바로 쓰게 해서 빠르고 싸게
        thinking: { type: 'disabled' },
        system,
        messages: [{ role: 'user', content: user }],
      });
      // 안전 거절(refusal)이면 빈 문장 → 검사에서 막혀 앱은 기본 문구를 쓴다
      const text =
        res.stop_reason === 'refusal'
          ? ''
          : res.content
              .map((b) => (b.type === 'text' ? b.text : ''))
              .join('')
              .trim();
      return { text, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
    },
  };
}

// Google Gemini API (데모 기본값). 키는 GEMINI_API_KEY에서만 받는다
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export function createGeminiModel(
  apiKey: string,
  model: string,
  fetcher: typeof fetch = fetch,
  timeoutMs: number = MODEL_TIMEOUT_MS
): Model {
  return {
    async generate(system, user) {
      const res = await fetcher(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: 0.9, maxOutputTokens: 200 },
        }),
      });
      if (!res.ok) throw new Error(`gemini ${res.status}`);

      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
      };
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
      const usage = data.usageMetadata;
      return {
        text,
        inputTokens: usage?.promptTokenCount,
        // 생각(thinking) 토큰도 출력 요금으로 청구되므로 합쳐서 본다
        outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
      };
    },
  };
}

// 키 없이 로컬·테스트에서 쓰는 가짜 모델. 많았던 모양으로 한 줄 평을 만든다
export function createMockModel(): Model {
  return {
    async generate(_system, user) {
      const shape = /\[많았던 모양\] (\S+)/.exec(user)?.[1] ?? '똥';
      return {
        text: `꾸준히 기록한 ${shape} 수집가 💩`,
        inputTokens: 0,
        outputTokens: 0,
      };
    },
  };
}
