const b64 = (s) => {
  let bin = "";
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
};
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

const ERRORS = { 401: "權杖無效或已過期", 403: "權杖沒有寫入權限", 404: "找不到筆記庫，或權杖沒有它的權限" };

async function api({ repo, token }, path, init = {}) {
  const url = `https://api.github.com/repos/${repo}${path && "/contents/" + path.split("/").map(encodeURIComponent).join("/")}`;
  return fetch(url, { ...init, cache: "no-store", headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
}
const fail = (r) => new Error(ERRORS[r.status] ?? `GitHub 錯誤 ${r.status}`);

export async function checkRepo(config) {
  const r = await api(config, "");
  if (!r.ok) throw fail(r);
}

// 讀出檔案、套用修改、寫回；別人剛好也改了就重讀再試
export async function updateFile(config, path, initial, change, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const got = await api(config, path);
    if (!got.ok && got.status !== 404) throw fail(got);
    if (got.status === 404) await checkRepo(config);
    const file = got.ok ? await got.json() : null;
    const before = file ? unb64(file.content) : initial;
    const after = change(before);
    if (file && after === before) return;
    const put = await api(config, path, {
      method: "PUT",
      body: JSON.stringify({ message, content: b64(after), ...(file && { sha: file.sha }) }),
    });
    if (put.ok) return;
    if (put.status !== 409 && put.status !== 422) throw fail(put);
  }
  throw new Error("筆記正在被其他裝置修改，稍後會再試");
}
