"""把筆記庫的單字總表轉成 words.json：{單字: [級別, 詞性, 中文]}"""
import json, re, sys
from pathlib import Path
SRC = Path(sys.argv[1])  # 筆記庫的「單字總表」資料夾
out = {}
for level in range(1, 7):
    for line in (SRC / f"Level{level}.md").read_text("utf-8").splitlines():
        if not line.startswith("| "): continue
        row = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(row) != 4 or row[0] == "英文": continue
        for part in row[0].lower().split("/"):
            for key in (re.sub(r"\(.*?\)", "", part).strip(), re.sub(r"[()]", "", part).strip()):
                if key: out.setdefault(key, [level, row[1], row[2]])
Path(__file__).with_name("words.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
print(len(out))
