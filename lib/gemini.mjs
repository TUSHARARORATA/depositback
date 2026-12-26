// Small Gemini REST client. Tries the next model if one is busy, retired or slow.
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
export const VISION_MODELS = (process.env.VISION_MODELS || 'gemini-3.8-flash,gemini-3-flash-preview,gemini-3.5-flash-lite').split(',');
export const FAST_MODELS = (process.env.FAST_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3-flash-preview').split(',');

export function createGemini(key, fetchFn = fetch) {
  return async function generate({ models = FAST_MODELS, contents, system, tools, schema, timeoutMs = 25000, signal }) {
    let last;
    for (const model of models) {
      try {
        const limit = AbortSignal.timeout(timeoutMs);
        const res = await fetchFn(BASE + model + ':generateContent', {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          signal: signal ? AbortSignal.any([signal, limit]) : limit,
          body: JSON.stringify({
            contents, ...(system && { systemInstruction: { parts: [{ text: system }] } }),
            ...(tools && { tools: [{ functionDeclarations: tools }], toolConfig: { functionCallingConfig: { mode: 'ANY' } } }),
            generationConfig: { temperature: 0.1, ...(schema && { responseMimeType: 'application/json', responseSchema: schema }) },
          }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(`${model}: ${res.status} ${body.error?.status || ''}`);
        const content = body.candidates?.[0]?.content;
        if (!content?.parts?.length) throw new Error(`${model}: empty answer`);
        const text = content.parts.filter(p => p.text && !p.thought).map(p => p.text).join('');
        const json = schema ? JSON.parse(text) : undefined;
        return { model, content, text, json, calls: content.parts.filter(p => p.functionCall).map(p => p.functionCall) };
      } catch (e) {
        if (signal?.aborted) throw e;
        last = e;
      }
    }
    throw last;
  };
}
