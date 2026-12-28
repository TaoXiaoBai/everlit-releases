#!/usr/bin/env python3
"""画开场动画和难度选择界面的两张图集。

用法: python3 tools/everlit_opening_art.py [--preview 预览图路径]

写到 pack/kubejs/assets/everlit/textures/gui/wake_fx.png，256×256：
  0,128    160×22   “再按一次跳过”
  0,152    160×22   Press again to skip
  128,0    32×32    旅人档的图标：提灯
  160,0    32×32    标准档的图标：灯塔
  192,0    32×32    专家档的图标：齿轮里的火

写到 pack/kubejs/assets/everlit/textures/gui/wake_scene.png，1536×2304，按每格 3 像素放大：
  天空、云、远山、近山、对岸和水面、灯塔、近处的林子各一层，另有灯室的光、推开的暖光和灯束。
  各层位置见 LAYERS，和 everlit_opening.js 里的 EVERLIT_OPENING_LAYERS 是同一张表。
  旁边的 .mcmeta 让游戏按线性采样画它：先放大三倍再线性采样，像素画的边还是利落的，
  又能停在两个屏幕像素之间，镜头慢慢推的时候才不会一格一格地跳。

原画 wake.png（整幅画、标题和字幕）是手工定稿，这里只读不改。几层叠在一起必须和原画一模一样，
写文件前会核对。
这个脚本不在 `tools/run.py gen` 里：它要 Pillow 和系统里的 Noto Sans CJK 字体，
生成的图直接提交进仓库。同样的输入每次画出来的图一样。
"""
import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
GUI = ROOT / "pack/kubejs/assets/everlit/textures/gui"
OUT = GUI / "wake_fx.png"
SCENE = GUI / "wake_scene.png"
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
SC_INDEX = 2  # .ttc 里依次是日、韩、简、繁、港

SCALE = 3  # 分层图一格放大几倍
# 名字: (图里的位置, 大小, 在 480×240 画幅里的位置)，单位都是格。
LAYERS = {
    "sky": ((0, 0), (480, 162), (0, 0)),
    "cloud": ((0, 164), (504, 70), (-12, 80)),
    "far": ((0, 236), (480, 72), (0, 118)),
    "near": ((0, 310), (480, 56), (0, 134)),
    "shore": ((0, 368), (480, 90), (0, 150)),
    "tower": ((0, 460), (130, 152), (272, 44)),
    "front": ((0, 614), (480, 142), (0, 98)),
}
HALO = (132, 460)        # 128×128 格，灯室里的光，取自原画
WARM_AT = (786, 1380)    # 128×128 像素，推开的暖光。它本来就是渐变，不放大
BEAM_AT = (918, 1380)    # 256×128 像素，朝右的灯束
SHEET = (1536, 2304)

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


def warm(size=128):
    """灯亮以后推开的暖光。平滑渐变，大小变化时不会有花纹在爬。"""
    y, x = np.mgrid[0:size, 0:size] - (size - 1) / 2
    near = np.clip(1 - np.hypot(x, y) / (size / 2), 0, 1)
    return rgba(255, 112 + 78 * near, 22 + 58 * near, 170 * near ** 1.9)


def beam(width=256, height=128):
    """朝右的灯束：越远越宽越淡，微微向下，上下边是软的。竖向 128 像素对应画幅里 64 格。"""
    y, x = np.mgrid[0:height, 0:width].astype(float)
    far = (x + 0.5) / width * 30
    off = np.abs((y + 0.5) / 2 - 32 - 0.18 * far) / (1.5 + 0.62 * far)
    fade = np.clip((112 - 3.5 * far) / 112, 0, 1) * np.clip((width - x) / 40, 0, 1)
    soft = np.clip((1.12 - off) / 0.62, 0, 1) ** 1.5
    core = np.clip((0.55 - off) / 0.5, 0, 1)
    return rgba(255, 196 + 34 * core, 96 + 74 * core, 255 * fade * (0.34 * soft + 0.3 * core))


def rgba(*parts):
    shape = next(part.shape for part in parts if np.ndim(part))
    return Image.fromarray(np.dstack([np.broadcast_to(np.round(part), shape) for part in parts]).astype("uint8"), "RGBA")


def rgb(text):
    return tuple(int(text[i:i + 2], 16) for i in (0, 2, 4))


# 原画用的是平涂色，靠颜色就能分层。
CLOUDS = ("595576", "a77784", "b06f73", "ed9f7e")
FAR = ("534e69", "996775", "5d526a")
NEAR = ("303d5a",)
TREES = ("1e2e46", "1d2a40")
ISLAND = ("171f35", "30314b", "20273c", "41425b")
WATERLINE = 181


def connected(mask, seed):
    """和 seed 连成一片的格子，斜着挨上不算，免得把旁边的星星带上。"""
    out = np.zeros_like(mask)
    todo = [seed]
    while todo:
        y, x = todo.pop()
        if 0 <= y < mask.shape[0] and 0 <= x < mask.shape[1] and mask[y, x] and not out[y, x]:
            out[y, x] = True
            todo += [(y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)]
    return out


def split(art):
    """把 480×240 的远景拆成六层，每层都是和画幅一样大的 RGBA。

    前面的层挡住的地方要补上，镜头推近时会露出来几格：左右补同一行最近的颜色，山往下接着涂。
    """
    height, width = art.shape[:2]
    y, x = np.mgrid[0:height, 0:width]

    def match(names):
        return np.any([np.all(art == [int(name[i:i + 2], 16) for i in (0, 2, 4)], axis=2) for name in names], axis=0)

    cloud, far, near = match(CLOUDS), match(FAR), match(NEAR)
    far &= (y >= 118) & (y < WATERLINE)
    near &= (y >= 134) & (y < 178)  # 再往下同样颜色的是岸线
    # 天空每一行一个底色：左半边不是云也不是山的里面最多的那个。山后面接着用最后一行。
    sky = np.zeros((height, 3), "uint8")
    for row in range(height):
        free = art[row][~(cloud | far | near)[row] & (x[row] < 270)]
        if row < 146 and len(free):
            colors, count = np.unique(free, axis=0, return_counts=True)
            sky[row] = colors[np.argmax(count)]
        else:
            sky[row] = sky[row - 1]
    plain = np.all(art == sky[:, None], axis=2) & (y < 150)
    # 灯塔和脚下的岛：不属于背景、又和塔身连着的那一块，再补上被围住的洞。
    (left, top), (wide, tall) = LAYERS["tower"][2], LAYERS["tower"][1]
    window = (x >= left) & (x < left + wide) & (y >= top) & (y < top + tall)
    solid = np.where(y < WATERLINE, ~(plain | cloud | far | near | match(TREES)), match(ISLAND))
    tower = connected(window & solid, (150, 338))
    # 贴着塔边的星星只有一面挨着塔，又很亮，还给天空。
    beside = sum(np.roll(tower, step, axis=axis).astype(int) for axis in (0, 1) for step in (1, -1))
    tower &= ~((beside <= 1) & (art.max(axis=2) > 150))
    tower = ~connected(np.pad(~tower, 1, constant_values=True), (0, 0))[1:-1, 1:-1]
    cloud &= (y < 150) & ~tower
    far &= ~tower
    near &= ~tower
    shore = np.where(y < WATERLINE, (y >= 150) & ~(plain | far | near | cloud), True) & ~tower

    def sides(image, hole):
        """洞里的格子取同一行最近的颜色，连透明度一起。"""
        for row in np.flatnonzero(hole.any(axis=1)):
            known = np.flatnonzero(~hole[row])
            if len(known):
                spots = np.flatnonzero(hole[row])
                image[row, spots] = image[row, known[np.argmin(np.abs(known[:, None] - spots), axis=0)]]
        return image

    def cut(mask):
        return np.dstack([art, np.where(mask, 255, 0).astype("uint8")])

    layers = {}
    back = np.where((cloud | far | near | shore | tower)[..., None], sky[:, None], art)
    layers["sky"] = np.dstack([back, np.full((height, width), 255, "uint8")])
    layers["cloud"] = sides(cut(cloud), (tower | far | near | shore) & (y < 150))
    for name, mask, color in (("far", far, FAR), ("near", near, NEAR)):
        image = sides(cut(mask), tower)
        for column in range(width):
            seen = np.flatnonzero(image[:, column, 3])
            # 整列都看不见的，从后面那层最后露出来的格子下面开始涂。
            start = seen[0] if len(seen) else np.flatnonzero((plain | cloud | far)[:, column])[-1] + 1
            low = np.flatnonzero(image[start:190, column, 3] == 0) + start
            image[low, column] = [int(color[0][i:i + 2], 16) for i in (0, 2, 4)] + [255]
        layers[name] = image
    layers["shore"] = sides(cut(shore), tower)
    layers["tower"] = cut(tower)
    return layers


def bleed(image):
    """透明格子的颜色换成旁边不透明格子的，线性采样时边上才不会发黑。"""
    out = np.array(image)
    for _ in range(2):
        clear = out[..., 3] == 0
        filled = np.any(out[..., :3] != 0, axis=2) | ~clear
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            near = np.roll(out, (dy, dx), axis=(0, 1))
            use = clear & ~filled & np.roll(filled, (dy, dx), axis=(0, 1))
            out[use, :3] = near[use, :3]
            filled |= use
    return Image.fromarray(out, "RGBA")


def scene():
    source = Image.open(GUI / "wake.png").convert("RGBA")
    art = np.asarray(source.crop((0, 0, 480, 240)).convert("RGB"))
    layers = split(art)
    front = np.array(source.crop((0, 240, 480, 480)))
    layers["front"] = front
    flat = Image.new("RGBA", (480, 240))
    sheet = Image.new("RGBA", SHEET)
    for name, (at, size, place) in LAYERS.items():
        image = layers[name]
        if place[0] < 0:  # 云会左右飘，两边各多留几格
            image = np.pad(image, ((0, 0), (-place[0], -place[0]), (0, 0)), mode="edge")
        x, y = max(0, place[0]), place[1]
        piece = image[y:y + size[1], x:x + size[0]]
        if name != "front":
            flat.alpha_composite(Image.fromarray(layers[name][y:y + size[1], x:x + min(480, size[0])], "RGBA"), (x, y))
        rest = image.copy()
        rest[y:y + size[1], x:x + size[0]] = 0
        if name in ("cloud", "tower", "front") and rest[..., 3].any():
            raise ValueError(f"{name} 这层有画在框外的")
        piece = np.where(piece[..., 3:] == 0, 0, piece).astype("uint8")
        # 每层四周多抹一圈边，取样取到框边上时不会混进隔壁。
        big = np.repeat(np.repeat(np.pad(np.asarray(bleed(piece)), ((1, 1), (1, 1), (0, 0)), mode="edge"), SCALE, 0), SCALE, 1)
        box = [SCALE * at[0] - SCALE, SCALE * at[1] - SCALE]
        trim = [max(0, -v) for v in box]
        sheet.paste(Image.fromarray(big[trim[1]:, trim[0]:], "RGBA"), (box[0] + trim[0], box[1] + trim[1]))
    if not np.array_equal(np.asarray(flat.convert("RGB")), art):
        wrong = np.argwhere(np.any(np.asarray(flat.convert("RGB")) != art, axis=2))
        raise ValueError(f"分层叠回去和原画差 {len(wrong)} 格，比如 {wrong[:5].tolist()}")
    halo = source.crop((0, 480, 128, 608))
    sheet.paste(halo.resize((128 * SCALE, 128 * SCALE), Image.NEAREST), (HALO[0] * SCALE, HALO[1] * SCALE))
    sheet.paste(warm(), WARM_AT)
    sheet.paste(beam(), BEAM_AT)
    return sheet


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
    scene().save(SCENE)
    SCENE.with_name(SCENE.name + ".mcmeta").write_text('{"texture": {"blur": true, "clamp": true}}\n', encoding="utf-8")
    print(f"写入 {SCENE.relative_to(ROOT)}")
    if args.preview:
        back = Image.new("RGBA", sheet.size, (24, 30, 58, 255))
        back.alpha_composite(sheet)
        back.resize((1024, 1024), Image.NEAREST).save(args.preview)


if __name__ == "__main__":
    main()
