/** DocPlanet: document generation with the user's own AI keys. Keys stay in the browser tab and are never stored. */
export type ProviderId = "openai" | "anthropic" | "google" | "openrouter" | "groq" | "mistral" | "deepseek" | "xai" | "together";
export type Provider = { id: ProviderId; name: string; models: string[]; keyHint: string };

export const PROVIDERS: Provider[] = [
  { id: "openai", name: "OpenAI", keyHint: "sk-…", models: ["gpt-5", "gpt-5-mini", "gpt-5-nano", "gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini", "o4-mini", "o3"] },
  { id: "anthropic", name: "Anthropic Claude", keyHint: "sk-ant-…", models: ["claude-opus-4-1", "claude-sonnet-4-5", "claude-sonnet-4-0", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"] },
  { id: "google", name: "Google Gemini", keyHint: "AIza…", models: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"] },
  { id: "openrouter", name: "OpenRouter (any model)", keyHint: "sk-or-…", models: ["openai/gpt-5", "anthropic/claude-sonnet-4.5", "google/gemini-2.5-pro", "meta-llama/llama-3.3-70b-instruct", "qwen/qwen-2.5-72b-instruct", "deepseek/deepseek-chat", "mistralai/mistral-large"] },
  { id: "groq", name: "Groq", keyHint: "gsk_…", models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-120b", "qwen/qwen3-32b"] },
  { id: "mistral", name: "Mistral", keyHint: "key", models: ["mistral-large-latest", "mistral-medium-latest", "mistral-small-latest", "open-mistral-nemo"] },
  { id: "deepseek", name: "DeepSeek", keyHint: "sk-…", models: ["deepseek-chat", "deepseek-reasoner"] },
  { id: "xai", name: "xAI Grok", keyHint: "xai-…", models: ["grok-4", "grok-3", "grok-3-mini"] },
  { id: "together", name: "Together AI", keyHint: "key", models: ["meta-llama/Llama-3.3-70B-Instruct-Turbo", "Qwen/Qwen2.5-72B-Instruct-Turbo", "deepseek-ai/DeepSeek-V3"] },
];

/** Generation modes taken from the uploaded sample documents (duplicates merged). */
export const MODES = [
  { id: "exam_qa", name: "Exam questions & verified answers", hint: "Multiple choice with correct answer, rationale, distractor explanations and a reference." },
  { id: "study_guide", name: "Study guide with topics", hint: "Table of contents by topic, then questions grouped under each topic." },
  { id: "glossary", name: "Glossary exam", hint: "Term-definition questions testing precise vocabulary." },
  { id: "practice", name: "Practice examination", hint: "Scenario-based practice questions with a rationale block." },
  { id: "quiz", name: "Quizzes with right answers", hint: "Shorter quiz-style questions with the right answer and brief reason." },
  { id: "expert", name: "Exam prep with expert solutions", hint: "Harder questions with worked, expert-level solutions." },
] as const;
export type ModeId = (typeof MODES)[number]["id"];

/** Two layouts matching the uploaded files. */
export const STYLES = [
  { id: "prep", name: "Exam Prep Document", hint: "Cover with edition, keywords, answer format, checklist and content-area table; questions as Q1., Q2." },
  { id: "practice", name: "Examination with Practice Questions", hint: "Question 1 headings, Correct Answer line and a RATIONALE block." },
] as const;
export type StyleId = (typeof STYLES)[number]["id"];

export type DocQuestion = { topic?: string; question: string; options: string[]; answer: string; rationale: string; distractors?: string[]; reference?: string };
export type DocContent = {
  title: string; subtitle?: string; edition?: string; intro?: string; keywords?: string[]; answerFormat?: string; checklist?: string[];
  contentAreas?: { area: string; questions: string; topics: string; weight: string }[];
  questions: DocQuestion[];
};

export const buildPrompt = (subject: string, mode: ModeId, count: number, startAt = 1) => {
  const m = MODES.find((x) => x.id === mode)!;
  return `Create ${count} original, accurate questions (numbering starts at ${startAt}) for a document about: "${subject}".
Mode: ${m.name} — ${m.hint}
Return ONLY a JSON object, no markdown, with this shape:
{"title": string, "subtitle": string, "edition": "2026/2027 Edition", "intro": string (2-3 sentences describing the document),
"keywords": string[], "answerFormat": string, "checklist": string[] (5 items),
"contentAreas": [{"area": string, "questions": "1-10", "topics": string, "weight": "20%"}],
"questions": [{"topic": string, "question": string, "options": [4 strings without letters], "answer": "A"|"B"|"C"|"D", "rationale": string, "distractors": [one short explanation per wrong option, starting with its letter], "reference": string}]}
Facts must be correct. Do not invent statistics or pass guarantees.`;
};

const extractJson = (text: string): DocContent => {
  const start = text.indexOf("{"); const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("The model did not return a document");
  const doc = JSON.parse(text.slice(start, end + 1)) as DocContent;
  if (!doc.title || !Array.isArray(doc.questions)) throw new Error("The model returned an incomplete document");
  return doc;
};

const openAiCompatible: Partial<Record<ProviderId, string>> = {
  openai: "https://api.openai.com/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  mistral: "https://api.mistral.ai/v1/chat/completions",
  deepseek: "https://api.deepseek.com/chat/completions",
  xai: "https://api.x.ai/v1/chat/completions",
  together: "https://api.together.xyz/v1/chat/completions",
};

const fail = async (res: Response) => {
  let msg = `Provider error ${res.status}`;
  try { const j = await res.json(); msg = j?.error?.message || j?.message || msg; } catch { /* keep status */ }
  if (res.status === 401 || res.status === 403) msg = "The API key was rejected by the provider";
  if (res.status === 429) msg = "The provider says you hit a rate or credit limit";
  throw new Error(msg);
};

export async function callModel(provider: ProviderId, model: string, apiKey: string, prompt: string): Promise<string> {
  const system = "You write professional exam-preparation documents and always answer with valid JSON only.";
  const url = openAiCompatible[provider];
  if (url) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] }),
    });
    if (!res.ok) await fail(res);
    const j = await res.json();
    return j.choices?.[0]?.message?.content ?? "";
  }
  if (provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model, max_tokens: 16000, system, messages: [{ role: "user", content: prompt }] }),
    });
    if (!res.ok) await fail(res);
    const j = await res.json();
    return (j.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
  }
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }),
  });
  if (!res.ok) await fail(res);
  const j = await res.json();
  return (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
}

/** Generates a document in batches of 10 questions so long documents stay reliable. */
export async function generateDocument(opts: { provider: ProviderId; model: string; apiKey: string; subject: string; mode: ModeId; count: number; onProgress?: (done: number) => void }): Promise<DocContent> {
  let doc: DocContent | null = null;
  const total = Math.max(1, Math.min(200, Math.floor(opts.count)));
  for (let done = 0; done < total; ) {
    const n = Math.min(10, total - done);
    const part = extractJson(await callModel(opts.provider, opts.model, opts.apiKey, buildPrompt(opts.subject, opts.mode, n, done + 1)));
    if (!doc) doc = part; else doc.questions.push(...part.questions);
    done += Math.max(1, Math.min(n, part.questions.length));
    opts.onProgress?.(Math.min(done, total));
  }
  doc!.questions = doc!.questions.slice(0, total);
  return doc!;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const L = ["A", "B", "C", "D", "E", "F"];

/** Renders the document to HTML in one of the two uploaded styles. */
export function renderDocHtml(doc: DocContent, style: StyleId): string {
  const n = doc.questions.length;
  const cover = `<header class="dp-cover"><h1>${esc(doc.title)}</h1>${doc.subtitle ? `<p class="dp-sub">${esc(doc.subtitle)}</p>` : ""}
<p class="dp-edition">${esc(doc.edition || "2026/2027 Edition")} · ${n} Questions with Answers</p>${doc.intro ? `<p>${esc(doc.intro)}</p>` : ""}</header>`;
  const meta = style === "prep" ? `
${doc.keywords?.length ? `<h3>Keywords:</h3><p>${doc.keywords.map(esc).join(", ")}</p>` : ""}
${doc.answerFormat ? `<h3>Answer Format:</h3><p>${esc(doc.answerFormat)}</p>` : ""}
${doc.checklist?.length ? `<h3>Compliance Checklist:</h3><ul>${doc.checklist.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
${doc.contentAreas?.length ? `<h3>Content Area Overview:</h3><table><thead><tr><th>Content Area</th><th>Questions</th><th>Key Topics</th><th>Weight</th></tr></thead><tbody>${doc.contentAreas.map((a) => `<tr><td>${esc(a.area)}</td><td>${esc(a.questions)}</td><td>${esc(a.topics)}</td><td>${esc(a.weight)}</td></tr>`).join("")}</tbody></table>` : ""}`
    : `<h2>INTRODUCTION</h2><p>This document is a comprehensive examination preparation set with verified questions, complete answers and rationales.</p>`;
  const qs = doc.questions.map((q, i) => {
    const opts = (q.options ?? []).map((o, k) => `<li><b>${L[k]}.</b> ${esc(o)}</li>`).join("");
    const idx = L.indexOf(String(q.answer).trim().charAt(0).toUpperCase());
    const answerText = idx >= 0 && q.options?.[idx] ? `${L[idx]} - ${esc(q.options[idx])}` : esc(q.answer);
    if (style === "prep") return `<section class="dp-q"><p class="dp-qt"><b>Q${i + 1}.</b> ${esc(q.question)}</p><ul class="dp-opts">${opts}</ul>
<p class="dp-ans"><b>Correct Answer:</b> ${answerText}</p><p><b>Rationale:</b> ${esc(q.rationale)}</p>
${q.distractors?.length ? `<ul class="dp-dis">${q.distractors.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}${q.reference ? `<p class="dp-ref">Reference: ${esc(q.reference)}</p>` : ""}</section>`;
    return `<section class="dp-q"><h3>Question ${i + 1}</h3><p>${esc(q.question)}</p><ul class="dp-opts">${opts}</ul>
<p class="dp-ans"><b>Correct Answer: ${answerText}</b></p><div class="dp-rat"><b>RATIONALE</b><p>${esc(q.rationale)}</p></div></section>`;
  }).join("");
  return `<article class="dp-doc dp-${style}">${cover}${meta}${qs}</article>`;
}

export const DOC_PRINT_CSS = `body{font-family:Georgia,'Times New Roman',serif;color:#111;margin:32px;line-height:1.45}
.dp-cover{text-align:center;border-bottom:2px solid #111;margin-bottom:18px;padding-bottom:12px}.dp-cover h1{font-size:24px;text-transform:uppercase;margin:0 0 6px}
.dp-edition{font-weight:bold}h3{margin:14px 0 4px}table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #444;padding:4px 6px;text-align:left}
.dp-q{margin:16px 0;page-break-inside:avoid}.dp-opts{list-style:none;padding-left:12px}.dp-ans{color:#0a5c2b}.dp-dis{font-size:13px;color:#444}.dp-ref{font-size:12px;font-style:italic}
.dp-rat{border-left:3px solid #111;padding-left:10px;margin-top:6px}`;

export const fileSafe = (s: string) => s.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "").slice(0, 80) || "document";
