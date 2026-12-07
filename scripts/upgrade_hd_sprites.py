from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter

RAW_DIR = Path(r"D:\AI\ComfyUI\output")
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "sprites"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def hd_tile(raw_name: str, out_name: str, colors: int = 24):
    src = RAW_DIR / raw_name
    if not src.exists():
        return
    img = Image.open(src).convert("RGB")
    w, h = img.size
    # Center crop 82% to drop any edge vignette
    margin = int(w * 0.09)
    img = img.crop((margin, margin, w - margin, h - margin))
    img = img.resize((32, 32), Image.Resampling.LANCZOS)
    img = img.filter(ImageFilter.UnsharpMask(radius=1.0, percent=135, threshold=2))
    img = ImageEnhance.Contrast(img).enhance(1.1)
    img = img.quantize(colors=colors, method=Image.Quantize.MEDIANCUT).convert("RGBA")
    img.save(OUT_DIR / out_name)
    print(f"HD tile: {out_name}")


def flood_bg(img: Image.Image, tol: int = 46) -> Image.Image:
    img = img.convert("RGBA")
    w, h = img.size
    px = img.load()
    samples = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    bg_colors = [(r, g, b) for (r, g, b, a) in samples if a > 0]
    if not bg_colors:
        bg_colors = [(255, 255, 255), (205, 205, 205)]
    visited = bytearray(w * h)
    stack = (
        [(x, 0) for x in range(w)]
        + [(x, h - 1) for x in range(w)]
        + [(0, y) for y in range(h)]
        + [(w - 1, y) for y in range(h)]
    )
    while stack:
        x, y = stack.pop()
        idx = y * w + x
        if visited[idx]:
            continue
        r, g, b, a = px[x, y]
        is_bg = (a == 0) or any(
            abs(r - br) <= tol and abs(g - bg) <= tol and abs(b - bb) <= tol
            for (br, bg, bb) in bg_colors
        )
        if not is_bg and r > 232 and g > 232 and b > 232:
            is_bg = True
        if is_bg:
            visited[idx] = 1
            px[x, y] = (0, 0, 0, 0)
            if x > 0:
                stack.append((x - 1, y))
            if x + 1 < w:
                stack.append((x + 1, y))
            if y > 0:
                stack.append((x, y - 1))
            if y + 1 < h:
                stack.append((x, y + 1))
    return img


def hd_entity(
    raw_name: str,
    out_name: str,
    target_size: tuple[int, int],
    crop_frac: tuple[float, float, float, float] | None = None,
    flip_x: bool = False,
    anchor_bottom: bool = False,
    circle_mask: bool = False,
    tol: int = 48,
):
    src = RAW_DIR / raw_name
    if not src.exists():
        return
    img = Image.open(src).convert("RGBA")
    if crop_frac:
        w, h = img.size
        img = img.crop(
            (int(w * crop_frac[0]), int(h * crop_frac[1]), int(w * crop_frac[2]), int(h * crop_frac[3]))
        )
    img = flood_bg(img, tol=tol)
    if flip_x:
        img = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    tw, th = target_size
    w, h = img.size
    scale = min(tw / max(1, w), th / max(1, h))
    nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
    # Crisp alpha threshold to avoid fuzzy grey halos
    rpx = resized.load()
    for y in range(nh):
        for x in range(nw):
            r, g, b, a = rpx[x, y]
            if a < 110:
                rpx[x, y] = (0, 0, 0, 0)
            else:
                rpx[x, y] = (r, g, b, 255)
    out = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    oy = (th - nh) if anchor_bottom else ((th - nh) // 2)
    out.paste(resized, ((tw - nw) // 2, oy), resized)
    if circle_mask:
        opx = out.load()
        cx, cy = tw / 2, th / 2
        rad = min(tw, th) * 0.49
        for y in range(th):
            for x in range(tw):
                if (x - cx) ** 2 + (y - cy) ** 2 > rad * rad:
                    opx[x, y] = (0, 0, 0, 0)
    out.save(OUT_DIR / out_name)
    print(f"HD entity: {out_name} ({tw}x{th})")


def make_grass_cap(base_file: str, out_file: str, top_c, mid_cs, edge_c):
    img = Image.open(OUT_DIR / base_file).convert("RGBA").resize((32, 32), Image.Resampling.NEAREST)
    px = img.load()
    for x in range(32):
        depth = 6 + ((x * 7 + 3) % 4)
        for y in range(depth):
            if y == 0:
                px[x, y] = top_c
            elif y == depth - 1:
                px[x, y] = edge_c
            else:
                px[x, y] = mid_cs[(x + y) % len(mid_cs)]
    img.save(OUT_DIR / out_file)
    print(f"HD cap tile: {out_file}")


def main():
    # 1. All terrain tiles -> crisp 32x32 LANCZOS + sharpened + quantized
    hd_tile("comfy_terraria_tile_dirt_00001_.png", "tile_dirt.png", 20)
    hd_tile("comfy_terraria_tile_stone_00001_.png", "tile_stone.png", 20)
    hd_tile("comfy_terraria_tile_wood_00001_.png", "tile_wood.png", 20)
    hd_tile("comfy_terraria_tile_copper_ore_00001_.png", "tile_copper_ore.png", 24)
    hd_tile("comfy_terraria_tile_iron_ore_00001_.png", "tile_iron_ore.png", 24)
    hd_tile("terraria_v2_1_00001_.png", "tile_ebonstone.png", 20)
    hd_tile("terraria_v2_2_00001_.png", "tile_demonite_ore.png", 24)
    hd_tile("terraria_v020_1_00001_.png", "tile_ash.png", 20)
    hd_tile("terraria_v020_2_00001_.png", "tile_hellstone.png", 24)

    make_grass_cap(
        "tile_dirt.png",
        "tile_grass.png",
        (126, 220, 88, 255),
        [(78, 174, 56, 255), (98, 198, 70, 255), (64, 148, 46, 255)],
        (46, 110, 34, 255),
    )
    make_grass_cap(
        "tile_ebonstone.png",
        "tile_corrupt_grass.png",
        (182, 122, 245, 255),
        [(128, 64, 190, 255), (150, 86, 216, 255), (98, 44, 152, 255)],
        (68, 28, 108, 255),
    )

    # 2. All entity sprites -> 2x HD crisp cutouts
    hd_entity("terraria_v2_6_00001_.png", "entity_player.png", (64, 96), crop_frac=(0.50, 0.25, 1.0, 1.0), anchor_bottom=True, tol=52)
    hd_entity("comfy_terraria_entity_slime_00001_.png", "entity_slime.png", (64, 48), anchor_bottom=True)
    hd_entity("comfy_terraria_entity_zombie_00001_.png", "entity_zombie.png", (64, 96), crop_frac=(0.0, 0.0, 0.62, 1.0), anchor_bottom=True)
    hd_entity("comfy_terraria_entity_boss_p1_00001_.png", "entity_boss_p1.png", (128, 128))
    hd_entity("comfy_terraria_entity_boss_p2_00001_.png", "entity_boss_p2.png", (128, 128), circle_mask=True)
    hd_entity("comfy_terraria_entity_eye_minion_00001_.png", "entity_eye_minion.png", (48, 48))
    hd_entity("terraria_v2_3_00001_.png", "entity_eater.png", (64, 64))
    hd_entity("terraria_v2_4_00001_.png", "entity_worm_head.png", (96, 96), flip_x=True, tol=50)
    hd_entity("terraria_v2_5_00001_.png", "entity_worm_body.png", (80, 80), tol=56)
    hd_entity("terraria_v020_3_00001_.png", "entity_guide.png", (64, 96), crop_frac=(0.28, 0.30, 0.72, 1.0), anchor_bottom=True, tol=50)
    hd_entity("terraria_v020_4_00001_.png", "entity_merchant.png", (64, 96), crop_frac=(0.14, 0.22, 0.64, 1.0), anchor_bottom=True, tol=50)
    print("ALL_22_HD_SPRITES_UPGRADED")


if __name__ == "__main__":
    main()
