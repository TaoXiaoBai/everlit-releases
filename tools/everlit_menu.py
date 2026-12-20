#!/usr/bin/env python3
"""画主菜单用的图：六张全景、标题和副标题。

用法: python3 tools/everlit_menu.py [--preview 预览图路径] [--titles-only]

写到 pack/kubejs/assets/minecraft/ 下面，顶替原版主菜单的同名贴图：
  textures/gui/title/background/panorama_0..5.png   全景的六个面
  textures/gui/title/minecraft.png                  标题（原版放 Minecraft 字样的位置）
  textures/gui/title/edition.png                    副标题（原版放 Java Edition 的位置）

画面和开场动画（assets/everlit/textures/gui/wake.png）是同一个景，也是像素画：
黄昏，四周是水，对岸小岛上亮着的灯塔，身后水边是一片松林和一堆篝火。

画法：先在一张绕一圈的长条上画像素画（横向一格 0.3 度，绕一圈 1200 格；
纵向从仰角 60 度到俯角 60 度共 400 格，地平线在第 200 行），
再按方向把长条贴到立方体的六个面上。长条左右是接上的，所以六个面拼起来没有接缝。

这个脚本不在 `tools/run.py gen` 里：它要 numpy 和 Pillow，还要系统里装着
Noto Serif CJK 字体；生成的图直接提交进仓库。改了画法就重跑一遍，把图一起提交。
同样的输入每次画出来的图一样（“随机”的位置都是从编号算出来的）。
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
TITLE = ROOT / "pack/kubejs/assets/minecraft/textures/gui/title"
FACE = 1024
FONT_BLACK = "/usr/share/fonts/opentype/noto/NotoSerifCJK-Black.ttc"
FONT_BOLD = "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc"
SC_INDEX = 2  # .ttc 里依次是日、韩、简、繁、港

# ---------- 长条的尺寸 ----------
CELL = 0.3                 # 一格多少度
W = 1200                   # 绕一圈
HORIZON = 200              # 地平线所在的行
H = 400                    # 仰角 60 度到俯角 60 度
CENTER = 600               # 方位角 0（第 0 面正中）所在的列

GLOW_X = CENTER - 150      # 晚霞最亮的方向，在灯塔左边
MOON_X, MOON_Y = CENTER + 150, HORIZON - 40   # 月亮也压在仰角 16 度以下，不和标题叠
LAMP_Y = HORIZON - 47      # 灯室中心的行。塔顶不超过仰角 18 度，转到正面时不和标题叠在一起
SHORE_MID = CENTER + 600   # 身后的岸，正对灯塔的反方向（会绕回 0 列）
SHORE_HALF = 300


def rnd(*key):
    """由编号算出 0..1 之间的数。代替随机数，保证每次画出来一样。"""
    value = 0x9E3779B9
    for part in key:
        value = (value ^ (int(part) + 0x7F4A7C15)) * 0x85EBCA6B & 0xFFFFFFFF
        value ^= value >> 13
    value = value * 0xC2B2AE35 & 0xFFFFFFFF
    return ((value ^ (value >> 16)) & 0xFFFFFF) / 0xFFFFFF


def waves(x, parts):
    """沿一圈的周期起伏。频率是整数，所以两头正好接上。"""
    rad = np.asarray(x, dtype=float) / W * 2 * np.pi
    return sum(amp * np.sin(freq * rad + phase) for freq, amp, phase in parts)


def ring(dx):
    """列差折到 -W/2..W/2。"""
    return (np.asarray(dx, dtype=float) + W / 2) % W - W / 2


def smooth(a, b, x):
    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0


def posterize(image, step=10):
    """把渐变压成色阶，色阶之间用 4×4 的有序抖动过渡：像素画里画渐变的办法。"""
    rows, cols = image.shape[:2]
    threshold = BAYER[np.arange(rows)[:, None] % 4, np.arange(cols)[None, :] % 4][..., None]
    return np.clip(np.floor(image / step + threshold) * step, 0, 255)


# ---------- 天空 ----------

def paint_sky():
    x = np.arange(W)[None, :]
    y = np.arange(HORIZON)[:, None]
    up = (HORIZON - y) / HORIZON                       # 0 在地平线，1 在最上面
    glow = np.exp(-(ring(x - GLOW_X) / 240.0) ** 2)    # 晚霞只在一侧
    stops = [(1.00, (12, 16, 44)), (0.62, (22, 28, 70)), (0.36, (46, 44, 98)), (0.18, (92, 70, 122)), (0.07, (150, 96, 122))]
    sky = np.zeros((HORIZON, W, 3)) + np.array(stops[-1][1], float)
    for (hi, top), (lo, bottom) in zip(stops, stops[1:]):
        t = smooth(hi, lo, up)[..., None]
        blend = np.array(top) * (1 - t) + np.array(bottom) * t
        band = ((up <= hi) & (up > lo))[..., None]
        sky = np.where(band, blend, sky)
    warm = np.array([246.0, 160.0, 108.0])
    cool = np.array([118.0, 92.0, 132.0])
    low = cool + (warm - cool) * glow[..., None]
    weight = (1 - smooth(0.0, 0.2, up))[..., None] * (0.35 + 0.65 * glow[..., None])
    sky = sky + (low - sky) * weight
    # 月亮和灯室周围的晕
    moon = np.hypot(ring(x - MOON_X), y - MOON_Y)
    sky = sky + np.exp(-(moon / 34.0) ** 1.4)[..., None] * np.array([62.0, 62.0, 54.0])
    lamp = np.hypot(ring(x - CENTER), y - LAMP_Y)
    sky = sky + np.exp(-(lamp / 22.0) ** 1.3)[..., None] * np.array([200.0, 130.0, 50.0]) * 0.75
    # 向两边扫出去的两道光：离灯越远越宽、越淡
    dx = np.abs(ring(x - CENTER))
    beam = np.exp(-((y - LAMP_Y) / (1.6 + dx * 0.05)) ** 2) * np.exp(-dx / 150.0) * smooth(5, 16, dx)
    sky = sky + beam[..., None] * np.array([230.0, 160.0, 76.0]) * 0.42
    return posterize(sky)


def blend(pix, x, y, color, amount):
    old = pix[x % W, y]
    pix[x % W, y] = tuple(int(o + (c - o) * amount) for o, c in zip(old, color))


def paint_stars(pix):
    for i in range(1500):
        x, y = int(rnd(i, 1) * W), int(rnd(i, 2) ** 1.5 * (HORIZON - 26))
        if np.hypot(ring(x - MOON_X), y - MOON_Y) < 22 or np.hypot(ring(x - CENTER), y - LAMP_Y) < 26:
            continue
        kind = rnd(i, 3)
        fade = 1 - y / (HORIZON - 26) * 0.6
        tint = (236, 238, 255) if kind > 0.25 else (255, 232, 196)
        blend(pix, x, y, tint, (0.45 + 0.55 * rnd(i, 4)) * fade)
        if kind > 0.94:  # 少数亮星画成十字
            for ox, oy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if 0 <= y + oy < HORIZON:
                    blend(pix, x + ox, y + oy, tint, 0.42)


def paint_moon(pix):
    r = 11
    for oy in range(-r, r + 1):
        for ox in range(-r, r + 1):
            d = np.hypot(ox + 0.2, oy + 0.2)
            if d <= r:
                pix[(MOON_X + ox) % W, MOON_Y + oy] = (255, 244, 214) if d < r - 2.2 or ox + oy < 0 else (240, 222, 184)
    for ox, oy in ((-5, -3), (-4, -3), (-4, -2), (2, 1), (3, 1), (3, 2), (4, 2), (-2, 5), (-1, 5), (5, -5), (-7, 2)):
        pix[(MOON_X + ox) % W, MOON_Y + oy] = (238, 222, 186)


def paint_clouds(pix):
    """贴着地平线的细长云：几条 1 到 3 格厚、两头收尖的横纹，上沿亮、下沿暗。"""
    for i in range(34):
        cx = int(rnd(i, 11) * W)
        cy = HORIZON - 20 - int(rnd(i, 12) ** 1.3 * 60)
        length = int(22 + rnd(i, 13) * 70)
        thick = 2 + int(rnd(i, 14) * 3.2)
        glow = float(np.exp(-(ring(cx - GLOW_X) / 240.0) ** 2))
        lift = (HORIZON - cy) / 80.0
        lit = np.array([252, 176, 136]) * glow + np.array([126, 106, 152]) * (1 - glow)
        body = np.array([206, 124, 122]) * glow + np.array([92, 80, 128]) * (1 - glow)
        dark = np.array([150, 90, 112]) * glow + np.array([66, 60, 106]) * (1 - glow)
        haze = np.array([56, 52, 100])
        middle = (thick - 1) / 2
        for row in range(thick):
            # 中间一行最长，上下两头短：一个扁扁的梭形
            reach = int(length * (1 - 0.55 * abs(row - middle) / (middle + 0.5)) * (0.8 + 0.2 * rnd(i, 15, row)))
            shift = int((rnd(i, 16, row) - 0.5) * 10)
            color = lit if row == 0 else (dark if row == thick - 1 and thick > 2 else body)
            color = color * (1 - 0.3 * lift) + haze * 0.3 * lift
            for ox in range(-reach, reach):
                if abs(ox) > reach * 0.78 and rnd(i, 17, row, ox // 2) < 0.5:
                    continue  # 两头留缺口，像被风扯散
                px, py = (cx + ox + shift) % W, cy + row
                if np.hypot(ring(px - MOON_X), py - MOON_Y) < 13 or np.hypot(ring(px - CENTER), py - LAMP_Y) < 12:
                    continue
                pix[px, py] = tuple(int(v) for v in color)


# ---------- 远处的山、对岸的灯火 ----------

def paint_hills(pix):
    xs = np.arange(W)
    far = 15 + waves(xs, [(2, 5.0, 0.3), (5, 3.5, 2.0), (11, 2.0, 4.4), (23, 1.0, 1.1)])
    mid = 9 + waves(xs, [(3, 2.5, 1.7), (7, 2.0, 0.2), (17, 1.2, 3.3)])
    glow = np.exp(-(ring(xs - GLOW_X) / 240.0) ** 2)
    for x in range(W):
        far_color = np.array([64, 60, 104]) * (1 - glow[x]) + np.array([112, 78, 112]) * glow[x]
        for y in range(HORIZON - int(round(far[x])), HORIZON):
            pix[x, y] = tuple(int(v) for v in far_color)
        top = HORIZON - int(round(mid[x]))
        for y in range(top, HORIZON):
            pix[x, y] = (44, 46, 86) if y > top else (58, 58, 102)
        # 近一层是林线：一排小松树的尖
        tree = 3 + int(3.2 * rnd(x // 3, 21)) - abs(x % 3 - 1) * 2
        for y in range(HORIZON - 4 - max(tree, 0), HORIZON):
            pix[x, y] = (24, 28, 56)
    # 对岸村子的几点灯火
    lights = []
    for i in range(16):
        x = int(CENTER - 330 + rnd(i, 31) * 250) % W
        y = HORIZON - 2 - int(rnd(i, 32) * 3)
        pix[x, y] = (255, 196, 110)
        if rnd(i, 33) > 0.6:
            pix[(x + 1) % W, y] = (232, 150, 80)
        lights.append(x)
    return lights


# ---------- 灯塔 ----------

def paint_lighthouse(pen, pix):
    cx = CENTER
    stone_dark, stone, stone_light = (40, 40, 70), (62, 60, 96), (88, 84, 122)
    mortar, shadow = (30, 30, 56), (22, 22, 44)
    # 小岛：几层石台，右上沿被月光勾亮
    for level, (half, top) in enumerate([(46, 3), (36, 6), (26, 9), (17, 12)]):
        for x in range(cx - half, cx + half + 1):
            wobble = int(1.6 * rnd(x // 4, 41, level))
            for y in range(HORIZON - top - wobble, HORIZON + 2):
                pix[x % W, y] = (26, 28, 50) if (x + y) % 5 else (34, 36, 62)
            pix[x % W, HORIZON - top - wobble] = (58, 58, 92) if x > cx else (38, 40, 68)
    # 岛上的几棵小松树
    for tx, th in ((-40, 10), (-33, 14), (-27, 9), (30, 11), (37, 15), (43, 9)):
        pine(pix, cx + tx, HORIZON - 4, th, (16, 20, 40))
    # 塔身：下宽上窄，砖缝错开，左暗右亮
    base_y, top_y = HORIZON - 12, HORIZON - 38
    for y in range(top_y, base_y + 1):
        t = (base_y - y) / (base_y - top_y)
        half = int(round(8 - 3.0 * t))
        course = (base_y - y) // 4
        for x in range(cx - half, cx + half + 1):
            side = (x - cx) / max(half, 1)
            color = stone_dark if side < -0.35 else (stone_light if side > 0.45 else stone)
            if (base_y - y) % 4 == 0 or (x + course * 3) % 6 == 0:
                color = mortar
            pix[x % W, y] = color
        pix[(cx - half) % W, y] = shadow
        pix[(cx + half) % W, y] = (104, 98, 134)
    # 两道腰线
    for band_y in (HORIZON - 21, HORIZON - 30):
        t = (base_y - band_y) / (base_y - top_y)
        half = int(round(8 - 3.0 * t)) + 1
        pen.rectangle([cx - half, band_y, cx + half, band_y + 1], fill=shadow)
    # 门和窗
    pen.rectangle([cx - 2, base_y - 6, cx + 2, base_y], fill=(18, 18, 36))
    pen.rectangle([cx - 1, base_y - 5, cx + 1, base_y], fill=(232, 150, 70))
    for wy, lit in ((HORIZON - 25, True), (HORIZON - 34, True)):
        pen.rectangle([cx - 1, wy - 2, cx + 1, wy + 1], fill=(255, 206, 120) if lit else (20, 20, 40))
        pen.point([(cx, wy - 3)], fill=(255, 206, 120) if lit else (20, 20, 40))
    # 走廊和栏杆
    pen.rectangle([cx - 8, top_y - 2, cx + 8, top_y - 1], fill=shadow)
    pen.line([cx - 8, top_y - 5, cx + 8, top_y - 5], fill=(46, 44, 72))
    for x in range(cx - 8, cx + 9, 2):
        pen.line([x, top_y - 5, x, top_y - 3], fill=(46, 44, 72))
    # 灯室：亮着的玻璃，窗棂是暗的
    lamp_top, lamp_bottom = top_y - 13, top_y - 6
    for y in range(lamp_top, lamp_bottom + 1):
        for x in range(cx - 5, cx + 6):
            hot = 1 - abs(x - cx) / 6.0
            pix[x % W, y] = (255, int(214 + 34 * hot), int(120 + 90 * hot))
    for x in (cx - 6, cx - 2, cx + 2, cx + 6):
        pen.line([x, lamp_top, x, lamp_bottom], fill=(46, 38, 50))
    pen.line([cx - 6, lamp_top + 3, cx + 6, lamp_top + 3], fill=(120, 84, 60))
    # 塔顶：一层层收上去的锥，顶上一个小球
    for step in range(6):
        half = 8 - step - (1 if step > 2 else 0)
        y = lamp_top - 1 - step
        pen.line([cx - half, y, cx + half, y], fill=(34, 30, 54) if step else (22, 20, 40))
        pen.point([(cx + half, y)], fill=(70, 62, 96))
    pen.line([cx, lamp_top - 9, cx, lamp_top - 7], fill=(34, 30, 54))
    pen.point([(cx, lamp_top - 10)], fill=(255, 214, 140))


# ---------- 水面 ----------

def paint_water(sky_row, lights):
    """深色的水，上面是一小段一小段的横向反光：越靠近地平线越密越短。"""
    rows = H - HORIZON
    depth = (np.arange(rows) / rows)[:, None, None]
    near = (1 - depth) ** 1.6
    water = np.array([34.0, 40.0, 86.0]) * near + np.array([10.0, 14.0, 36.0]) * (1 - near)
    water = np.broadcast_to(water, (rows, W, 3)).copy()
    # 贴着地平线的一段映着天色
    tint = np.exp(-np.arange(rows) / 16.0)[:, None, None]
    water += (sky_row[None, :, :] * 0.55 - water * 0.5) * tint
    image = Image.fromarray(posterize(water, 12).astype(np.uint8), "RGB")
    pix = image.load()

    def dash(x, row, length, color, amount):
        for ox in range(length):
            blend(pix, x + ox, row, color, amount)

    # 一般的波纹
    for row in range(1, rows):
        far = 1 - row / rows
        for i in range(int(10 + 70 * far ** 2)):
            x = int(rnd(row, i, 51) * W)
            length = int(3 + (1 - far) * 22 * rnd(row, i, 52) + 4 * rnd(row, i, 53))
            old = pix[x, row]
            lighter = rnd(row, i, 54) > 0.45
            color = tuple(min(255, v + 20) for v in old) if lighter else tuple(max(0, v - 10) for v in old)
            dash(x, row, length, color, 0.55 + 0.35 * far)
    # 月亮、灯塔、村子灯火在水里拖出来的光
    for row in range(1, 150):
        fade = max(0.0, 1 - row / 150.0)
        spread = 3 + row * 0.16
        for i in range(int(1 + 3 * fade)):
            if rnd(row, i, 61) < 0.25 + 0.55 * fade:
                x = int(MOON_X + (rnd(row, i, 62) - 0.5) * 2 * spread)
                dash(x - 2, row, int(3 + 6 * rnd(row, i, 63)), (236, 226, 196), 0.35 + 0.5 * fade)
    for row in range(2, 80):
        fade = max(0.0, 1 - row / 80.0)
        spread = 2 + row * 0.11
        for i in range(int(1 + 3 * fade)):
            if rnd(row, i, 71) < 0.3 + 0.6 * fade:
                x = int(CENTER + (rnd(row, i, 72) - 0.5) * 2 * spread)
                dash(x - 2, row, int(2 + 5 * rnd(row, i, 73)), (255, 170, 84), 0.4 + 0.55 * fade)
    for x in lights:
        for row in range(1, 6):
            if rnd(x, row, 81) > 0.35:
                dash(x - 1, row, 2 + int(2 * rnd(x, row, 82)), (236, 150, 84), 0.7 - row * 0.09)
    # 小岛脚下的暗影
    for row in range(1, 9):
        for i in range(10):
            x = int(CENTER - 44 + rnd(row, i, 91) * 88)
            dash(x, row, int(3 + 6 * rnd(row, i, 92)), (16, 18, 38), 0.75 - row * 0.07)
    shore_reflection(pix)
    return image


# ---------- 身后的松林和篝火 ----------

def pine(pix, x, base, height, color):
    """一棵像素松树：一层层下宽上窄的枝，每层底边比上一层宽。"""
    layers = max(3, height // 5)
    for row in range(height):
        t = row / height                        # 0 在树尖
        within = (row * layers / height) % 1.0  # 每一层里从窄到宽
        half = int((0.08 + 0.92 * t) * height * 0.24 * (0.45 + 0.55 * within)) if row > 1 else 0
        if height < 20 and t > 0.3:
            half = max(half, 1 + (t > 0.7))  # 很小的树也要有个树的样子
        y = base - height + row
        if 0 <= y < H:
            for px in range(x - half, x + half + 1):
                pix[px % W, y] = color
    for y in range(base, min(base + 3, H)):
        pix[x % W, y] = color


FIRE_X = SHORE_MID - 112    # 身后岸边的一堆篝火，偏在一侧，不被菜单按钮挡住


def tree_height(x):
    """身后那片林子在这一列大概多高：正后方最高，往两边矮下去，最后并进远处的林线。"""
    side = abs(float(ring(x - SHORE_MID))) / SHORE_HALF
    return 0.0 if side >= 1 else (1 - side ** 1.7) * 62 + 6


def paint_shore(image):
    """身后是近一些的一片松林，长在水边。四周都是水，林子倒映在水里。"""
    pix = image.load()
    back, front, ground = (26, 32, 58), (10, 13, 26), (12, 15, 30)
    start, span = SHORE_MID - SHORE_HALF, 2 * SHORE_HALF
    for i in range(90):   # 后一排：矮一些、颜色浅一些，垫出层次
        x = int(start + (i + rnd(i, 101)) / 90 * span)
        height = int(tree_height(x) * (0.55 + 0.35 * rnd(i, 102)))
        if height > 5:
            pine(pix, x, HORIZON - 1, height, back)
    for x in range(start, start + span):   # 岸：贴着水的一条
        rise = int(tree_height(x) > 8) * (2 + int(2 * rnd(x // 5, 103)))
        for y in range(HORIZON - rise, HORIZON + 1):
            pix[x % W, y] = ground
    for i in range(60):   # 前一排
        x = int(start + (i + rnd(i, 111)) / 60 * span)
        if abs(x - FIRE_X) < 12:
            continue      # 篝火那里留一块空地
        height = int(tree_height(x) * (0.75 + 0.45 * rnd(i, 112)))
        if height > 6:
            pine(pix, x, HORIZON - 1, height, front)
    # 篝火：几根柴上一团火，照亮旁边的地面和最近的树干
    flame = ["..y..", ".yoy.", ".owo.", "oywyo", "rowor", ".rrr."]
    tone = {"w": (255, 244, 200), "y": (255, 214, 120), "o": (255, 160, 72), "r": (214, 96, 52)}
    for dy, line in enumerate(flame):
        for dx, mark in enumerate(line):
            if mark != ".":
                pix[(FIRE_X - 2 + dx) % W, HORIZON - 8 + dy] = tone[mark]
    for ox in range(-4, 5):
        pix[(FIRE_X + ox) % W, HORIZON - 2] = (70, 42, 36) if ox % 3 else (104, 60, 40)
    for ox in range(-16, 17):
        for y in range(HORIZON - 14, HORIZON + 1):
            near = 1 - np.hypot(ox, (y - HORIZON + 5) * 1.3) / 17.0
            if near > 0 and pix[(FIRE_X + ox) % W, y] in (front, ground, back):
                blend(pix, FIRE_X + ox, y, (176, 96, 56), 0.55 * near)


def shore_reflection(pix):
    """身后的林子和篝火在水里的倒影。pix 是水面那张图的像素，第 0 行贴着地平线。"""
    for x in range(SHORE_MID - SHORE_HALF, SHORE_MID + SHORE_HALF):
        reach = int(tree_height(x) * 0.8)
        for row in range(1, reach):
            keep = 1 - row / reach
            if rnd(x // 2, row, 131) < 0.45 + 0.55 * keep:
                blend(pix, x, row, (10, 13, 28), 0.55 + 0.4 * keep)
    for row in range(1, 46):
        fade = 1 - row / 46.0
        for i in range(3):
            if rnd(row, i, 141) < 0.35 + 0.6 * fade:
                x = int(FIRE_X + (rnd(row, i, 142) - 0.5) * (4 + row * 0.25))
                for ox in range(int(2 + 3 * rnd(row, i, 143))):
                    blend(pix, x + ox - 1, row, (255, 160, 80), 0.35 + 0.55 * fade)


def render_strip():
    image = Image.fromarray(paint_sky().astype(np.uint8), "RGB").crop((0, 0, W, H))
    pix = image.load()
    pen = ImageDraw.Draw(image)
    paint_stars(pix)
    paint_clouds(pix)
    paint_moon(pix)
    sky_row = np.asarray(image, dtype=float)[HORIZON - 3].copy()
    lights = paint_hills(pix)
    paint_lighthouse(pen, pix)
    image.paste(paint_water(sky_row, lights), (0, HORIZON))
    paint_shore(image)
    return image


# ---------- 贴到立方体上 ----------

def sample(strip, direction):
    """按方向取颜色。-y 是上，+z 是第 0 面的正中。超出长条的部分（头顶）补渐变和星星。"""
    data = np.asarray(strip)
    x, y, z = direction[..., 0], direction[..., 1], direction[..., 2]
    el = np.degrees(np.arcsin(np.clip(-y, -1, 1)))
    az = np.degrees(np.arctan2(x, z))
    col = np.floor(az / CELL + CENTER).astype(np.int64) % W
    row = np.floor(HORIZON - el / CELL).astype(np.int64)
    out = data[np.clip(row, 0, H - 1), col].astype(float)
    top = row < 0
    if top.any():
        # 头顶：接着最上面一行的颜色往上加深，星星按方向切格子决定
        t = smooth(60, 90, el)[..., None]
        fill = data[0].mean(axis=0) * (1 - t) + np.array([8.0, 11.0, 34.0]) * t
        grid = 110.0
        cell = np.floor(direction * grid).astype(np.int64)
        key = (cell[..., 0] * 73856093) ^ (cell[..., 1] * 19349663) ^ (cell[..., 2] * 83492791)
        key = (key ^ (key >> 13)) * 1274126177
        value = ((key ^ (key >> 16)) & 0xFFFF) / 65535.0
        inside = np.abs(direction * grid - cell - 0.5).max(-1)
        star = (value > 0.988) & (inside < 0.3)
        fill = np.where(star[..., None], fill + (np.array([236.0, 238.0, 255.0]) - fill) * 0.8, fill)
        out = np.where(top[..., None], fill, out)
    return out


def face_directions(index, size):
    """和原版渲染全景的六个面一一对应。贴图的上边是 y=-1。"""
    ticks = (np.arange(size) + 0.5) / size
    u, v = np.meshgrid(ticks, ticks)
    a, b, one = 2 * u - 1, 2 * v - 1, np.ones_like(u)
    table = [
        (a, b, one),        # 0：正面，z=+1
        (one, b, -a),       # 1：向右转 90 度，x=+1
        (-a, b, -one),      # 2：背面，z=-1
        (-one, b, a),       # 3：向左转 90 度，x=-1
        (a, -one, b),       # 4：头顶，y=-1
        (a, one, -b),       # 5：脚下，y=+1
    ]
    vec = np.stack(table[index], -1)
    return vec / np.linalg.norm(vec, axis=-1, keepdims=True)


def render_faces(strip, size=FACE, oversample=2):
    faces = []
    for index in range(6):
        big = sample(strip, face_directions(index, size * oversample))
        faces.append(Image.fromarray(big.astype(np.uint8), "RGB").resize((size, size), Image.BOX))
    return faces


# ---------- 标题 ----------

def outlined_text(draw_on, xy, text, font, top, bottom, edge, stroke, spacing=0):
    """竖向渐变的字，加深色描边和一点投影。spacing 是字间距（像素）。"""
    width, height = draw_on.size
    mask = Image.new("L", (width, height), 0)
    outline = Image.new("L", (width, height), 0)
    pen_mask, pen_outline = ImageDraw.Draw(mask), ImageDraw.Draw(outline)
    x, y = xy
    for char in text:
        pen_outline.text((x, y), char, font=font, fill=255, stroke_width=stroke, stroke_fill=255)
        pen_mask.text((x, y), char, font=font, fill=255)
        x += pen_mask.textlength(char, font=font) + spacing
    box = mask.getbbox()
    shadow = outline.filter(ImageFilter.GaussianBlur(stroke * 0.9))
    draw_on.paste(Image.new("RGBA", (width, height), (4, 6, 18, 150)), (0, int(stroke * 0.8)), shadow)
    draw_on.paste(Image.new("RGBA", (width, height), edge + (255,)), (0, 0), outline)
    ramp = np.linspace(0, 1, max(box[3] - box[1], 1))[:, None, None]
    fill = (np.array(top) * (1 - ramp) + np.array(bottom) * ramp).astype(np.uint8)
    fill = np.broadcast_to(fill, (fill.shape[0], width, 3))
    gradient = Image.new("RGB", (width, height), top)
    gradient.paste(Image.fromarray(np.ascontiguousarray(fill), "RGB"), (0, box[1]))
    draw_on.paste(gradient, (0, 0), mask)
    return x - spacing


def text_width(text, font, spacing=0):
    probe = ImageDraw.Draw(Image.new("L", (8, 8)))
    return sum(probe.textlength(c, font=font) for c in text) + spacing * (len(text) - 1)


def diamond(pen, cx, cy, r, color):
    pen.polygon([(cx - r, cy), (cx, cy - r), (cx + r, cy), (cx, cy + r)], fill=color)


def render_logo():
    """标题只有“长明”两个字。原版只画这张图上面的 1024×176（按 256×44 缩放），下面留空。"""
    image = Image.new("RGBA", (1024, 256), (0, 0, 0, 0))
    gold_top, gold_bottom, edge = (255, 240, 186), (236, 168, 72), (22, 18, 40)
    han = ImageFont.truetype(FONT_BLACK, 146, index=SC_INDEX)
    spacing = 44
    width = text_width("长明", han, spacing)
    start = (1024 - width) / 2
    end = outlined_text(image, (start, -34), "长明", han, gold_top, gold_bottom, edge, 6, spacing)
    # 两边各一道细线，线头一个小菱形
    pen = ImageDraw.Draw(image)
    for left, right in ((start - 250, start - 46), (end + 46, end + 250)):
        pen.rectangle([left, 81, right, 83], fill=(236, 168, 72, 255))
        for cx in (left, right):
            diamond(pen, cx, 82, 8, (22, 18, 40, 255))
            diamond(pen, cx, 82, 6, (255, 226, 150, 255))
    return image


def render_edition():
    """副标题是英文名，小一号、字距拉开。原版只画这张图上面的 512×56（按 128×14 缩放）。"""
    image = Image.new("RGBA", (512, 64), (0, 0, 0, 0))
    font = ImageFont.truetype(FONT_BOLD, 34, index=SC_INDEX)
    text, spacing = "EVERLIT", 22
    width = text_width(text, font, spacing)
    start = (512 - width) / 2
    outlined_text(image, (start, -4), text, font, (255, 246, 214), (250, 214, 150), (22, 18, 40), 3, spacing)
    return image


# ---------- 预览 ----------

def view(strip, yaw, width=1280, height=720, fov=85.0, pitch=10.0):
    """照原版主菜单的看法（视野 85 度，略微朝下）从某个朝向看出去。"""
    half = np.tan(np.radians(fov) / 2)
    px = (2 * (np.arange(width) + 0.5) / width - 1) * half * width / height
    py = (2 * (np.arange(height) + 0.5) / height - 1) * half
    gx, gy = np.meshgrid(px, py)
    vec = np.stack([gx, gy, np.ones_like(gx)], -1)
    vec /= np.linalg.norm(vec, axis=-1, keepdims=True)
    p, w = np.radians(pitch), np.radians(yaw)
    y = vec[..., 1] * np.cos(p) + vec[..., 2] * np.sin(p)
    z = -vec[..., 1] * np.sin(p) + vec[..., 2] * np.cos(p)
    x = vec[..., 0]
    turned = np.stack([x * np.cos(w) + z * np.sin(w), y, -x * np.sin(w) + z * np.cos(w)], -1)
    return Image.fromarray(sample(strip, turned).astype(np.uint8), "RGB")


def preview(strip, logo, edition, path):
    """三个朝向的主菜单样子（标题按原版的位置和大小叠上去，按钮只画出占的位置），下面是整条全景。"""
    shots = []
    for yaw in (0, 55, 180):
        shot = view(strip, yaw).convert("RGBA")
        scale = shot.size[0] / 640.0  # 界面按 640×360 排版
        big_logo = logo.crop((0, 0, 1024, 176)).resize((int(256 * scale), int(44 * scale)), Image.LANCZOS)
        big_edition = edition.crop((0, 0, 512, 56)).resize((int(128 * scale), int(14 * scale)), Image.LANCZOS)
        shot.alpha_composite(big_logo, (int((640 / 2 - 128) * scale), int(30 * scale)))
        shot.alpha_composite(big_edition, (int((640 / 2 - 64) * scale), int((30 + 44 - 7) * scale)))
        pen = ImageDraw.Draw(shot, "RGBA")
        for row in range(3):
            top = (360 / 4 + 48 + row * 24) * scale
            pen.rectangle([(320 - 100) * scale, top, (320 + 100) * scale, top + 20 * scale], fill=(20, 20, 28, 150), outline=(190, 190, 200, 200))
        shots.append(shot.convert("RGB"))
    width = shots[0].size[0]
    band = strip.resize((width * 3, int(H * width * 3 / W)), Image.NEAREST)
    sheet = Image.new("RGB", (width * 3, shots[0].size[1] + band.size[1] + 8), (0, 0, 0))
    for slot, shot in enumerate(shots):
        sheet.paste(shot, (slot * width, 0))
    sheet.paste(band, (0, shots[0].size[1] + 8))
    sheet.save(path)


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview")
    parser.add_argument("--titles-only", action="store_true", help="只重画标题和副标题，全景不动")
    args = parser.parse_args(argv)
    logo, edition = render_logo(), render_edition()
    (TITLE / "background").mkdir(parents=True, exist_ok=True)
    strip = render_strip()
    if not args.titles_only:
        for index, face in enumerate(render_faces(strip)):
            face.save(TITLE / "background" / f"panorama_{index}.png")
    logo.save(TITLE / "minecraft.png")
    edition.save(TITLE / "edition.png")
    if args.preview:
        preview(strip, logo, edition, args.preview)
    print(f"everlit_menu: 写了 6 张全景（{FACE}×{FACE}）、标题和副标题到 {TITLE.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
