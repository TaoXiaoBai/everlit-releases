#!/usr/bin/env python3
"""画自定义物品和方块的贴图。

用法:
    python tools/everlit_textures.py            # 重画 design/sheets/items.csv 里全部物品的贴图，覆盖原文件
    python tools/everlit_textures.py --sheet build/textures.png   # 另外出一张放大的总览图，给人看

贴图全部由这份脚本画出来：每一类物品一种形状，颜色取源表的 color 列，阶数用底座的金属色和小点表示。
要改某一类的样子，改这里对应的函数，重新运行，把生成的 PNG 一起提交。
只用标准库；总览图那一步需要 Pillow，没有装就跳过。
"""
import csv
import math
import sys
import zlib
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHEET = ROOT / "design" / "sheets" / "items.csv"
TEXTURES = ROOT / "pack" / "kubejs" / "assets" / "everlit" / "textures"
N = 16
CLEAR = (0, 0, 0, 0)

# 阶数 -> 底座金属的 (暗, 中, 亮)
TIER_METAL = {
    1: ((104, 62, 30), (176, 112, 56), (222, 164, 104)),    # 青铜
    2: ((78, 84, 96), (138, 146, 158), (204, 210, 218)),     # 钢
    3: ((146, 102, 20), (228, 180, 54), (252, 228, 132)),    # 金
    4: ((30, 116, 132), (84, 200, 208), (186, 244, 244)),    # 青色晶体
    5: ((84, 52, 128), (160, 112, 216), (226, 200, 250)),    # 末地紫
    6: ((24, 51, 105), (65, 124, 210), (169, 224, 255)),     # 星港蓝
    7: ((121, 31, 46), (211, 70, 50), (255, 205, 103)),      # 赤金
}
INK = (34, 26, 30)


def png(pixels):
    raw = b"".join(b"\x00" + bytes(c for px in row for c in px) for row in pixels)

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", N, N, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def tones(base):
    """一种颜色的五个色阶：描边、暗、中、亮、高光。"""
    return (mix(base, (20, 12, 24), 0.72), mix(base, (20, 12, 24), 0.38), base,
            mix(base, (255, 250, 235), 0.38), mix(base, (255, 252, 240), 0.74))


def noise(key, x, y):
    return (zlib.crc32(f"{key}:{x}:{y}".encode()) & 0xFFFF) / 65535.0


class Canvas:
    def __init__(self):
        self.px = [[CLEAR] * N for _ in range(N)]

    def set(self, x, y, color):
        if 0 <= x < N and 0 <= y < N:
            self.px[y][x] = tuple(color[:3]) + (255,)

    def get(self, x, y):
        return self.px[y][x] if 0 <= x < N and 0 <= y < N else CLEAR

    def filled(self, x, y):
        return self.get(x, y)[3] != 0

    def spans(self, table, shader):
        """table: {行: (起, 止)} 或 {行: [(起, 止), ...]}；shader(x, y) 返回颜色。"""
        for y, parts in table.items():
            for x0, x1 in (parts if isinstance(parts, list) else [parts]):
                for x in range(x0, x1 + 1):
                    self.set(x, y, shader(x, y))

    def rect(self, x0, y0, x1, y1, color):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.set(x, y, color)

    def outline(self, color):
        """给已经画上的形状描一圈边（往外扩一格）。"""
        edge = []
        for y in range(N):
            for x in range(N):
                if not self.filled(x, y) and any(self.filled(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    edge.append((x, y))
        for x, y in edge:
            self.set(x, y, color)

    def bytes(self):
        return png(self.px)


def glow_shader(base, cx, cy, radius, hot=(255, 250, 225)):
    """从中心往外：白热、高光、亮、中、暗。"""
    _, dark, mid, light, high = tones(base)

    def shader(x, y):
        d = math.hypot(x - cx, (y - cy) * 0.8) / radius
        if d < 0.22:
            return hot
        if d < 0.45:
            return high
        if d < 0.7:
            return light
        if d < 0.95:
            return mid
        return dark
    return shader


# ---------- 火种 ----------

FLAMES = {
    # 锅炉火种：规整的水滴形火苗
    "artisan": {1: (8, 8), 2: (7, 8), 3: (7, 9), 4: (6, 9), 5: (6, 10), 6: (5, 10), 7: (5, 11), 8: (5, 11), 9: (5, 11), 10: (6, 10)},
    # 电弧火种：一道闪电
    "nexus": {1: (9, 11), 2: (8, 10), 3: (7, 9), 4: (6, 8), 5: (5, 10), 6: (7, 11), 7: (8, 10), 8: (7, 9), 9: (6, 8), 10: (5, 7)},
    # 符文火种：菱形的火，中间一个符文点
    "arcane": {1: (8, 8), 2: (7, 9), 3: (6, 10), 4: (5, 11), 5: (5, 11), 6: (4, 12), 7: (5, 11), 8: (5, 11), 9: (6, 10), 10: (7, 9)},
    # 狩猎火种：两个尖的火，像一对角
    "expedition": {1: [(5, 5), (11, 11)], 2: [(5, 6), (10, 11)], 3: [(5, 7), (9, 11)], 4: (5, 11), 5: (5, 11), 6: (4, 12), 7: (4, 12), 8: (5, 11), 9: (5, 11), 10: (6, 10)},
    # 灶台火种：矮而宽的火，三个火舌
    "harvest": {3: [(5, 5), (8, 8), (11, 11)], 4: [(5, 6), (8, 8), (10, 11)], 5: [(4, 6), (7, 9), (10, 12)], 6: (4, 12), 7: (4, 12), 8: (4, 12), 9: (5, 11), 10: (6, 10)},
    # 窑炉火种：砖拱里的火
    "builder": {4: (8, 8), 5: (7, 9), 6: (7, 9), 7: (6, 10), 8: (6, 10), 9: (6, 10), 10: (6, 10)},
}


def draw_base(canvas, tier, y0=11):
    """火种下面的小托盘：颜色表示阶数，上面的点数也是阶数。"""
    dark, mid, light = TIER_METAL[tier]
    canvas.spans({y0: (3, 12), y0 + 1: (4, 11), y0 + 2: (5, 10)}, lambda x, y: mid)
    for x in range(3, 13):
        canvas.set(x, y0, light if x < 8 else mid)
    for x in range(5, 11):
        canvas.set(x, y0 + 2, dark)
    canvas.set(11, y0 + 1, dark)
    if tier >= 6:
        # 高阶托盘延展到两侧，保留一圈轮廓，七颗铆钉也不会悬空。
        canvas.rect(2, y0, 13, y0, mid)
        canvas.rect(3, y0, 8, y0, light)
        canvas.rect(1, y0 + 1, 14, y0 + 1, dark)
        canvas.rect(3, y0 + 2, 12, y0 + 2, mid)
        canvas.rect(5, y0 + 3, 10, y0 + 3, dark)
    start = 8 - tier
    for i in range(tier):
        canvas.set(start + i * 2, y0 + 1, (255, 248, 220))


def draw_kindling(row, guild, tier, blank=False):
    canvas = Canvas()
    base = rgb(row["color"])
    if blank:
        base = mix(base, (120, 120, 128), 0.7)
    flame = FLAMES[guild]
    if guild == "builder":
        brick, brick_dark = (150, 78, 58), (104, 50, 40)
        canvas.spans({2: (5, 10), 3: (4, 11), 4: (3, 12), 5: (3, 12), 6: (3, 12), 7: (3, 12), 8: (3, 12), 9: (3, 12), 10: (3, 12)},
                     lambda x, y: brick_dark if (y % 2 == 0 and x % 4 == 1) or (y % 2 == 1 and x % 4 == 3) else brick)
        canvas.spans({4: (7, 8), 5: (6, 9), 6: (5, 10), 7: (5, 10), 8: (5, 10), 9: (5, 10), 10: (5, 10)}, lambda x, y: (40, 26, 26))
    shader = glow_shader(base, 8.0, 8.2 if guild != "nexus" else 5.5, 4.6)
    if blank:
        _, dark, mid, light, _ = tones(base)
        shader = lambda x, y: light if x + y < 13 else (mid if x + y < 17 else dark)  # noqa: E731
    canvas.spans(flame, shader)
    if guild == "arcane" and not blank:
        for x, y in ((8, 5), (7, 6), (9, 6), (8, 7)):
            canvas.set(x, y, mix(base, (40, 10, 70), 0.75))
        canvas.set(8, 6, (255, 250, 225))
    if blank:
        for x, y in ((8, 5), (7, 6), (9, 6), (8, 7)):
            canvas.set(x, y, mix(base, (30, 30, 40), 0.55))
    draw_base(canvas, tier)
    if guild == "harvest":
        dark, mid, _ = TIER_METAL[tier]
        canvas.set(2, 11, mid)
        canvas.set(13, 11, dark)
    canvas.outline(INK)
    return canvas


# ---------- 猎获印记 ----------

def draw_mark(row):
    canvas = Canvas()
    base = rgb(row["color"])
    ink, dark, mid, light, high = tones(base)
    rim_dark, rim, rim_light = (120, 88, 30), (206, 164, 62), (248, 226, 140)
    cx = cy = 7.5
    for y in range(N):
        for x in range(N):
            d = math.hypot(x - cx, y - cy)
            if d <= 6.2:
                if d > 4.6:
                    canvas.set(x, y, rim_light if x + y < 13 else (rim if x + y < 18 else rim_dark))
                else:
                    canvas.set(x, y, light if x + y < 12 else (mid if x + y < 17 else dark))
    # 三道爪痕。底色深的用浅色刻，底色浅的用深色刻
    luminance = 0.3 * base[0] + 0.59 * base[1] + 0.11 * base[2]
    claw = high if luminance < 105 else ink
    for x0 in (5, 7, 9):
        for k in range(5):
            canvas.set(x0 + (1 if k < 2 else 0), 5 + k, claw)
    canvas.outline(INK)
    return canvas


# ---------- 许可证 ----------

def draw_permit(row, tier):
    canvas = Canvas()
    paper = rgb(row["color"])
    _, dark, mid, light, high = tones(paper)
    canvas.spans({y: (3, 12) for y in range(2, 14)}, lambda x, y: high if x < 6 and y < 6 else (light if x + y < 20 else mid))
    for x in range(3, 13):
        canvas.set(x, 13, dark)
    canvas.set(12, 2, dark)
    canvas.set(11, 2, mid)
    for y, (x0, x1) in ((4, (5, 10)), (6, (5, 9)), (8, (5, 10))):
        for x in range(x0, x1 + 1):
            canvas.set(x, y, (96, 78, 62))
    seal_dark, seal, seal_light = TIER_METAL[tier]
    canvas.spans({10: (9, 11), 11: (8, 12), 12: (9, 11)}, lambda x, y: seal)
    canvas.set(9, 10, seal_light)
    canvas.set(11, 12, seal_dark)
    for i in range(tier):
        if tier >= 6:
            canvas.set(4 + i % 4, 10 + 2 * (i // 4), seal_dark)
        else:
            canvas.set(4 + i, 11, seal_dark)
    canvas.outline(INK)
    return canvas


# ---------- 灯塔碎片 ----------

def draw_shard(row, chapter):
    canvas = Canvas()
    base = rgb(row["color"])
    deep = mix(base, (214, 138, 18), 0.6)      # 背光面：更深的金色
    shadow = mix(base, (130, 70, 10), 0.7)
    table = {1: (9, 10), 2: (8, 10), 3: (7, 11), 4: (6, 11), 5: (6, 11), 6: (5, 11), 7: (5, 10), 8: (4, 10), 9: (4, 9),
             10: (4, 9), 11: (5, 8), 12: (5, 7), 13: (6, 6)}

    def shader(x, y):
        ridge = 13.4 - y * 0.62      # 一条从右上到左下的棱，把晶体分成受光面和背光面
        if x < ridge - 2.4:
            return base
        if x < ridge - 0.8:
            return mix(base, (255, 255, 255), 0.55)
        if x < ridge + 0.4:
            return (255, 255, 244)
        if x < ridge + 1.8:
            return deep
        return shadow
    canvas.spans(table, shader)
    # 横向的两道切面线
    for x, y in ((6, 5), (7, 5), (5, 9), (6, 9)):
        canvas.set(x, y, deep)
    metal_dark, metal, _ = TIER_METAL[chapter]
    top = 10 if chapter == 6 else 11
    for i in range(chapter):
        canvas.set(11 + (i % 2) * 2, top + (i // 2) * 2, metal)
        canvas.set(12 + (i % 2) * 2, top + (i // 2) * 2, metal_dark)
    canvas.outline(INK)
    return canvas


# ---------- 工艺核心 ----------

def draw_core(row, chapter):
    canvas = Canvas()
    glow = rgb(row["color"])
    dark, mid, light = TIER_METAL[chapter]
    canvas.rect(2, 2, 13, 13, mid)
    for i in range(2, 14):
        canvas.set(i, 2, light)
        canvas.set(2, i, light)
        canvas.set(i, 13, dark)
        canvas.set(13, i, dark)
    canvas.rect(4, 4, 11, 11, dark)
    shader = glow_shader(glow, 7.5, 7.5, 3.6)
    canvas.spans({y: (5, 10) for y in range(5, 11)}, shader)
    for x, y in ((3, 3), (12, 3), (3, 12), (12, 12)):
        canvas.set(x, y, INK)
    # 四条从中心接到边框的导线
    for x, y in ((7, 4), (8, 4), (7, 11), (8, 11), (4, 7), (4, 8), (11, 7), (11, 8)):
        canvas.set(x, y, mix(glow, (255, 255, 255), 0.3))
    canvas.outline(INK)
    return canvas


# ---------- 灯芯 ----------

def draw_wick(row, tier):
    canvas = Canvas()
    rope = rgb(row["color"])
    _, dark, mid, light, _ = tones(mix(rope, (150, 120, 80), 0.45))
    metal_dark, metal, metal_light = TIER_METAL[tier]
    # 斜着的一根绳：左下到右上
    for i in range(9):
        x, y = 3 + i, 13 - i
        canvas.set(x, y, light if i % 2 == 0 else mid)
        canvas.set(x + 1, y, mid if i % 2 == 0 else dark)
    # 绳子下端的金属箍，颜色表示级别
    for x, y in ((3, 12), (4, 13), (2, 13), (3, 14), (4, 12), (5, 13)):
        canvas.set(x, y, metal)
    canvas.set(3, 12, metal_light)
    canvas.set(4, 14, metal_dark)
    canvas.set(3, 13, metal_light)
    # 上端的火苗
    shader = glow_shader((244, 150, 40), 12.0, 3.4, 2.8)
    canvas.spans({1: (12, 12), 2: (11, 13), 3: (11, 13), 4: (11, 13), 5: (12, 12)}, shader)
    canvas.outline(INK)
    return canvas


# ---------- 方块 ----------

def bevel(canvas, base, key, speckle=0.06):
    ink, dark, mid, light, _ = tones(base)
    for y in range(N):
        for x in range(N):
            c = mid
            n = noise(key, x, y)
            if n < speckle:
                c = dark
            elif n > 1 - speckle:
                c = light
            canvas.set(x, y, c)
    for i in range(N):
        canvas.set(i, 0, light)
        canvas.set(0, i, light)
        canvas.set(i, 15, dark)
        canvas.set(15, i, dark)
    return ink, dark, mid, light


def draw_casing(row, tier):
    canvas = Canvas()
    ink, dark, mid, light = bevel(canvas, rgb(row["color"]), row["id"])
    for i in range(1, 15):
        canvas.set(i, 7, dark)
        canvas.set(i, 8, light)
    if tier >= 2:
        for i in range(1, 15):
            canvas.set(7, i, dark)
            canvas.set(8, i, light)
    for x, y in ((2, 2), (13, 2), (2, 13), (13, 13)):
        canvas.set(x, y, ink)
        canvas.set(x + 1 if x < 8 else x - 1, y, light)
    return canvas


def draw_lens(row, tier):
    canvas = Canvas()
    frame_dark, frame, frame_light = TIER_METAL[tier]
    glass = rgb(row["color"])
    _, dark, mid, light, high = tones(glass)
    canvas.rect(0, 0, 15, 15, frame)
    for i in range(N):
        canvas.set(i, 0, frame_light)
        canvas.set(0, i, frame_light)
        canvas.set(i, 15, frame_dark)
        canvas.set(15, i, frame_dark)
    for y in range(2, 14):
        for x in range(2, 14):
            d = abs(x - 7.5) + abs(y - 7.5)
            c = high if d < 1.5 else (light if d < 3.5 else (mid if d < 5.5 else (light if d < 6.5 else dark)))
            canvas.set(x, y, c)
    for i in range(4):
        canvas.set(3 + i, 6 - i, (255, 255, 250))
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        canvas.set(x, y, INK)
    return canvas


def draw_brazier(row, tier):
    canvas = Canvas()
    frame_dark, frame, frame_light = TIER_METAL[tier]
    canvas.rect(0, 0, 15, 15, frame)
    for i in range(N):
        canvas.set(i, 0, frame_light)
        canvas.set(0, i, frame_light)
        canvas.set(i, 15, frame_dark)
        canvas.set(15, i, frame_dark)
    ember = rgb(row["color"])
    for y in range(3, 13):
        for x in range(3, 13):
            n = noise(row["id"], x, y)
            if n < 0.3:
                c = (58, 36, 32)
            elif n < 0.6:
                c = mix(ember, (120, 30, 16), 0.5)
            elif n < 0.86:
                c = ember
            else:
                c = (255, 236, 150)
            canvas.set(x, y, c)
    for i in range(2, 14):
        canvas.set(i, 2, frame_dark)
        canvas.set(2, i, frame_dark)
        canvas.set(i, 13, frame_light)
        canvas.set(13, i, frame_light)
    # 炉栅：两横两竖
    for k in (6, 9):
        for i in range(3, 13):
            canvas.set(k, i, frame_dark)
            canvas.set(i, k, frame_dark)
    return canvas


def draw_coil(row, tier):
    canvas = Canvas()
    frame_dark, frame, frame_light = TIER_METAL[tier]
    wire = rgb(row["color"])
    ink, dark, mid, light, high = tones(wire)
    # 一圈一圈横着绕的线：每圈三格高，上亮下暗，圈与圈之间一道暗缝
    for y in range(N):
        band = (y - 2) % 4
        for x in range(N):
            c = (light, mid, dark, ink)[band]
            if band == 0 and (x + y // 4) % 5 == 1:
                c = high
            canvas.set(x, y, c)
    # 两侧的立柱和上下的端板，颜色表示档次
    for y in range(N):
        for x in (0, 1, 14, 15):
            canvas.set(x, y, frame_light if x == 0 else (frame_dark if x == 15 else frame))
    for x in range(N):
        canvas.set(x, 0, frame_light)
        canvas.set(x, 1, frame)
        canvas.set(x, 14, frame)
        canvas.set(x, 15, frame_dark)
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        canvas.set(x, y, INK)
    return canvas


def draw_beacon_core(row):
    canvas = Canvas()
    ink, dark, mid, light = bevel(canvas, (92, 96, 110), row["id"], 0.05)
    canvas.rect(3, 3, 12, 12, dark)
    for i in range(3, 13):
        canvas.set(i, 3, ink)
        canvas.set(3, i, ink)
        canvas.set(i, 12, light)
        canvas.set(12, i, light)
    shader = glow_shader(rgb(row["color"]), 7.5, 7.5, 3.4)
    canvas.spans({y: (5, 10) for y in range(5, 11)}, shader)
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        canvas.set(x, y, ink)
    for x, y in ((7, 1), (8, 1), (7, 14), (8, 14), (1, 7), (1, 8), (14, 7), (14, 8)):
        canvas.set(x, y, (228, 180, 54))
    return canvas


# ---------- 声望币 ----------

def draw_coin(row):
    canvas = Canvas()
    base = rgb(row["color"])
    ink, dark, mid, light, high = tones(base)
    for y in range(N):
        for x in range(N):
            d = math.hypot(x - 7.5, y - 7.5)
            if d <= 5.6:
                if d > 4.2:
                    canvas.set(x, y, light if x + y < 13 else (mid if x + y < 18 else dark))
                else:
                    canvas.set(x, y, high if x + y < 11 else (light if x + y < 15 else mid))
    # 不只靠颜色区分。六家分别用齿、闪电、菱形、剑、麦穗和砖墙。
    guild_marks = {
        "artisan": ("..#..", ".###.", "##.##", ".###.", "..#.."),
        "nexus": ("..##.", ".##..", "#####", "..##.", ".##.."),
        "arcane": ("..#..", ".#.#.", "#...#", ".#.#.", "..#.."),
        "expedition": ("....#", "...##", "#.##.", ".##..", "#.#.."),
        "harvest": ("..#..", "#.#.#", ".###.", "..#..", "..#.."),
        "builder": (".....", "##.##", ".....", ".###.", "....."),
    }
    if row["id"].startswith("guild_coin_"):
        for y, line in enumerate(guild_marks[row["id"][11:]], 5):
            for x, pixel in enumerate(line, 5):
                if pixel == "#":
                    canvas.set(x, y, ink)
        canvas.outline(INK)
        return canvas
    # 旧版通用币保留火苗
    for x, y in ((8, 4), (7, 5), (8, 5), (7, 6), (8, 6), (9, 6), (6, 7), (7, 7), (8, 7), (9, 7), (6, 8), (7, 8), (8, 8), (9, 8), (7, 9), (8, 9)):
        canvas.set(x, y, (196, 84, 28) if (x, y) not in ((7, 7), (8, 7), (8, 8), (7, 8)) else (255, 214, 96))
    canvas.outline(INK)
    return canvas


# ---------- 分派 ----------

def number_at_end(text, default=1):
    digits = "".join(ch for ch in text.rsplit("_", 1)[-1] if ch.isdigit())
    return int(digits) if digits else default


def draw_relay(row):
    c = Canvas()
    key = row["id"][6:]
    base = rgb(row["color"])
    grey, mid, shine = TIER_METAL[4]
    # 方印、叠层板与双路阀门用不同轮廓，在灰度下也能辨认。
    if key in ("seal", "matrix"):
        for y in range(2, 14):
            for x in range(2, 14):
                dist = abs(7.5 - x) + abs(7.5 - y)
                if dist <= 6:
                    c.set(x, y, base if dist in (2, 5) else grey)
        for x, y in ((7, 2), (7, 12), (2, 7), (12, 7)):
            c.rect(x, y, x + 1, y + 1, shine)
        c.rect(7, 7, 8, 8, (255, 248, 192) if key == "matrix" else INK)
    elif key in ("film", "chip"):
        c.rect(2, 3, 13, 12, grey)
        c.rect(2, 2, 13, 10, base)
        for x in (3, 6, 9, 12):
            c.rect(x, 4, x, 13, (255, 219, 126))
        if key == "chip":
            c.rect(4, 4, 11, 9, INK)
            c.rect(5, 5, 10, 8, mid)
        c.rect(2, 2, 12, 2, shine)
    else:
        for x in (2, 10):
            c.rect(x, 3, x + 3, 12, grey)
            c.rect(x, 4, x + 2, 10, base)
            c.rect(x, 4, x, 9, shine)
        c.rect(1, 6, 14, 8, mid)
        c.rect(5, 5, 10, 10, INK)
        c.rect(6, 6, 9, 9, base)
        if key == "nine":
            c.rect(7, 2, 8, 6, (255, 230, 144))
    c.outline(INK)
    return c


# 以四行四位图标在杯身上嵌色。点灯按盏数，行会和猎获按来源取徽记。
TROPHY_INLAYS = {
    "guild_artisan": "f662", "guild_nexus": "27e4", "guild_arcane": "6996",
    "guild_expedition": "3e48", "guild_harvest": "5a64", "guild_builder": "6f99",
    "lit_1": "2627", "lit_2": "e24f", "lit_3": "e26e", "lit_4": "aaf2",
    "lit_5": "f8e7", "lit_6": "68e6", "lit_7": "f124",
    "mark_wroughtnaut": "ff66", "mark_umvuthi": "9696", "mark_wither": "afe4",
    "mark_elder_guardian": "6ff6", "mark_frostmaw": "9669", "mark_monstrosity": "9ff9",
    "mark_naga": "3c36", "mark_lich": "9f66", "mark_slider": "f99f",
    "mark_valkyrie_queen": "9f62", "mark_warden": "9966", "mark_forgotten_guardian": "6ff9",
    "mark_stalker": "6999", "mark_ignis": "26b6", "mark_ender_guardian": "f66f",
    "mark_harbinger": "f6f6", "mark_leviathan": "b5a6", "mark_ancient_remnant": "46f6",
    "mark_maledictus": "f2f2", "mark_scylla": "9699", "mark_gorgon": "5a5a",
    "mark_cyclops": "6f96", "mark_hydra": "bfe4", "mark_fire_dragon": "4eb6",
    "mark_ice_dragon": "6f69", "mark_lightning_dragon": "36c4",
    "mark_luxtructosaurus": "beac", "mark_captain_cornelia": "2fa6",
}


def draw_trophy(row):
    emblem = TROPHY_INLAYS[row["id"].removeprefix("trophy_")]
    canvas = Canvas()
    base = rgb(row["color"])
    ink, dark, mid, light, high = tones(base)
    brass, gold, glint = (143, 85, 41), (232, 172, 62), (255, 238, 168)
    canvas.rect(0, 0, 15, 15, ink)
    canvas.rect(1, 1, 14, 14, dark)
    canvas.rect(1, 1, 14, 1, light)
    canvas.rect(1, 2, 1, 13, mid)
    canvas.rect(2, 2, 13, 13, mix(ink, (38, 32, 49), 0.6))
    for x in (2, 11):
        canvas.rect(x, 4, x + 2, 7, gold)
        canvas.rect(x + 1, 5, x + 1, 6, ink)
        canvas.set(x, 4, glint)
    canvas.rect(4, 3, 11, 8, gold)
    canvas.rect(4, 3, 11, 3, glint)
    canvas.rect(11, 4, 11, 8, brass)
    canvas.rect(5, 4, 10, 8, dark)
    for y, bits in enumerate(emblem, 4):
        for x in range(4):
            canvas.set(6 + x, y, high if int(bits, 16) & (8 >> x) else ink)
    canvas.rect(5, 9, 10, 9, gold)
    canvas.rect(7, 10, 8, 11, brass)
    canvas.rect(7, 10, 7, 11, glint)
    canvas.rect(5, 12, 10, 12, gold)
    canvas.rect(4, 13, 11, 13, brass)
    return canvas


# ---------- 冲压件和长明灯 ----------

# 14×11 的物件居中放在 16×16 图标上，下方两行给阶数标记留白。
# a 到 e 为物品表的五级明暗，g/G 为黄铜，s/S 为钢，点号留空。
PRESS_FACES = {
    "nexus": (
        "..dddddddddd..",
        ".dccGccccGccb.",
        ".cccbcGGcbccb.",
        "Gsbbassssaabcg",
        ".cGbacddcabbc.",
        ".cbGacSecaGGb.",
        ".cbbacccaabcc.",
        "GsbbaSSssaabsg",
        ".ccGbbgbcGccb.",
        ".bccbbgbbcbbb.",
        "..bbbbbbbbbb..",
    ),
    "arcane": (
        ".....dddd.....",
        "...dddeeddc...",
        "..dcccaacccb..",
        ".dccaaddaaacb.",
        ".ccabeccceabb.",
        ".ccabbddccabb.",
        ".bcabeaadcbab.",
        ".bbcbaeeabbab.",
        "..bbccddcbab..",
        "...bbccccab...",
        ".....bbbb.....",
    ),
    "expedition": (
        "....GGGGGG....",
        "....gggggg....",
        "....scSScs....",
        "...dccccccb...",
        "..dGggggggGb..",
        "..dscbbcSSsb..",
        "..dcbbcSSScb..",
        "..cccbSSccbb..",
        "..bcSSScbcbb..",
        "..bgSSccccgb..",
        "...bbbbbbbb...",
    ),
    "artisan": (
        "......dd......",
        "..dd.dddc.cc..",
        "..dedccccccb..",
        "...ccgaagcb...",
        ".ddcgaSSagccb.",
        ".dcgaSsbsagbb.",
        ".cccgassagcbb.",
        "...ccgaagcb...",
        "..dccccccbbb..",
        "..cb.bbbb.bb..",
        "......bb......",
    ),
    "builder": (
        ".....dddd.....",
        "...ddeecddc...",
        ".ddccaccaccbb.",
        ".ccadccaccbbb.",
        ".bdccaccbbabb.",
        ".bbcddbbabbba.",
        "..abbcabbbba..",
        ".dccbaabbcbbb.",
        ".bbccddcccbbb.",
        "...bbbbbaab...",
        ".....bbbb.....",
    ),
}


def draw_press(row, tier):
    face = PRESS_FACES.get(row["id"].split("_")[1])
    if not face:
        return None
    canvas = Canvas()
    palette = dict(zip("abcde", tones(rgb(row["color"]))))
    palette.update(g=(161, 91, 37), G=(255, 202, 93), s=(90, 110, 128), S=(224, 239, 235))
    for y, line in enumerate(face, start=1):
        for x, token in enumerate(line, start=1):
            if token != ".":
                canvas.set(x, y, palette[token])
    dark, mid, light = TIER_METAL[tier]
    canvas.rect(2, 12, 13, 12, mid)
    canvas.rect(3, 12, 7, 12, light)
    canvas.rect(1, 13, 14, 13, dark)
    canvas.rect(4, 14, 11, 14, mid)
    for i in range(tier):
        canvas.set(8 - tier + 2 * i, 13, (255, 248, 220))
    canvas.outline(INK)
    return canvas


def draw_lamp(row):
    """六枚章印嵌在灯框两侧，中央是白热的四芒灯火。所有面均不透明。"""
    c = Canvas()
    dark, red, gold = TIER_METAL[7]
    core = rgb(row["color"])
    for y in range(N):
        for x in range(N):
            dx, dy = abs(x - 7.5), abs(y - 7.5)
            edge, dist = max(dx, dy), dx + dy
            if edge == 7.5:
                color = dark if x + y > 14 else (179, 92, 43)
            elif edge == 6.5:
                color = (213, 125, 55) if x + y > 14 else gold
            elif dist >= 9:
                color = (82, 45, 48)
            elif dist >= 7:
                color = (51, 28, 44)
            elif min(dx, dy) == 0.5 or dist <= 3:
                color = (255, 255, 244) if dist < 3 else core
            elif dist <= 4:
                color = gold
            elif dist <= 5:
                color = (254, 130, 39)
            else:
                color = red
            c.set(x, y, color)
    for x in (0, 13):
        for y in (0, 13):
            c.rect(x, y, x + 2, y + 2, INK)
            c.set(x + 1, y + 1, gold)
    for i in range(6):
        x, y = (1 if i < 3 else 13), 3 + 4 * (i % 3)
        shade, metal, light = TIER_METAL[i + 1]
        c.rect(x - 1, y, x + 2, y + 1, INK)
        c.rect(x, y, x + 1, y + 1, metal)
        c.set(x, y, light)
        c.set(x + 1, y + 1, shade)
    return c


def draw_nexus_part(row, tier):
    """同阶共用一副外形，依次出现包边、触点、刻槽或焊道。"""
    c = Canvas()
    deep, dark, mid, light, high = tones(rgb(row["color"]))
    part = row["id"].split("_")[2]
    if tier == 4 and part in ("pierced", "lined", "contact", "sealed"):
        c.rect(2, 2, 13, 10, dark)
        c.rect(2, 2, 12, 9, mid)
        c.rect(3, 2, 11, 2, high)
        c.rect(4, 4, 11, 8, (38, 46, 60))
        if part != "pierced":
            for x in (3, 11):
                c.rect(x, 3, x + 1, 9, (40, 50, 68))
        if part in ("contact", "sealed"):
            for x in (5, 9):
                for y in (3, 7):
                    c.rect(x, y, x + 1, y + 2, (241, 172, 55))
                    c.set(x, y + 1, (255, 239, 129))
        if part == "sealed":
            c.rect(6, 5, 9, 7, light)
            c.rect(7, 5, 8, 6, high)
    elif tier == 5 and part in ("fin", "washed", "grooved", "film", "potted", "heatsink"):
        c.rect(2, 5, 13, 10, deep)
        c.rect(3, 3, 12, 9, mid)
        c.rect(3, 3, 11, 3, light)
        if part == "fin":
            c.rect(4, 4, 6, 5, dark)
            c.rect(9, 7, 11, 8, dark)
        if part == "washed":
            c.rect(4, 5, 10, 5, light)
            c.rect(7, 4, 7, 7, high)
        if part not in ("fin", "washed"):
            for x in (4, 7, 10):
                c.rect(x, 3, x, 8, deep)
                c.rect(x + 1, 3, x + 1, 8, high)
        if part in ("film", "potted"):
            c.rect(3, 6, 12, 7, (108, 184, 210))
            c.rect(3, 6, 7, 6, (194, 247, 250))
        if part == "potted":
            for x in (3, 10):
                c.rect(x, 4, x + 2, 8, light)
        if part == "heatsink":
            for x in (2, 5, 8, 11):
                c.rect(x, 2, x + 1, 8, mid)
                c.rect(x, 2, x, 7, high)
                c.set(x, 1, light)
            c.rect(4, 9, 11, 9, (247, 184, 88))
    elif tier == 6 and part == "blend":
        c.spans({4: (7, 8), 5: (6, 9), 6: (5, 10), 7: (4, 11), 8: (2, 13), 9: (2, 13), 10: (3, 12)},
                lambda x, y: (light, mid, dark)[(x * 2 + y * y) % 3])
        for x, y in ((3, 8), (7, 7), (8, 4), (10, 9), (12, 8)):
            c.set(x, y, (59, 50, 53))
    elif tier == 6 and part in ("green", "sintered", "annealed", "liner", "drilled", "cap"):
        c.rect(2, 5, 13, 10, deep)
        c.rect(2, 5, 12, 8, mid)
        c.rect(3, 4, 12, 5, light)
        if part in ("green", "sintered", "annealed"):
            c.rect(4, 2, 11, 7, mid)
            c.rect(5, 2, 10, 3, light)
        if part == "sintered":
            for x in (3, 7, 11):
                c.rect(x, 5, x + 1, 7, (255, 142, 43))
                c.set(x, 6, (255, 238, 145))
        if part == "annealed":
            c.rect(4, 4, 11, 5, (169, 194, 200))
            c.rect(5, 4, 7, 4, high)
        if part in ("drilled", "cap"):
            for x in (4, 9):
                c.rect(x, 5, x + 1, 6, INK)
        if part == "cap":
            c.rect(1, 8, 14, 9, (204, 167, 62))
            c.rect(2, 8, 7, 8, (255, 229, 115))
            c.rect(5, 2, 10, 3, light)
    else:
        return None
    draw_base(c, tier)
    c.outline(INK)
    return c


def draw_expert(row):
    """轮坯、带屑齿轮和净齿轮组共用铜芯。锯齿、铁屑与冷色亮边区分三个工位。"""
    c = Canvas()
    part = row["id"].split("_")[1]
    deep, dark, mid, light, high = tones(rgb(row["color"]))
    if part in ("ring", "cut", "gear"):
        rim = tones((143, 157, 172)) if part == "ring" else (deep, dark, mid, light, high)
        if part != "ring":
            for x, y in ((6, 1), (6, 10), (2, 5), (11, 5), (3, 2), (10, 2), (3, 9), (10, 9)):
                c.rect(x, y, x + 2, y + 2, rim[1])
                c.rect(x, y, x + 1, y + 1, rim[3])
        for y in range(1, 13):
            for x in range(2, 14):
                r = (x - 7.5) ** 2 + (y - 6.5) ** 2
                if r <= (33 if part == "ring" else 23):
                    c.set(x, y, rim[3 if x + y < 13 else 1])
                if r <= 13:
                    c.set(x, y, (215, 146, 79) if x + y < 13 else (146, 75, 47))
                if r <= 3:
                    c.set(x, y, INK)
        c.rect(6, 3, 9, 3, rim[4])
        c.set(5, 5, (255, 206, 109))
        if part == "cut":
            for x, y in ((1, 2), (13, 9), (2, 8), (4, 11), (10, 4), (13, 5)):
                c.set(x, y, (214, 218, 210))
        if part == "gear":
            c.rect(11, 1, 11, 5, high)
            c.rect(9, 3, 13, 3, high)
            c.set(11, 3, (255, 255, 253))
    elif part == "paste":
        c.spans({4: (6, 8), 5: (5, 9), 6: (4, 11), 7: (3, 12), 8: (2, 13), 9: (2, 13),
                 10: (3, 12), 11: (4, 11)}, lambda x, y: light if x + y < 12 else mid)
        for x, y in ((6, 5), (8, 6), (4, 8), (10, 8), (7, 9)):
            c.set(x, y, deep)
        c.rect(2, 9, 13, 9, (197, 141, 104))
        c.rect(3, 10, 12, 11, (135, 86, 70))
        c.rect(4, 9, 7, 9, (246, 216, 173))
    elif part == "cured":
        for y, x in ((3, 8), (5, 5), (7, 4)):
            c.rect(x, y, x + 4, y + 4, dark)
            c.rect(x, y, x + 3, y + 2, mid)
            c.rect(x, y, x + 2, y, high)
        c.rect(6, 6, 7, 10, deep)
        c.rect(7, 6, 10, 7, deep)
        c.rect(9, 3, 10, 6, deep)
        c.set(9, 6, light)
    else:
        raise ValueError(row["id"])
    draw_base(c, 1)
    c.outline(INK)
    return c


def draw(row):
    if row["id"].startswith("trophy_"):
        return draw_trophy(row)
    item_id = row["id"]
    tier = max(1, number_at_end(item_id))
    if item_id.startswith("expert_"):
        return draw_expert(row)
    if item_id.startswith("nexus_part_"):
        return draw_nexus_part(row, tier)
    if item_id == "builder_mortar_t4":
        c = Canvas()
        deep, dark, mid, light, high = tones(rgb(row["color"]))
        c.spans({5: (6, 9), 6: (4, 10), 7: (3, 12), 8: (2, 13), 9: (3, 12), 10: (4, 11)},
                lambda x, y: (high, light, mid, dark)[min(3, (y - 5) // 2 + int(x > 9))])
        for x, y in ((4, 7), (8, 6), (9, 8), (6, 9), (11, 9)):
            c.set(x, y, dark if y < 9 else deep)
        for i in range(5):
            c.set(9 + i, 6 - i, (152, 97, 58))
            c.set(10 + i, 6 - i, (232, 157, 83))
        c.rect(7, 7, 10, 7, (88, 116, 136))
        c.rect(6, 8, 9, 8, (178, 209, 229))
        draw_base(c, tier)
        c.outline(INK)
        return c
    if item_id.startswith("kiln_batch_t"):
        c = Canvas()
        deep, dark, mid, light, high = tones(rgb(row["color"]))
        c.rect(2, 4, 13, 10, deep)
        for x in (2, 6, 10):
            c.rect(x, 4, x + 2, 9, mid)
            c.rect(x, 3, x + 2, 4, light)
            c.set(x, 3, high)
            c.rect(x + 2, 5, x + 2, 9, dark)
        c.rect(2, 7, 13, 7, TIER_METAL[tier][0])
        c.rect(6, 7, 8, 8, TIER_METAL[tier][2])
        c.set(7, 7, INK)
        draw_base(c, tier)
        c.outline(INK)
        return c
    if item_id.startswith(("boiler_batch_", "hearth_batch_")):
        c = draw_kindling(row, "artisan" if item_id.startswith("boiler") else "harvest", tier, blank=True)
        edge, strap, stud = TIER_METAL[tier]
        for x in (4, 10):
            c.rect(x, 4, x + 1, 10, edge)
            c.rect(x, 5, x, 9, strap)
            c.set(x, 6, stud)
            c.set(x, 9, stud)
        c.outline(INK)
        return c
    if item_id in ("ostrum_sleeve_t7", "smoked_cheese_t7"):
        c = Canvas()
        deep, dark, mid, light, high = tones(rgb(row["color"]))
        if item_id.startswith("ostrum"):
            c.rect(3, 4, 12, 9, dark)
            c.rect(4, 3, 11, 10, mid)
            c.rect(4, 5, 5, 9, light)
            c.rect(10, 5, 11, 9, dark)
            for y in (4, 8):
                c.rect(3, y, 12, y, (237, 163, 65))
                c.rect(4, y, 6, y, (255, 232, 142))
            c.rect(4, 2, 11, 3, high)
            c.rect(6, 2, 9, 3, deep)
        else:
            c.spans({4: (8, 11), 5: (6, 12), 6: (4, 12), 7: (2, 13), 8: (2, 13), 9: (2, 13), 10: (2, 13)},
                    lambda x, y: deep if x == 13 or y == 10 else (light if y < 7 else mid))
            for x, y in ((4, 8), (7, 6), (10, 5), (9, 8)):
                c.rect(x, y, x + 1, y, dark)
                c.set(x, y + 1, high)
            c.set(4, 4, (150, 139, 133))
            c.set(5, 3, (208, 194, 170))
            c.set(4, 2, (243, 228, 205))
        draw_base(c, tier)
        c.outline(INK)
        return c
    if item_id == "rune_socket_t2":
        c = Canvas()
        deep, dark, mid, light, high = tones(rgb(row["color"]))
        c.spans({4: (5, 10), 5: (3, 12), 6: (2, 13), 7: (2, 13), 8: (2, 13), 9: (3, 12)},
                lambda x, y: (222, 216, 198) if y < 7 else (159, 147, 140))
        c.rect(4, 6, 11, 8, (64, 102, 167))
        c.rect(5, 5, 10, 7, deep)
        for x, y in ((6, 4), (7, 3), (8, 3), (9, 4), (6, 6), (7, 7), (8, 7), (9, 6)):
            c.set(x, y, light if y < 6 else mid)
        c.set(7, 5, high)
        c.set(8, 5, dark)
        c.rect(5, 10, 10, 10, deep)
        draw_base(c, tier)
        c.outline(INK)
        return c
    if item_id == "smoked_hunt_t2":
        c = draw_kindling(row, "expedition", tier, blank=True)
        for x, y in ((4, 7), (5, 6), (6, 5), (7, 4), (9, 8), (10, 7), (11, 6)):
            if c.filled(x, y) and c.get(x, y)[:3] != INK:
                c.set(x, y, (246, 165, 87))
        return c
    if item_id == "everlit_lamp":
        return draw_lamp(row)
    if item_id.startswith("press_"):
        return draw_press(row, tier)
    if item_id.startswith("dock_"):
        c = Canvas()
        base = rgb(row["color"])
        edge, metal, light = TIER_METAL[4]
        if item_id == "dock_orbit":
            for y in range(1, 15):
                for x in range(1, 15):
                    r = (x - 7.5)**2 + (y - 7.5)**2
                    if 14 < r < 47:
                        c.set(x, y, base if 20 < r < 37 else metal)
            for x, y in ((2, 7), (7, 2), (12, 7), (7, 12)):
                c.rect(x, y, x + 1, y + 1, light)
        elif item_id == "dock_ceramic":
            for y in (8, 5, 2):
                c.rect(2, y, 12, y + 4, edge)
                c.rect(3, y, 13, y + 2, base)
                c.rect(4, y, 12, y, light)
        else:
            c.rect(1, 4, 14, 13, edge)
            c.rect(2, 3, 13, 10, metal)
            c.rect(3, 4, 12, 9, INK)
            if item_id == "dock_star":
                c.rect(7, 1, 8, 10, base)
                c.rect(4, 6, 11, 7, base)
                c.rect(7, 6, 8, 7, light)
            else:
                for x in (4, 7, 10):
                    c.rect(x, 5, x + 1, 8, base)
            for x in (3, 6, 9):
                c.rect(x, 12, x + 1, 12, base)
        c.outline(INK)
        return c
    if item_id.startswith("leaf_"):
        c = Canvas()
        c.rect(3, 2, 12, 13, (238, 214, 162))
        c.rect(3, 12, 12, 13, (182, 134, 83))
        c.rect(10, 1, 11, 6, rgb(row["color"]))
        for y in (4, 6, 8, 10):
            c.rect(5, y, 7 + (y // 2) % 3, y, (89, 65, 56))
        c.rect(9, 9, 13, 11, rgb(row["color"]))
        c.rect(10, 8, 12, 12, rgb(row["color"]))
        c.set(10, 9, (255, 236, 193))
        c.outline(INK)
        return c
    if item_id.startswith("relay_"):
        return draw_relay(row)
    if item_id.startswith("kindling_blank_"):
        return draw_kindling(row, item_id.split("_")[2], tier, blank=True)
    if item_id.startswith("kindling_"):
        return draw_kindling(row, item_id.split("_")[1], tier)
    if item_id.startswith("mark_"):
        return draw_mark(row)
    if item_id.startswith("permit_") or item_id.startswith("hunt_license_"):
        return draw_permit(row, tier)
    if item_id.startswith("beacon_shard_"):
        return draw_shard(row, tier)
    if item_id.startswith("tech_core_"):
        return draw_core(row, tier)
    if item_id == "rancher_treat":
        c = Canvas()
        ink, dark, mid, light, high = tones(rgb(row["color"]))
        for x, y in [(5, 5), (10, 6), (7, 10)]:
            c.rect(x - 2, y - 1, x + 2, y + 2, dark)
            c.rect(x - 1, y - 2, x + 1, y + 3, dark)
            c.rect(x - 1, y - 2, x + 1, y + 1, high)
            c.rect(x - 2, y - 1, x + 2, y, light)
            c.rect(x - 1, y - 1, x + 1, y + 1, mid)
            c.set(x - 1, y - 1, (255, 255, 242))
            c.set(x + 1, y + 1, (194, 106, 43))
        c.outline(ink)
        return c
    if item_id == "mastery_seal":
        c = Canvas()
        ink, dark, mid, light, high = tones(rgb(row["color"]))
        c.rect(5, 2, 10, 13, (153, 45, 58))
        c.rect(7, 12, 8, 13, INK)
        c.rect(3, 4, 12, 10, dark)
        c.rect(4, 3, 11, 10, mid)
        c.rect(5, 4, 10, 9, ink)
        c.rect(7, 4, 8, 9, light)
        c.rect(5, 6, 10, 7, high)
        c.outline(INK)
        return c
    if item_id == "guild_coin" or item_id.startswith("guild_coin_"):
        return draw_coin(row)
    if item_id.startswith("wick_"):
        return draw_wick(row, tier)
    if item_id.startswith("beacon_casing") or item_id.startswith("builder_panel_"):
        return draw_casing(row, tier)
    if item_id.startswith("beacon_lens"):
        return draw_lens(row, tier)
    if item_id.startswith("beacon_brazier"):
        return draw_brazier(row, tier)
    if item_id.startswith("beacon_coil"):
        return draw_coil(row, tier)
    if item_id == "beacon_core":
        return draw_beacon_core(row)
    return None


def main(argv):
    with SHEET.open(encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))
    drawn, skipped = [], []
    for row in rows:
        canvas = draw(row)
        if canvas is None:
            skipped.append(row["id"])
            continue
        folder = TEXTURES / ("block" if row["kind"] == "block" else "item")
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{row['id']}.png").write_bytes(canvas.bytes())
        drawn.append((row, canvas))
    print(f"textures: 画了 {len(drawn)} 张，没有对应画法的 {len(skipped)} 个" + ("：" + "、".join(skipped) if skipped else ""))
    if "--sheet" in argv:
        out = Path(argv[argv.index("--sheet") + 1])
        try:
            from PIL import Image
        except ImportError:
            print("没有装 Pillow，跳过总览图")
            return 1 if skipped else 0
        scale, cols = 6, 12
        cell = N * scale + 8
        sheet = Image.new("RGBA", (cols * cell, ((len(drawn) + cols - 1) // cols) * cell), (139, 139, 139, 255))
        for i, (row, canvas) in enumerate(drawn):
            tile = Image.new("RGBA", (N, N))
            tile.putdata([px for line in canvas.px for px in line])
            tile = tile.resize((N * scale, N * scale), Image.NEAREST)
            sheet.alpha_composite(tile, ((i % cols) * cell + 4, (i // cols) * cell + 4))
        out.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(out)
        print(f"总览图：{out}（顺序和 items.csv 一致，每行 {cols} 个）")
    return 1 if skipped else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
