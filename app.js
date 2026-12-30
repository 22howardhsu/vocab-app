import { MASTERED_STAGE, answer, dueCards, fresh, today } from "./review.js?v=2";
import { addWord, isoDay, markMastered, newNote, notePath } from "./note.js?v=2";
import { checkRepo, updateFile } from "./github.js?v=2";
import { examples, loadWords, lookup } from "./lookup.js?v=2";
import { MODES, buildQuestion, groupOf, isCorrect, levelPool, shuffle } from "./quiz.js?v=2";

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => JSON.parse(localStorage.getItem("vocab." + k)) ?? d,
  set: (k, v) => localStorage.setItem("vocab." + k, JSON.stringify(v)),
};
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? "", className: cls ?? "" });
const say = (text) => {
  const u = Object.assign(new SpeechSynthesisUtterance(text), { lang: "en-US" });
  speechSynthesis.cancel(); speechSynthesis.speak(u);
};

// ---- 存到 GitHub：先放進待傳清單，成功才移除，所以斷網也不會掉
let syncing = false;
async function sync() {
  const config = store.get("config", null);
  const total = () => store.get("queue", []).length;
  if (!config) { $("sync").textContent = total() ? `${total()} 筆等待上傳，請先到設定連接 GitHub` : ""; return; }
  if (syncing) return;
  syncing = true;
  try {
    while (total()) {
      const job = store.get("queue", [])[0];
      $("sync").textContent = `正在存「${job.word}」…`;
      const change = job.type === "add" ? (n) => addWord(n, job) : (n) => markMastered(n, job.word);
      await updateFile(config, notePath(job.day), newNote(job.day), change, `單字：${job.word}`);
      store.set("queue", store.get("queue", []).slice(1));
      $("sync").textContent = job.type === "add" ? `已存進 Obsidian：${job.word}` : "";
    }
  } catch (e) {
    $("sync").textContent = `還有 ${total()} 筆沒上傳：${e.message}`;
  } finally { syncing = false; }
}
function enqueue(job) { store.set("queue", [...store.get("queue", []), job]); sync(); }

// ---- 查詞
function details(label, nodes) {
  const d = el("details"); d.append(el("summary", label), ...nodes); return d;
}
const exampleNode = ({ en, zh }) => {
  const p = el("p", "", "ex"); p.append(el("span", en), el("span", zh, "zh")); p.onclick = () => say(en); return p;
};
const defNode = (pos, d) => {
  const p = el("p", "", "def"); p.append(el("b", pos + " "), d.text);
  if (d.example) p.append(el("span", d.example, "sub"));
  return p;
};

function render(r) {
  const box = $("result"); box.replaceChildren();
  const head = el("div", "", "head");
  const speak = el("button", "發音"); speak.onclick = () => say(r.word);
  head.append(el("h1", r.word), speak);
  box.append(head, el("p", [r.ipa, r.pos, r.level ? `Level ${r.level}` : "超綱"].filter(Boolean).join("　"), "sub"), el("p", r.zh || "（查不到中文）", "main"));
  if (r.examples.length) box.append(el("h2", "例句"), ...r.examples.slice(0, 2).map(exampleNode));
  if (r.collocations.length) box.append(el("h2", "常見搭配"), el("p", r.collocations.join("、")));
  if (r.meanings.length) box.append(el("h2", "英文解釋"), ...r.meanings.slice(0, 3).map((m) => defNode(m.pos, m.defs[0])));
  const more = [...r.examples.slice(2).map(exampleNode), ...r.meanings.flatMap((m, i) => m.defs.slice(i < 3 ? 1 : 0, 5).map((d) => defNode(m.pos, d)))];
  if (more.length) box.append(details("看更多", more));
}

function save(r) {
  const cards = store.get("cards", {}), old = cards[r.word], day = isoDay();
  cards[r.word] = { ...fresh(r.word, r.pos, r.zh, today()), day: old?.day ?? day, example: r.examples[0] };
  store.set("cards", cards);
  if (old) $("sync").textContent = `「${r.word}」以前查過，已重新排進複習`;
  else enqueue({ type: "add", day, word: r.word, pos: r.pos, zh: r.zh, level: r.level, example: r.examples[0] });
  updateCount();
}

let request = 0;
async function search(word) {
  const id = ++request;
  $("q").value = word; $("q").blur();
  $("result").replaceChildren(el("p", "查詢中…", "sub"));
  try {
    const r = await lookup(word);
    if (id !== request) return; // 已經改查別的字
    if (!r) $("result").replaceChildren(el("p", `找不到「${word}」，檢查一下拼字。`));
    else if (r.base) {
      const b = el("button", `查 ${r.base}`); b.onclick = () => search(r.base);
      $("result").replaceChildren(el("p", `${r.word} 是 ${r.base} 的變化形。`), b);
    } else { render(r); save(r); }
  } catch (e) {
    if (id === request) $("result").replaceChildren(el("p", e.name === "TimeoutError" || e instanceof TypeError ? "連不上詞典，檢查網路後再試。" : e.message));
  }
}
$("search").onsubmit = (e) => { e.preventDefault(); if ($("q").value.trim()) search($("q").value); };

// ---- 複習
const due = () => dueCards(store.get("cards", {}), today());
function updateCount() { const n = due().length; $("tab-review").textContent = n ? `複習 ${n}` : "複習"; }
function showCard() {
  const box = $("review"), list = due(), card = list[0];
  box.replaceChildren(); updateCount();
  if (!card) { box.append(el("p", `今天沒有要複習的單字。共累積 ${Object.keys(store.get("cards", {})).length} 個。`)); return; }
  const show = el("button", "看意思", "wide");
  box.append(el("p", `今天還有 ${list.length} 個`, "sub"), el("h1", card.word), show);
  show.onclick = () => {
    const row = el("div", "", "row"), no = el("button", "忘了"), yes = el("button", "記得");
    no.onclick = () => grade(card, false); yes.onclick = () => grade(card, true);
    row.append(no, yes);
    show.replaceWith(el("p", `${card.pos} ${card.zh}`, "main"), ...(card.example ? [exampleNode(card.example)] : []), row);
  };
}
// 更新一張複習卡；測驗答對但還沒到複習日時，只記「複習過」，不提前拉長間隔
function mark(word, ok, early = false) {
  const cards = store.get("cards", {}), card = cards[word];
  if (!card) return;
  const next = { ...(ok && early ? card : answer(card, ok, today())), reviewed: true };
  cards[word] = next; store.set("cards", cards);
  if (next.stage === MASTERED_STAGE && next.stage !== card.stage) enqueue({ type: "master", day: card.day, word });
}
function grade(card, ok) { mark(card.word, ok); practiced(); showCard(); }

// 連續練習天數
function practiced() {
  const s = store.get("streak", { day: 0, days: 0 });
  if (s.day !== today()) store.set("streak", { day: today(), days: s.day === today() - 1 ? s.days + 1 : 1 });
}
const streak = () => { const s = store.get("streak", { day: 0, days: 0 }); return s.day >= today() - 1 ? s.days : 0; };

// ---- 測驗
function select(label, options, value) {
  const l = el("label", label), s = el("select");
  s.append(...options.map(([v, t]) => Object.assign(el("option", t), { value: v })));
  s.value = value; if (!s.value) s.selectedIndex = 0;
  l.append(s); return [l, s];
}
const wordRow = (c) => {
  const p = el("p", "", "ex"); p.append(el("b", c.word), el("span", `${c.pos} ${c.zh}`, "zh")); p.onclick = () => say(c.word); return p;
};

function quizMenu() {
  session = null;
  const box = $("quiz"), mine = Object.values(store.get("cards", {}));
  const groups = { new: [], weak: [], known: [] };
  for (const c of mine) groups[groupOf(c)].push(c);
  const last = store.get("quiz", { mode: "mix", count: "10" });
  const [l1, source] = select("考什麼", [
    ["new", `還沒複習的字（${groups.new.length}）`], ["weak", `不熟的字（${groups.weak.length}）`], ["mine", `全部查過的字（${mine.length}）`],
    ["1,2", "Level 1–2"], ["3,4,5", "Level 3–5"], ["6", "Level 6"],
  ], groups.new.length ? "new" : groups.weak.length ? "weak" : mine.length ? "mine" : "3,4,5");
  const [l2, mode] = select("怎麼考", Object.entries(MODES), last.mode);
  const [l3, count] = select("題數", [["5", "5 題"], ["10", "10 題"], ["20", "20 題"]], last.count);
  const start = el("button", "開始", "wide"), note = el("p", "", "sub"); note.setAttribute("role", "status");
  start.onclick = async () => {
    store.set("quiz", { mode: mode.value, count: count.value });
    const own = source.value === "mine" ? mine : groups[source.value];
    if (own && !own.length) { note.textContent = "這一組目前沒有單字，換一組試試。"; return; }
    start.disabled = true; note.textContent = "出題中…";
    try {
      const words = await loadWords();
      const all = levelPool(words, own ? [1, 2, 3, 4, 5, 6] : source.value.split(",").map(Number));
      const run = { questions: [], retries: [], wrong: new Set(), total: 0, done: false, stopped: () => session !== run };
      session = run;
      const producing = prepare(run, own ?? all, all, Number(count.value), mode.value);
      await Promise.race([producing, ready(run, 0)]);
      if (run.stopped()) return;
      if (run.questions.length) ask(run, 0);
      else note.textContent = "找不到可用的例句，換一種考法試試。";
    } catch { note.textContent = "出題失敗，檢查網路後再試。"; }
    start.disabled = false;
  };
  const days = streak();
  const lists = [["還沒複習", groups.new], ["不熟", groups.weak]].filter(([, l]) => l.length).map(([t, l]) => details(`${t}（${l.length}）`, l.map(wordRow)));
  box.replaceChildren(...(days ? [el("p", `連續練習 ${days} 天`, "sub")] : []), l1, l2, l3, start, note, ...lists);
}

// 目前這一輪；離開測驗或重新開始就換掉，讓舊的背景工作停下來
let session = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready(run, i) {
  while (!run.stopped() && !run.done && run.questions.length <= i) await wait(100);
}

// 例句網站一次只處理一個查詢，所以一題一題準備；查過的存在手機
async function exampleFor(word) {
  const saved = store.get("examples", {});
  if (!(word in saved)) {
    const found = await examples(word); // 逾時會丟出錯誤，不會記成「沒有例句」
    store.set("examples", { ...store.get("examples", {}), [word]: found[0] ?? null });
    return found[0];
  }
  return saved[word];
}
async function prepare(run, pool, all, count, mode) {
  const items = shuffle(pool.filter((x) => x.zh)), cloze = mode === "cloze";
  if (cloze) items.sort((x, y) => !!y.example - !!x.example); // 已有例句的先考，不用等
  run.total = Math.min(count, items.length);
  for (let item of items.slice(0, cloze ? count * 3 : count)) {
    if (run.stopped() || run.questions.length >= count) break;
    if (cloze && !item.example) item = { ...item, example: await exampleFor(item.word).catch(() => null) };
    const q = buildQuestion(item, all, mode);
    if (q) run.questions.push(q);
  }
  run.total = run.questions.length;
  run.done = true;
}

async function ask(run, i) {
  if (i >= run.questions.length && !run.done) {
    $("quiz").replaceChildren(el("p", "下一題準備中…", "sub"));
    await ready(run, i);
  }
  if (run.stopped()) return;
  if (i >= run.questions.length) {
    if (!run.retries.length) return quizResult(run);
    run.questions.push(...run.retries.splice(0)); // 答錯的最後再考一次
  }
  const q = run.questions[i], box = $("quiz");
  const area = el("div"), feedback = el("div"); feedback.setAttribute("role", "status");
  const finish = (reply) => {
    const ok = isCorrect(q, reply);
    if (!q.retry) {
      const card = store.get("cards", {})[q.item.word];
      if (card) mark(q.item.word, ok, card.due === null || card.due > today());
      if (!ok) { run.wrong.add(q.item); run.retries.push({ ...q, retry: true }); }
      practiced(); updateCount();
    }
    feedback.append(el("p", ok ? "答對了" : `答錯了，答案是 ${q.answer}`, ok ? "right" : "wrong"), el("p", `${q.item.word}　${q.item.pos} ${q.item.zh}`));
    if (q.item.example) feedback.append(exampleNode(q.item.example));
    const next = el("button", i + 1 < run.questions.length || !run.done || run.retries.length ? "下一題" : "看成績", "wide");
    next.onclick = () => ask(run, i + 1);
    feedback.append(next); next.focus();
  };
  if (q.note) area.append(el("p", q.note, "sub"));
  if (q.speak) { const b = el("button", "再聽一次", "wide plain"); b.onclick = () => say(q.speak); area.append(b); say(q.speak); }
  if (q.options) {
    const buttons = q.options.map((text) => {
      const b = el("button", text, "wide plain option");
      b.onclick = () => {
        for (const x of buttons) { x.disabled = true; if (x.textContent === q.answer) x.classList.add("right"); }
        if (text !== q.answer) b.classList.add("wrong");
        finish(text);
      };
      return b;
    });
    area.append(...buttons);
  } else {
    const form = el("form"), input = el("input"), send = el("button", "送出"), skip = el("button", "不會，看答案", "link");
    Object.assign(input, { autocapitalize: "off", spellcheck: false, autocomplete: "off", ariaLabel: "輸入英文單字" });
    input.setAttribute("autocorrect", "off");
    const submit = (reply) => { if (input.disabled) return; input.disabled = send.disabled = true; skip.remove(); finish(reply); };
    form.append(input, send);
    form.onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) submit(input.value); };
    skip.onclick = () => submit("");
    area.append(el("p", q.hint, "sub"), form, skip);
  }
  const quit = el("button", "結束", "link"); quit.onclick = quizMenu;
  const bar = el("div", "", "head");
  bar.append(el("span", q.retry ? "錯題再練" : `第 ${i + 1} / ${run.total} 題`, "sub"), quit);
  box.replaceChildren(bar, el("h1", q.prompt, q.prompt === q.item.word ? "" : "prompt"), area, feedback);
}

function quizResult(run) {
  const box = $("quiz"), cards = store.get("cards", {}), total = run.questions.filter((q) => !q.retry).length, missed = [...run.wrong];
  box.replaceChildren(el("h1", `${total - missed.length} / ${total}`));
  if (missed.length) box.append(el("h2", "答錯的字"), ...missed.map(wordRow));
  const unseen = missed.filter((w) => !cards[w.word]);
  if (missed.length > unseen.length) box.append(el("p", "查過的錯字已列為不熟，明天會再複習。", "sub"));
  if (unseen.length) {
    const add = el("button", `把 ${unseen.length} 個新錯字加入複習和 Obsidian`, "wide");
    add.onclick = () => {
      add.disabled = true; add.textContent = "已加入";
      for (const w of unseen) { save({ ...w, examples: w.example ? [w.example] : [] }); mark(w.word, false); }
    };
    box.append(add);
  }
  const again = el("button", "再練一次", "wide plain"); again.onclick = quizMenu;
  box.append(again);
}

// ---- 設定與分頁
$("settings").onsubmit = async (e) => {
  e.preventDefault();
  const config = { repo: $("repo").value.trim().replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, ""), token: $("token").value.trim() };
  $("status").textContent = "檢查中…";
  try {
    await checkRepo(config);
    store.set("config", config); $("token").value = "";
    $("status").textContent = "已連接。"; sync();
  } catch (err) { $("status").textContent = `連接失敗：${err.message}`; }
};
$("disconnect").onclick = () => { localStorage.removeItem("vocab.config"); $("status").textContent = "已移除這支手機上的權杖。"; };

function open(name) {
  for (const n of ["search", "review", "quiz", "settings"]) {
    $("page-" + n).hidden = n !== name;
    $("tab-" + n).setAttribute("aria-current", n === name ? "page" : "false");
  }
  if (name !== "quiz") session = null;
  if (name === "review") showCard();
  if (name === "quiz") quizMenu();
  if (name === "settings") { $("repo").value = store.get("config", null)?.repo ?? ""; $("status").textContent = store.get("config", null) ? "已連接。" : "尚未連接。"; }
}
for (const n of ["search", "review", "quiz", "settings"]) $("tab-" + n).onclick = () => open(n);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { updateCount(); sync(); } });
open("search"); updateCount(); sync();
const q = new URLSearchParams(location.search).get("q"); // 給「捷徑」用：?q=單字
if (q) { history.replaceState(null, "", location.pathname); search(q); }
