// 間隔複習：記得就拉長間隔，忘了就從頭來
export const INTERVALS = [1, 2, 4, 7, 15, 30];
export const MASTERED_STAGE = 4; // 連續記得 4 次，在 Obsidian 打 ☑

export const today = (d = new Date()) =>
  Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);

export const fresh = (word, pos, zh, day) => ({ word, pos, zh, stage: 0, due: day + INTERVALS[0] });

export function answer(card, remembered, day) {
  const stage = remembered ? card.stage + 1 : 0;
  // 全部間隔都通過就不再排入
  return { ...card, stage, due: stage < INTERVALS.length ? day + INTERVALS[stage] : null };
}

export const dueCards = (cards, day) =>
  Object.values(cards).filter((c) => c.due !== null && c.due <= day).sort((a, b) => a.due - b.due);
