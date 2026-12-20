"""从任务书源表、清单及 packwiz 元数据统计当前规模。运行本文件可输出文档中应写的一行。"""
from pathlib import Path
import everlit_gen
import everlit_quests

MARK = "<!-- everlit-counts -->"
PAGES = ("README.md", "docs/HANDOFF.md", "docs/LONGTERM.md", "docs/ROADMAP.md")


def counts(root, sheet=None):
    sheets = root / "design/sheets"
    if sheet is None:
        sheet = everlit_quests.load(root)
    return {
        "pages": len(sheet["chapters"]),
        "rendered": everlit_quests.counts(sheet)["chapters"],
        "quests": sum(len(c["quests"]) for c in sheet["chapters"]),
        "main": sum(len(c["quests"]) for c in sheet["chapters"] if c["group"] == "main"),
        "projects": len(everlit_gen.read_csv(sheets / "mods.csv")),
        "files": sum(p.is_file() for p in (root / "pack/mods").glob("*.pw.toml")),
        "items": len(everlit_gen.read_csv(sheets / "items.csv")),
    }


def summary(data):
    return ("开发版源表有 {pages} 页，分阶后游戏内有 {rendered} 页，共 {quests:,} 个任务，"
            "其中主线 {main} 个。清单有 {projects} 个直接项目，含依赖共 {files} 个模组文件。"
            "自定义物品和方块共 {items} 个。").format(**data)


def errors(root):
    # 发布仓不复制内部状态页。私库有产线审计文档，标记被删也要报错。
    pages = {rel: (root / rel).read_text(encoding="utf-8") if (root / rel).is_file() else "" for rel in PAGES}
    if not (root / "docs/PRODUCTION.md").is_file() and not any(MARK in s for s in pages.values()):
        return []
    line = summary(counts(root)) + MARK
    return [f"{rel} 的开发版规模与源表不符，应为 {line}" for rel, s in pages.items()
            if s.count(MARK) != 1 or line not in s.splitlines()]


if __name__ == "__main__":
    print(summary(counts(Path(__file__).resolve().parents[1])) + MARK)
