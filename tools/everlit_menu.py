#!/usr/bin/env python3
"""画主菜单用的图：六张全景、标题和副标题。

用法: python3 tools/everlit_menu.py [--preview 预览图路径] [--titles-only]

写到 pack/kubejs/assets/minecraft/ 下面，顶替原版主菜单的同名贴图：
  textures/gui/title/background/panorama_0..5.png   全景的六个面
  textures/gui/title/minecraft.png                  标题（原版放 Minecraft 字样的位置）
  textures/gui/title/edition.png                    副标题（原版放 Java Edition 的位置）

画面和开场动画（assets/everlit/textures/gui/wake.png）是同一个景：黄昏，水面，
对岸小岛上亮着的灯塔，身后是松林。全景按方向算颜色，所以六个面拼起来没有接缝。

这个脚本不在 `tools/run.py gen` 里：它要 numpy 和 Pillow，还要系统里装着
Noto Serif CJK 字体；生成的图直接提交进仓库。改了画法就重跑一遍，把图一起提交。
同样的输入每次画出来的图一样（没有用随机数）。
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

# ---------- 景物的位置（单位：度。方位角 0 是第 0 面的正中，向右为正） ----------
MOON_AZ, MOON_EL, MOON_R = 38.0, 30.0, 3.0
GLOW_AZ = -35.0            # 晚霞最亮的方向
LAMP_EL = 14.8 * 1.35      # 灯室的高度（和 TOWER_SCALE 对应）
SHORE_HALF = 95.0          # 身后的岸占的方位角半宽（以 180 度为中心）


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(c1, c2, t):
    return c1 + (c2 - c1) * t[..., None]


def wrap(deg):
    """把角度差折到 -180..180。"""
    return (deg + 180.0) % 360.0 - 180.0


def waves(az, parts):
    """方位角上的周期起伏。频率都是整数，所以绕一圈正好接上。"""
    rad = np.radians(az)
    total = np.zeros_like(az)
    for freq, amp, phase in parts:
        total += amp * np.sin(freq * rad + phase)
    return total


def sky(az, el):
    """没有景物时的天空颜色。el 可以取负值的镜像，供水面倒影用。"""
    glow = np.exp(-(wrap(az - GLOW_AZ) / 70.0) ** 2)
    zenith = np.array([9.0, 14.0, 40.0])
    high = np.array([24.0, 32.0, 78.0])
    low = np.array([78.0, 66.0, 118.0])
    horizon = mix(np.array([112.0, 92.0, 128.0]), np.array([244.0, 158.0, 112.0]), glow)
    color = mix(np.broadcast_to(zenith, az.shape + (3,)), high, 1 - smooth(30, 80, el))
    color = mix(color, low, 1 - smooth(8, 34, el))
    color = color + (horizon - color) * (1 - smooth(0.0, 13.0, el))[..., None]
    # 云：贴着地平线的几条横纹
    band = smooth(4, 8, el) * (1 - smooth(15, 24, el))
    layers = np.sin(el * 1.05 + 1.2 * waves(az, [(2, 1.0, 0.7), (3, 0.6, 2.9)]))
    patches = waves(az, [(3, 0.5, 0.4), (7, 0.35, 1.9), (13, 0.25, 4.1), (29, 0.12, 2.2)])
    cloud = band * smooth(0.5, 0.95, layers) * smooth(-0.1, 0.5, patches) * 0.62
    cloud_color = mix(np.array([70.0, 62.0, 104.0]), np.array([226.0, 134.0, 118.0]), glow)
    return color + (cloud_color - color) * cloud[..., None], cloud


def stars(direction, el, cloud):
    """把方向切成小格，按格子的编号决定有没有星。和面无关，所以不会在接缝处断开。"""
    grid = 150.0
    cell = np.floor(direction * grid).astype(np.int64)
    key = (cell[..., 0] * 73856093) ^ (cell[..., 1] * 19349663) ^ (cell[..., 2] * 83492791)
    key = (key ^ (key >> 13)) * 1274126177
    rnd = ((key ^ (key >> 16)) & 0xFFFF) / 65535.0
    inside = direction * grid - cell - 0.5
    dist = np.sqrt((inside ** 2).sum(-1))
    lit = (rnd > 0.985) & (dist < 0.22 + 0.25 * (rnd - 0.985) / 0.015)
    strength = np.where(lit, 0.55 + 0.45 * (rnd - 0.985) / 0.015, 0.0)
    return strength * smooth(6, 20, el) * (1 - cloud)


def moon(direction):
    az, el = np.radians(MOON_AZ), np.radians(MOON_EL)
    center = np.array([np.sin(az) * np.cos(el), -np.sin(el), np.cos(az) * np.cos(el)])
    angle = np.degrees(np.arccos(np.clip((direction * center).sum(-1), -1, 1)))
    disc = 1 - smooth(MOON_R - 0.25, MOON_R + 0.25, angle)
    halo = np.exp(-(angle / 9.0) ** 1.3) * 0.35
    return disc, halo


TOWER_SCALE = 1.35


def tower(az, el):
    """对岸的小岛和灯塔。返回 (颜色, 盖住多少)。下面的尺寸按 TOWER_SCALE 放大。"""
    az, el = az / TOWER_SCALE, el / TOWER_SCALE
    color = np.zeros(az.shape + (3,))
    cover = np.zeros(az.shape)
    lit_side = smooth(-1.0, 1.6, az)  # 月亮在右边，右半边亮一些

    def paint(mask, rgb):
        nonlocal color, cover
        color[mask] = rgb[mask] if isinstance(rgb, np.ndarray) and rgb.shape == color.shape else rgb
        cover[mask] = 1.0

    # 小岛
    edge = np.clip(1 - (az / 11.0) ** 2, 0, None) ** 0.5
    islet = (np.abs(az) < 11.0) & (el < 1.7 * edge + 0.25 * np.sin(np.radians(az) * 67)) & (el > -0.9 * edge)
    paint(islet, np.array([24.0, 26.0, 46.0]))
    # 塔身：下宽上窄
    body_t = (el - 1.2) / 11.8
    half = 2.3 - 0.9 * body_t
    body = (el > 1.2) & (el <= 13.0) & (np.abs(az) < half)
    stone = mix(np.broadcast_to(np.array([34.0, 34.0, 60.0]), color.shape), np.array([72.0, 70.0, 104.0]), lit_side)
    paint(body, stone)
    for mid in (5.0, 9.0):
        paint(body & (np.abs(el - mid) < 0.22), np.array([22.0, 22.0, 42.0]))
    paint(body & (np.abs(az) < 0.28) & (np.abs(el - 7.0) < 0.45), np.array([255.0, 206.0, 120.0]))
    # 走廊、灯室、塔顶
    paint((el > 13.0) & (el <= 13.6) & (np.abs(az) < 2.1), np.array([20.0, 20.0, 38.0]))
    lamp = (el > 13.6) & (el <= 16.0) & (np.abs(az) < 1.35)
    paint(lamp, np.array([255.0, 222.0, 140.0]))
    paint(lamp & ((np.abs(np.abs(az) - 0.45) < 0.07) | (np.abs(np.abs(az) - 1.3) < 0.08)), np.array([40.0, 34.0, 44.0]))
    roof_half = 1.75 * (1 - (el - 16.0) / 2.2)
    paint((el > 16.0) & (el <= 18.2) & (np.abs(az) < roof_half), np.array([28.0, 26.0, 48.0]))
    paint((el > 18.2) & (el <= 19.0) & (np.abs(az) < 0.09), np.array([28.0, 26.0, 48.0]))
    return color, cover


def lamp_light(az, el):
    """灯室周围的光晕，和向两边扫出去的两道光。"""
    dist = np.sqrt(az ** 2 + (el - LAMP_EL) ** 2)
    halo = np.exp(-(dist / 4.6) ** 1.5) * 0.6
    spread = 0.45 + np.abs(az) * 0.085
    beam = np.exp(-((el - LAMP_EL) / spread) ** 2) * np.exp(-np.abs(az) / 36.0) * 0.3 * smooth(1.2, 4.0, np.abs(az))
    return np.clip(halo + beam, 0, 1)


def pines(az, el):
    """身后的岸和松林。越靠两边树越高，把正面的灯塔框在中间。"""
    back = wrap(az - 180.0)
    # 岸在两头斜着没进水里，不是一堵直上直下的墙
    ground = 1.0 + waves(az, [(4, 0.5, 1.0), (9, 0.3, 2.6)]) - 75.0 * smooth(SHORE_HALF - 24, SHORE_HALF + 6, np.abs(back)) ** 1.6
    cover = el < ground
    count = 58
    for i in range(count):
        frac = (i + 0.5) / count
        center = -SHORE_HALF + 2 * SHORE_HALF * frac + 1.3 * np.sin(i * 12.9898)
        side = abs(center) / SHORE_HALF
        if side > 0.8:
            continue  # 斜坡上不长树
        height = 4.5 + 26.0 * (side / 0.8) ** 1.7 + 5.0 * (0.5 + 0.5 * np.sin(i * 78.233)) * (0.4 + side)
        half = height * 0.17
        near = np.abs(back - center) < half
        if not near.any():
            continue
        t = (el - ground) / height
        saw = (t * 9.0) % 1.0
        width = half * (1 - t) * (0.62 + 0.38 * (1 - saw))
        tree = near & (t >= 0) & (t < 1) & (np.abs(back - center) < np.maximum(width, 0.12 * (t < 0.12)))
        cover |= tree
    return cover


def scene(direction):
    """direction: (..., 3) 的单位向量。-y 是上，+z 是第 0 面的正中。"""
    x, y, z = direction[..., 0], direction[..., 1], direction[..., 2]
    el = np.degrees(np.arcsin(np.clip(-y, -1, 1)))
    az = np.degrees(np.arctan2(x, z))
    above = el >= 0
    mirror = np.abs(el)

    color, cloud = sky(az, mirror)
    star = stars(direction, el, cloud) * above
    color += star[..., None] * np.array([235.0, 235.0, 255.0]) * 0.9
    disc, halo = moon(np.stack([x, -np.abs(y), z], -1))
    color += halo[..., None] * np.array([120.0, 118.0, 96.0])
    color = mix(color, np.array([255.0, 242.0, 208.0]), disc * above)  # 水里不画月亮的圆盘，只拖一道光

    # 远山和近一层的林线（也会倒映在水里）
    far = 4.2 + waves(az, [(2, 1.1, 0.3), (5, 0.9, 2.0), (11, 0.5, 4.4), (23, 0.25, 1.1)])
    near = 2.3 + waves(az, [(3, 0.5, 1.7), (8, 0.45, 0.2), (17, 0.3, 3.3)]) + 0.35 * np.abs(((az * 2.2) % 1.0) - 0.5)
    glow = np.exp(-(wrap(az - GLOW_AZ) / 70.0) ** 2)
    color = mix(color, mix(np.broadcast_to(np.array([58.0, 56.0, 96.0]), color.shape), np.array([98.0, 70.0, 104.0]), glow), (mirror < far).astype(float))
    color = mix(color, np.array([30.0, 34.0, 64.0]), (mirror < near).astype(float))

    # 灯塔和光
    tower_color, tower_cover = tower(az, mirror)
    light = lamp_light(az, mirror)
    color += light[..., None] * np.array([255.0, 186.0, 92.0]) * (1 - tower_cover[..., None] * 0.6)
    color = mix(color, tower_color, tower_cover)

    # 水面：把上面的景镜像下来，压暗，加横向的波纹；月亮和灯各拖一道光
    depth = smooth(0.0, 40.0, -el)
    water = color * (0.50 - 0.22 * depth)[..., None] + np.array([8.0, 14.0, 34.0]) * (0.55 + 0.25 * depth)[..., None]
    row = 1.0 / np.maximum(np.tan(np.radians(np.maximum(-el, 0.05))), 1e-3)
    ripple = np.sin(row * 2.6 + 0.8 * np.sin(np.radians(az) * 3 + 1.0))
    water *= (1 + 0.06 * ripple * (1 - depth))[..., None]
    jitter = 0.9 * np.sin(row * 3.7)
    moon_path = np.exp(-((wrap(az - MOON_AZ) + jitter) / 2.4) ** 2) * (1 - smooth(10.0, 26.0, -el)) * (0.55 + 0.45 * (ripple > 0.2))
    water += np.clip(moon_path, 0, 1)[..., None] * np.array([150.0, 142.0, 118.0]) * 0.55
    lamp_path = np.exp(-((az + jitter * 0.6) / 1.7) ** 2) * (1 - smooth(11.0, 22.0, -el)) * (0.5 + 0.5 * (ripple > 0.0))
    water += np.clip(lamp_path, 0, 1)[..., None] * np.array([255.0, 176.0, 84.0]) * 0.7
    color = np.where(above[..., None], color, water)
    # 脚下：再往下看是自己站的岸
    bank = smooth(-48.0, -62.0, el)
    color = mix(color, np.array([9.0, 12.0, 24.0]), bank)

    # 身后的岸和松林压在最上面
    color = mix(color, np.array([8.0, 11.0, 23.0]), pines(az, el).astype(float))
    return np.clip(color, 0, 255)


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


def render_faces(size=FACE, oversample=2):
    faces = []
    for index in range(6):
        big = scene(face_directions(index, size * oversample))
        image = Image.fromarray(big.astype(np.uint8), "RGB").resize((size, size), Image.LANCZOS)
        faces.append(image)
    return faces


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
    """原版只画这张图上面的 1024×176（按 256×44 缩放），下面留空。"""
    image = Image.new("RGBA", (1024, 256), (0, 0, 0, 0))
    gold_top, gold_bottom, edge = (255, 240, 186), (236, 168, 72), (22, 18, 40)
    han = ImageFont.truetype(FONT_BLACK, 138, index=SC_INDEX)
    latin = ImageFont.truetype(FONT_BOLD, 84, index=SC_INDEX)
    han_width = text_width("长明", han, 10)
    latin_width = text_width("EVERLIT", latin, 14)
    gap = 54
    start = (1024 - han_width - gap - latin_width) / 2
    end = outlined_text(image, (start, -22), "长明", han, gold_top, gold_bottom, edge, 6, 10)
    latin_x = end + gap
    outlined_text(image, (latin_x, 12), "EVERLIT", latin, gold_top, gold_bottom, edge, 5, 14)
    pen = ImageDraw.Draw(image)
    rule_y = 140
    pen.rectangle([latin_x + 6, rule_y - 1, latin_x + latin_width - 6, rule_y + 1], fill=(236, 168, 72, 255))
    for cx in (latin_x + 6, latin_x + latin_width / 2, latin_x + latin_width - 6):
        diamond(pen, cx, rule_y, 7, (22, 18, 40, 255))
        diamond(pen, cx, rule_y, 5, (255, 226, 150, 255))
    return image


def render_edition():
    """原版只画这张图上面的 512×56（按 128×14 缩放）。"""
    image = Image.new("RGBA", (512, 64), (0, 0, 0, 0))
    font = ImageFont.truetype(FONT_BOLD, 33, index=SC_INDEX)
    text = "点灯人，该生火了"
    width = text_width(text, font, 6)
    start = (512 - width) / 2
    outlined_text(image, (start, -3), text, font, (255, 246, 214), (250, 214, 150), (22, 18, 40), 3, 6)
    pen = ImageDraw.Draw(image)
    for cx in (start - 26, start + width + 26):
        pen.rectangle([cx - 16, 23, cx + 16, 24], fill=(236, 168, 72, 255))
        diamond(pen, cx, 23.5, 5, (255, 226, 150, 255))
    return image


def preview(faces, logo, edition, path):
    """四个侧面横着拼起来，上面叠标题，大致就是主菜单转一圈看到的样子。"""
    size = faces[0].size[0]
    strip = Image.new("RGB", (size * 4, size))
    for slot, index in enumerate((3, 0, 1, 2)):
        strip.paste(faces[index], (slot * size, 0))
    sheet = Image.new("RGB", (size * 4, size * 2 + 8), (0, 0, 0))
    sheet.paste(strip, (0, 0))
    sheet.paste(faces[4], (size, size + 8))
    sheet.paste(faces[5], (size * 2, size + 8))
    front = faces[0].resize((size, size)).convert("RGBA")
    scale = size / 1024 * 1.9
    small_logo = logo.crop((0, 0, 1024, 176)).resize((int(1024 * scale / 2), int(176 * scale / 2)), Image.LANCZOS)
    small_edition = edition.crop((0, 0, 512, 56)).resize((int(512 * scale / 2), int(56 * scale / 2)), Image.LANCZOS)
    front.alpha_composite(small_logo, ((size - small_logo.size[0]) // 2, int(size * 0.08)))
    front.alpha_composite(small_edition, ((size - small_edition.size[0]) // 2, int(size * 0.08) + small_logo.size[1] - 8))
    sheet.paste(front.convert("RGB"), (size * 3, size + 8))
    sheet.save(path)


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview")
    parser.add_argument("--titles-only", action="store_true", help="只重画标题和副标题，全景用已有的")
    args = parser.parse_args(argv)
    logo, edition = render_logo(), render_edition()
    (TITLE / "background").mkdir(parents=True, exist_ok=True)
    if args.titles_only:
        faces = [Image.open(TITLE / "background" / f"panorama_{index}.png").convert("RGB") for index in range(6)]
    else:
        faces = render_faces()
        for index, face in enumerate(faces):
            face.save(TITLE / "background" / f"panorama_{index}.png")
    logo.save(TITLE / "minecraft.png")
    edition.save(TITLE / "edition.png")
    if args.preview:
        preview(faces, logo, edition, args.preview)
    print(f"everlit_menu: 写了 6 张全景（{FACE}×{FACE}）、标题和副标题到 {TITLE.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
