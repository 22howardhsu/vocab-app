import { MASTERED_STAGE, answer, dueCards, fresh, today } from "./review.js";
import { addWord, isoDay, markMastered, newNote, notePath } from "./note.js";
import { checkRepo, updateFile } from "./github.js";
import { lookup } from "./lookup.js";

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
function grade(card, ok) {
  const cards = store.get("cards", {}), next = answer(card, ok, today());
  cards[card.word] = next; store.set("cards", cards);
  if (next.stage === MASTERED_STAGE) enqueue({ type: "master", day: card.day, word: card.word });
  showCard();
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
  for (const n of ["search", "review", "settings"]) {
    $("page-" + n).hidden = n !== name;
    $("tab-" + n).setAttribute("aria-current", n === name ? "page" : "false");
  }
  if (name === "review") showCard();
  if (name === "settings") { $("repo").value = store.get("config", null)?.repo ?? ""; $("status").textContent = store.get("config", null) ? "已連接。" : "尚未連接。"; }
}
for (const n of ["search", "review", "settings"]) $("tab-" + n).onclick = () => open(n);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { updateCount(); sync(); } });
open("search"); updateCount(); sync();
const q = new URLSearchParams(location.search).get("q"); // 給「捷徑」用：?q=單字
if (q) { history.replaceState(null, "", location.pathname); search(q); }
