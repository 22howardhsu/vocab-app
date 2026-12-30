const POS = { noun: "n.", verb: "v.", adjective: "adj.", adverb: "adv.", preposition: "prep.", conjunction: "conj.", pronoun: "pron.", determiner: "det.", interjection: "int.", phrase: "phr.", "prepositional phrase": "phr." };
const FORM = /\b(?:plural|past|participle|gerund|comparative|superlative|third-person|singular|form)\b.*\bof ([a-z][a-z' -]*)[.:;]?$/i;

const plain = (html) => {
  const doc = new DOMParser().parseFromString(html ?? "", "text/html");
  doc.querySelectorAll("style,script,ol,ul,dl").forEach((e) => e.remove());
  return doc.body.textContent.replace(/\s+/g, " ").trim();
};
async function json(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`查詢失敗（${r.status}）`);
  return r.json();
}
let words;
export const loadWords = async () => (words ??= await json("words.json"));

async function senses(word) {
  const data = await json(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`);
  return (data?.en ?? []).map((m) => ({
    pos: POS[m.partOfSpeech.toLowerCase()] ?? m.partOfSpeech.toLowerCase(),
    defs: m.definitions.map((d) => ({ text: plain(d.definition), example: plain(d.parsedExamples?.[0]?.example) })).filter((d) => d.text),
  })).filter((m) => m.defs.length);
}

// 例句排序：繁體優先、直接翻譯優先、長度適中優先
export function rankExamples(sentences) {
  return sentences.flatMap((s) => {
    const t = s.translations.flat().filter((x) => x.lang === "cmn")
      .sort((a, b) => (b.script === "Hant") - (a.script === "Hant") || b.is_direct - a.is_direct)[0];
    if (!t) return [];
    const n = s.text.split(/\s+/).length;
    return [{ en: s.text, zh: t.text, score: (t.script === "Hant") * 10 + t.is_direct + (n >= 5 && n <= 16) * 2 }];
  }).sort((a, b) => b.score - a.score).map(({ en, zh }) => ({ en, zh }));
}
export async function examples(word) {
  const q = encodeURIComponent(word.includes(" ") ? `"${word}"` : `=${word}`);
  const data = await json(`https://api.tatoeba.org/unstable/sentences?lang=eng&q=${q}&trans:lang=cmn&sort=relevance&limit=20`);
  return rankExamples(data?.data ?? []).slice(0, 6);
}
async function phonetic(word) {
  const data = await json(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  return data?.flatMap((e) => e.phonetics ?? []).map((p) => p.text).find(Boolean) ?? "";
}
async function collocations(word, pos) {
  const get = async (rel) => (await json(`https://api.datamuse.com/words?${rel}=${encodeURIComponent(word)}&max=5`)).map((x) => x.word);
  if (pos.includes("adj.")) return (await get("rel_jja")).map((w) => `${word} ${w}`);
  if (pos.includes("n.")) return (await get("rel_jjb")).map((w) => `${w} ${word}`);
  return [];
}
async function translate(word) {
  const data = await json(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=en|zh-TW`);
  const zh = data?.responseData?.translatedText ?? "";
  return /[\u4e00-\u9fff]/.test(zh) ? `${zh} †` : "";
}

const soft = (p, empty) => p.catch(() => empty); // 次要資料失敗時不影響查詞

export async function lookup(input) {
  const word = input.trim().toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ");
  if (!/^[a-z][a-z' -]*$/.test(word)) throw new Error("請輸入英文單字");
  const known = (await loadWords())[word];
  const [meanings, ex, ipa] = await Promise.all([
    known ? soft(senses(word), []) : senses(word), soft(examples(word), []), soft(phonetic(word), ""),
  ]);
  if (!known && !meanings.length) return null;
  const base = !known && meanings.every((m) => FORM.test(m.defs[0].text)) ? meanings[0].defs[0].text.match(FORM)[1].trim() : null;
  if (base) return { word, base };
  const pos = known?.[1] || [...new Set(meanings.map((m) => m.pos))].slice(0, 3).join("／");
  const [zh, coll] = await Promise.all([known?.[2] || soft(translate(word), ""), soft(collocations(word, pos), [])]);
  return { word, level: known?.[0] ?? null, pos, zh, ipa, meanings, examples: ex, collocations: coll };
}
