// 產生與修改 Obsidian 筆記（格式和電腦版「查詢」頁相同）
const SECTIONS = ["Level 1–2", "Level 3–5", "Level 6 與超綱"];
const LINK = "02-學測英文/concepts/vocabulary";
const HEADER = "| 編號 | 英文 | 詞性 | 中文 | 熟悉度 |\n|---|---|---|---|---|\n";

export const sectionOf = (level) => !level || level === 6 ? SECTIONS[2] : level <= 2 ? SECTIONS[0] : SECTIONS[1];
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/[|[\]<>`]/g, "／");

export const isoDay = (d = new Date()) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

// 手機用自己的檔案，避免和電腦同一天改同一份而產生 Git 衝突
export const notePath = (day) => `${LINK}/每日單字/${day}-查詢-手機.md`;

export const newNote = (day) => `---
title: "${day}-查詢-手機"
type: concept
tags: [學測英文, 單字, 每日單字, 查詢]
sources: []
related: []
status: draft
last_updated: ${day}
---

# 📖 ${day} 手機查過的單字

> 用手機單字本查詞時自動存入。中文後的 † 是機器翻譯，請核對。

${SECTIONS.map((s) => `## ${s}\n\n${HEADER}`).join("\n")}
## 例句

## 🔗 關聯連線

- [[${LINK}/單字總表/_index|單字總表]]
- [[${LINK}/每日單字/_index|每日單字索引]]
`;

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const rowIndex = (lines, word) => lines.findIndex((l) => l.startsWith("| ") && cells(l)[1]?.toLowerCase() === word.toLowerCase());

export function addWord(note, { word, pos, zh, level, example }) {
  const lines = note.replace(/\r\n/g, "\n").split("\n");
  if (rowIndex(lines, word) >= 0) return note;
  let i = lines.indexOf(`## ${sectionOf(level)}`);
  if (i < 0) throw new Error(`筆記裡找不到「${sectionOf(level)}」`);
  while (i < lines.length && !lines[i].startsWith("|")) i++;
  const start = i;
  while (lines[i]?.startsWith("|")) i++;
  const number = String(i - start - 1).padStart(2, "0");
  lines.splice(i, 0, `| ${number} | ${clean(word)} | ${clean(pos)} | ${clean(zh)} | ☐ |`);
  if (example) {
    let j = lines.indexOf("## 🔗 關聯連線");
    if (j > 0) {
      while (lines[j - 1] === "") j--;
      const first = lines[j - 1] === "## 例句" ? [""] : [];
      lines.splice(j, 0, ...first, `- **${clean(word)}**：${clean(example.en)} ${clean(example.zh)}`.trimEnd());
    }
  }
  return lines.join("\n");
}

export function markMastered(note, word) {
  const lines = note.replace(/\r\n/g, "\n").split("\n");
  const i = rowIndex(lines, word);
  if (i < 0) return note;
  lines[i] = lines[i].replace("☐", "☑");
  return lines.join("\n");
}
