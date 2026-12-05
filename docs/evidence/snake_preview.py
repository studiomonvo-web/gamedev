"""Renders Snake Snack's arena with the same cover-crop math as art.ts drawField()."""

from PIL import Image, ImageDraw

ARENA = (58, 86, 58 + 1164, 86 + 574)
OUT = "docs/evidence/snake-arena-preview.png"


def cover_crop(sw: int, sh: int, aw: float, ah: float, zoom: float = 1.0):
    aspect = aw / ah
    cw, ch = float(sw), float(sh)
    if sw / sh > aspect:
        cw = sh * aspect
    else:
        ch = sw / aspect
    cw /= zoom
    ch /= zoom
    return int((sw - cw) / 2), int((sh - ch) / 2), int(cw), int(ch)


def main() -> None:
    turf = Image.open("public/assets/grounds/grass_mown.png").convert("RGB")
    scene = Image.new("RGB", (1280, 720), (36, 26, 77))

    ax, ay, ax2, ay2 = ARENA
    aw, ah = ax2 - ax - 1, ay2 - ay - 1
    box = cover_crop(turf.width, turf.height, aw, ah)
    patch = turf.crop((box[0], box[1], box[0] + box[2], box[1] + box[3])).resize((aw, ah), Image.LANCZOS)
    # shade: 0.05 rgba(12,6,32)
    shade = Image.new("RGBA", patch.size, (12, 6, 32, int(0.05 * 255)))
    patch = Image.alpha_composite(patch.convert("RGBA"), shade).convert("RGB")
    scene.paste(patch, (ax, ay + 1))

    draw = ImageDraw.Draw(scene)
    draw.rounded_rectangle(ARENA, radius=16, outline=(26, 16, 56), width=3)

    # Snake grid: same sizing as SnakeGame.reset().
    cell = max(16, min(24, (aw) // 48))
    cols = (aw - 24) // cell
    rows = (ah - 24) // cell
    ox = ax + (aw - cols * cell) / 2
    oy = ay + (ah - rows * cell) / 2
    colors = [(232, 76, 76), (61, 125, 255), (54, 196, 106), (255, 192, 46)]
    paths = [
        [(3 + i, rows // 2) for i in range(9)],
        [(cols - 4 - i, rows // 2) for i in range(9)],
        [(cols // 2, 3 + i) for i in range(9)],
        [(cols // 2, rows - 4 - i) for i in range(9)],
    ]
    for pi, path in enumerate(paths):
        for k, (gx, gy) in enumerate(path):
            cx = ox + (gx + 0.5) * cell
            cy = oy + (gy + 0.5) * cell
            draw.rounded_rectangle(
                [cx - cell / 2 + 1, cy - cell / 2 + 1, cx + cell / 2 - 1, cy + cell / 2 - 1],
                radius=6 if k == 0 else 5,
                fill=colors[pi],
            )

    star = Image.open("public/assets/props/stargold.png").convert("RGBA")
    size = int(cell * 0.86)
    star_s = star.resize((size, size), Image.LANCZOS)
    for gx, gy in [(8, 6), (cols - 9, 6), (8, rows - 7), (cols - 9, rows - 7), (cols // 2, rows // 2)]:
        cx = int(ox + (gx + 0.5) * cell - size / 2)
        cy = int(oy + (gy + 0.5) * cell - size / 2)
        scene.paste(star_s, (cx, cy), star_s)

    scene.save(OUT)
    print("wrote", OUT, scene.size)


if __name__ == "__main__":
    main()
