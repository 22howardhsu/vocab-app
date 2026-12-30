// 出題：純邏輯，不碰畫面
export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const parts = (zh) => zh.replace(/†/g, "").split(/[、；;，,／/]|\b[a-z]+\.\s*/).map((s) => s.trim()).filter(Boolean);
const overlap = (a, b) => parts(a).some((x) => parts(b).includes(x));
const mainPos = (pos) => pos.split(/[/／]/)[0].trim();

// 把總表轉成題庫項目；只留一般單字
export const levelPool = (words, levels) =>
  Object.entries(words)
    .filter(([w, [level, , zh]]) => levels.includes(level) && zh && /^[a-z]{3,}$/.test(w))
    .map(([word, [level, pos, zh]]) => ({ word, level, pos, zh }));

// 干擾選項：同詞性優先，意思不能和答案或彼此重疊
function distractors(item, all, rand) {
  const chosen = [];
  const pick = (list) => {
    for (const c of shuffle(list, rand)) {
      if (chosen.length === 3) return;
      if (c.word !== item.word && ![item, ...chosen].some((x) => x.word === c.word || overlap(x.zh, c.zh))) chosen.push(c);
    }
  };
  pick(all.filter((c) => mainPos(c.pos) === mainPos(item.pos)));
  if (chosen.length < 3) pick(all);
  return chosen;
}

export const blank = (sentence, word) => {
  const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
  return re.test(sentence) ? sentence.replace(re, "_____") : "";
};

export const MODES = {
  mix: "綜合練習", en2zh: "英翻中（選擇）", zh2en: "中翻英（選擇）", spell: "中翻英（拼字）", cloze: "句子填空", listen: "聽力拼字",
};

// 把複習卡分組：new 還沒複習過、weak 不熟（剛答錯或只記得一次）、known 其他
export const groupOf = (card) =>
  card.stage >= 2 ? "known" : card.reviewed || card.stage > 0 ? "weak" : "new";

export function buildQuestion(item, all, mode, rand = Math.random) {
  if (mode === "mix") {
    const kinds = ["en2zh", "zh2en", "spell", "listen", ...(item.example && blank(item.example.en, item.word) ? ["cloze", "cloze"] : [])];
    mode = kinds[Math.floor(rand() * kinds.length)];
  }
  const base = { item, mode, answer: item.word, hint: `${item.word[0]}…，共 ${item.word.length} 個字母` };
  const options = (show) => shuffle([item, ...distractors(item, all, rand)], rand).map(show);
  switch (mode) {
    case "en2zh": return { ...base, prompt: item.word, answer: item.zh, options: options((x) => x.zh) };
    case "zh2en": return { ...base, prompt: `${item.pos} ${item.zh}`, options: options((x) => x.word) };
    case "spell": return { ...base, prompt: `${item.pos} ${item.zh}` };
    case "listen": return { ...base, prompt: "聽發音，拼出單字", hint: `共 ${item.word.length} 個字母`, speak: item.word };
    case "cloze": {
      const sentence = item.example && blank(item.example.en, item.word);
      return sentence ? { ...base, prompt: sentence, note: item.example.zh } : null;
    }
  }
}

export const isCorrect = (q, reply) => reply.trim().toLowerCase().replace(/’/g, "'") === q.answer.toLowerCase();
