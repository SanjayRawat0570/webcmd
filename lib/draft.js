import { webcmdJson } from './webcmd-exec.js';

const MAX_WORDS = 80;
// 'gemini-2.5-flash' (the originally spec'd pinned model) returns 404 "no
// longer available to new users" on keys provisioned after its sunset.
// 'gemini-flash-latest' is Google's alias for the current default flash
// model, confirmed working live against this project's key on 2026-07-18 —
// also more future-proof since it won't need updating on the next sunset.
const GEMINI_MODEL = 'gemini-flash-latest';
const GEMINI_TIMEOUT_MS = 12000;

function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function enforceWordLimit(text, max = MAX_WORDS) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= max) return text.trim();
  return `${words.slice(0, max).join(' ')}…`;
}

// LLM output sometimes wraps the message in quotes or leads with a stray
// emoji/label ("💬 ", "Message:", etc). Strip that so the draft is clean
// plain text, matching the "no subject line, no signature" instruction.
function cleanLlmText(text) {
  return text
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, '')
    .replace(/^(message|dm|draft)\s*:\s*/i, '')
    .trim();
}

/**
 * Pick ONE specific, fresh, evidence-backed fact from the research to
 * anchor the DM on. Priority: a named GTM job opening > a recent blog post
 * > the company's own tagline (weakest, but still evidence-backed via the
 * homepage).
 */
export function pickFreshFact({ domain, careersRows, aboutRow }) {
  const gtmJobs = (careersRows || []).filter((j) => j.is_gtm_role);
  if (gtmJobs.length > 0) {
    const job = gtmJobs[0];
    return {
      fact: gtmJobs.length > 1
        ? `is hiring ${gtmJobs.length} GTM roles right now, including "${job.title}"`
        : `is hiring for "${job.title}"`,
      evidenceUrl: job.url,
      kind: 'hiring_signal',
    };
  }
  if (aboutRow?.latest_post_title) {
    return {
      fact: `just published "${aboutRow.latest_post_title}"`,
      evidenceUrl: aboutRow.latest_post_url || `https://${domain}`,
      kind: 'content_signal',
    };
  }
  if (aboutRow?.tagline) {
    return {
      fact: `describes itself as "${aboutRow.tagline}"`,
      evidenceUrl: `https://${domain}`,
      kind: 'company_profile',
    };
  }
  return {
    fact: 'is a company we researched',
    evidenceUrl: `https://${domain}`,
    kind: 'fallback',
  };
}

function templateDraft({ companyName, fact }) {
  return enforceWordLimit(
    `Hi — noticed ${companyName} ${fact}. Teams at this stage usually hit outbound tooling and lead-routing gaps right around now. `
    + `Worth a quick 15-minute chat on how we could help new reps ramp faster and keep pipeline moving? `
    + `Happy to share what's worked for similar teams.`,
  );
}

async function draftViaGeminiApi(promptText) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] }),
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? text.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function draftViaWebcmdGemini(promptText) {
  try {
    const result = await webcmdJson(['gemini', 'ask', promptText]);
    const row = Array.isArray(result) ? result[0] : result;
    const text = row?.response ?? row?.text ?? row?.answer ?? row?.content ?? (typeof row === 'string' ? row : null);
    return text ? String(text).trim() : null;
  } catch {
    return null;
  }
}

/**
 * Draft the outreach DM. Priority order (per project's free-resources rule):
 *   1. Gemini free-tier REST API, if GEMINI_API_KEY is set.
 *   2. webcmd's browser-managed Gemini adapter, best-effort (no key, but
 *      needs the local browser profile logged into Gemini).
 *   3. Deterministic template — always available, never depends on any
 *      API or login being up. This is what guarantees the demo never
 *      breaks on stage.
 * Never sends anything; this only returns text for the FILE stage.
 */
export async function draftDm({ domain, companyName, careersRows, aboutRow }) {
  const { fact, evidenceUrl } = pickFreshFact({ domain, careersRows, aboutRow });

  const prompt = `Write a cold outbound sales DM (max ${MAX_WORDS} words, plain text, no subject line, no signature) `
    + `from an SDR to ${companyName}. Reference this ONE specific fact naturally: "${companyName} ${fact}". `
    + `Tone: warm, specific, not salesy. End with a soft ask for a short call. Output ONLY the message text.`;

  let dm = await draftViaGeminiApi(prompt);
  if (dm) dm = cleanLlmText(dm);
  let source = 'gemini-api';

  if (!dm || wordCount(dm) > MAX_WORDS + 10) {
    dm = await draftViaWebcmdGemini(prompt);
    if (dm) dm = cleanLlmText(dm);
    source = 'webcmd-gemini';
  }

  if (!dm || wordCount(dm) > MAX_WORDS + 10) {
    dm = templateDraft({ companyName, fact });
    source = 'template';
  }

  return {
    dm: enforceWordLimit(dm),
    source,
    fact,
    evidenceUrl,
  };
}
