#!/usr/bin/env python3
"""画开场动画和难度选择界面的第二张图集。

用法: python3 tools/everlit_opening_art.py [--preview 预览图路径]

写到 pack/kubejs/assets/everlit/textures/gui/wake_fx.png，256×256：
  0,0      128×128  灯亮以后推开的暖光。按像素画的样子分级抖动，放大也不糊
  0,128    160×22   “再按一次跳过”
  0,152    160×22   Press again to skip
  128,0    32×32    旅人档的图标：提灯
  160,0    32×32    标准档的图标：灯塔
  192,0    32×32    专家档的图标：齿轮里的火

第一张图集 wake.png（天空、灯塔、林子、标题和字幕）是手工定稿，这里不重画。
这个脚本不在 `tools/run.py gen` 里：它要 Pillow 和系统里的 Noto Sans CJK 字体，
生成的图直接提交进仓库。同样的输入每次画出来的图一样。
"""
import argparse
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "pack/kubejs/assets/everlit/textures/gui/wake_fx.png"
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
SC_INDEX = 2  # .ttc 里依次是日、韩、简、繁、港
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]

INK = (14, 18, 34, 255)
STONE = (58, 60, 92, 255)
STONE_LIT = (112, 98, 118, 255)
EDGE = (236, 150, 84, 255)
WARM = (255, 202, 119, 255)
HOT = (255, 240, 200, 255)
EMBER = (232, 116, 48, 255)
IRON = (104, 116, 148, 255)
IRON_LIT = (164, 178, 206, 255)
LEAF = (104, 158, 92, 255)


def glow(size=128, steps=14):
    image = Image.new("RGBA", (size, size))
    middle = (size - 1) / 2
    for y in range(size):
        for x in range(size):
            far = math.hypot(x - middle, y - middle) / (size / 2)
            if far >= 1:
                continue
            level = (1 - far) ** 1.9 * steps
            level = int(level + (BAYER[y % 4][x % 4] + 0.5) / 16)
            if level <= 0:
                continue
            near = max(0.0, 1 - far)
            color = (255, int(112 + 78 * near), int(22 + 58 * near))
            image.putpixel((x, y), color + (min(255, int(170 * level / steps)),))
    return image


def hint(text):
    image = Image.new("RGBA", (160, 22))
    font = ImageFont.truetype(FONT, 11, index=SC_INDEX)
    draw = ImageDraw.Draw(image)
    box = draw.textbbox((0, 0), text, font=font)
    x = (160 - (box[2] - box[0])) // 2
    for dx, dy in ((1, 1), (1, 0), (0, 1), (-1, 0), (0, -1)):
        draw.text((x + dx, 3 + dy), text, font=font, fill=(8, 11, 26, 220))
    draw.text((x, 3), text, font=font, fill=(255, 202, 119, 255))
    return image


def canvas():
    image = Image.new("RGBA", (32, 32))
    return image, ImageDraw.Draw(image)


def lantern():
    """提灯：走夜路用的，灯火稳稳的。"""
    image, d = canvas()
    d.arc((9, 1, 22, 15), 180, 360, fill=IRON)
    d.rectangle((15, 0, 16, 1), fill=IRON_LIT)
    d.rectangle((11, 8, 20, 9), fill=IRON_LIT)
    d.rectangle((9, 10, 22, 11), fill=IRON)
    d.rectangle((9, 12, 22, 24), fill=INK)
    d.rectangle((10, 12, 21, 23), fill=(122, 66, 38, 255))
    d.rectangle((12, 13, 19, 23), fill=EMBER)
    d.polygon([(15, 13), (16, 13), (18, 18), (18, 21), (16, 23), (15, 23), (13, 21), (13, 18)], fill=WARM)
    d.rectangle((15, 17, 16, 21), fill=HOT)
    for x in (9, 22):
        d.line((x, 10, x, 24), fill=IRON)
    d.rectangle((9, 24, 22, 25), fill=IRON)
    d.rectangle((8, 26, 23, 27), fill=IRON_LIT)
    # 脚边一枝新芽
    d.line((25, 29, 25, 23), fill=LEAF)
    d.rectangle((26, 23, 28, 24), fill=LEAF)
    d.rectangle((22, 25, 24, 26), fill=(78, 122, 74, 255))
    d.rectangle((26, 26, 27, 27), fill=(78, 122, 74, 255))
    d.line((4, 29, 28, 29), fill=STONE)
    return image


def tower():
    """灯塔：按原设计走。"""
    image, d = canvas()
    d.line((16, 0, 16, 2), fill=IRON)
    d.polygon([(16, 2), (10, 7), (22, 7)], fill=STONE)
    d.line((10, 7, 22, 7), fill=EDGE)
    d.rectangle((11, 8, 21, 13), fill=INK)
    d.rectangle((13, 8, 19, 13), fill=EMBER)
    d.rectangle((14, 9, 18, 13), fill=WARM)
    d.rectangle((15, 10, 17, 12), fill=HOT)
    d.rectangle((9, 14, 23, 15), fill=STONE_LIT)
    d.polygon([(12, 16), (20, 16), (22, 27), (10, 27)], fill=STONE)
    d.polygon([(12, 16), (13, 16), (12, 27), (10, 27)], fill=STONE_LIT)
    d.rectangle((16, 19, 17, 21), fill=WARM)
    d.line((11, 23, 21, 23), fill=INK)
    d.rectangle((8, 28, 24, 29), fill=STONE_LIT)
    d.rectangle((5, 30, 27, 31), fill=STONE)
    # 两道灯光
    for k in range(9):
        shade = (255, 223, 158, 150 - k * 15)
        for x in (9 - k, 23 + k):
            d.line((x, 10 - k // 3, x, 11 + k // 3), fill=shade)
    return image


def gear():
    """齿轮里的火：多几道工序，火也烧得更急。"""
    image, d = canvas()
    for step in range(8):
        angle = step * math.pi / 4 + math.pi / 8
        x, y = 15.5 + 12.6 * math.cos(angle), 15.5 + 12.6 * math.sin(angle)
        d.rectangle((round(x) - 2, round(y) - 2, round(x) + 2, round(y) + 2), fill=IRON)
    d.ellipse((4, 4, 27, 27), fill=IRON)
    d.arc((4, 4, 27, 27), 190, 330, fill=IRON_LIT, width=2)
    d.ellipse((8, 8, 23, 23), fill=INK)
    d.polygon([(16, 6), (19, 11), (22, 13), (22, 19), (19, 23), (12, 23), (9, 19), (10, 14), (13, 13)], fill=EMBER)
    d.polygon([(16, 11), (18, 15), (20, 17), (19, 21), (17, 22), (13, 22), (12, 18), (14, 16)], fill=WARM)
    d.rectangle((15, 18, 17, 21), fill=HOT)
    d.rectangle((23, 3, 24, 4), fill=EMBER)
    d.rectangle((26, 1, 26, 1), fill=WARM)
    d.rectangle((8, 2, 8, 3), fill=EMBER)
    return image


def build():
    sheet = Image.new("RGBA", (256, 256))
    sheet.paste(glow(), (0, 0))
    sheet.paste(hint("再按一次跳过"), (0, 128))
    sheet.paste(hint("Press again to skip"), (0, 152))
    for n, icon in enumerate((lantern(), tower(), gear())):
        sheet.paste(icon, (128 + 32 * n, 0))
    return sheet


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--preview", type=Path)
    args = parser.parse_args()
    sheet = build()
    sheet.save(OUT)
    print(f"写入 {OUT.relative_to(ROOT)}")
    if args.preview:
        back = Image.new("RGBA", sheet.size, (24, 30, 58, 255))
        back.alpha_composite(sheet)
        back.resize((1024, 1024), Image.NEAREST).save(args.preview)


if __name__ == "__main__":
    main()
