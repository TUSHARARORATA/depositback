// Small Gemini REST client. If a model fails, or has not answered after a few seconds, the next one is asked too. First good answer wins.
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
export const VISION_MODELS = (process.env.VISION_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3-flash-preview').split(',');
export const FAST_MODELS = (process.env.FAST_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3-flash-preview').split(',');

export function createGemini(key, fetchFn = fetch, hedgeMs = 5000) {
  async function ask(model, { contents, system, tools, schema }, signal) {
    const res = await fetchFn(BASE + model + ':generateContent', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal,
      body: JSON.stringify({
        contents, ...(system && { systemInstruction: { parts: [{ text: system }] } }),
        ...(tools && { tools: [{ functionDeclarations: tools }], toolConfig: { functionCallingConfig: { mode: 'ANY' } } }),
        generationConfig: { ...(/^gemini-3/.test(model) && { thinkingConfig: { thinkingLevel: 'low' } }), ...(schema && { responseMimeType: 'application/json', responseSchema: schema }) },
      }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`${model}: ${res.status} ${body.error?.status || ''} ${(body.error?.details || []).flatMap(d => d.violations || []).map(v => v.quotaId).join(',')}`.trim());
    const content = body.candidates?.[0]?.content;
    if (!content?.parts?.length) throw new Error(`${model}: empty answer`);
    const text = content.parts.filter(p => p.text && !p.thought).map(p => p.text).join('');
    const json = schema ? JSON.parse(text) : undefined;
    return { model, content, text, json, calls: content.parts.filter(p => p.functionCall).map(p => p.functionCall) };
  }

  return function generate({ models = FAST_MODELS, timeoutMs = 25000, signal, ...request }) {
    return new Promise((resolve, reject) => {
      const stop = new AbortController();
      const all = AbortSignal.any([stop.signal, AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]);
      const errors = [];
      let next = 0, open = 0, timer;
      const finish = (settle, value) => { clearTimeout(timer); settle(value); stop.abort(); };
      const launch = () => {
        clearTimeout(timer);
        if (next >= models.length) return;
        const model = models[next++]; open++;
        timer = setTimeout(launch, hedgeMs);
        ask(model, request, all).then(r => finish(resolve, r), e => {
          open--; errors.push(e.message);
          if (!all.aborted && next < models.length) launch();
          else if (!open) finish(reject, new Error(errors.join(' | ')));
        });
      };
      launch();
    });
  };
}
