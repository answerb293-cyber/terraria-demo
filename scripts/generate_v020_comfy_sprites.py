import json
import time
import urllib.parse
import urllib.request
from io import BytesIO
from pathlib import Path
from PIL import Image

COMFY_URL = "http://127.0.0.1:8188"
CKPT = "sd_xl_base_1.0_0.9vae.safetensors"
OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "sprites"
OUT_DIR.mkdir(parents=True, exist_ok=True)

BASE_STYLE = "16-bit pixel art retro game sprite, Terraria style, crisp clean pixels, vibrant colors, bold dark outline"
NEG_BASE = "blurry, photo, 3d render, watermark, text, frame, border, multiple views, character sheet, turnaround, grid, collage"

ASSETS = [
    {
        "file": "tile_ash.png",
        "kind": "tile",
        "size": (32, 32),
        "seed": 52001,
        "prompt": f"2D seamless game tile texture of dark volcanic underworld ash rock with tiny glowing embers, flat orthographic front view, {BASE_STYLE}",
    },
    {
        "file": "tile_hellstone.png",
        "kind": "tile",
        "size": (32, 32),
        "seed": 52002,
        "prompt": f"2D seamless game tile texture of dark underworld volcanic rock embedded with bright glowing molten orange-red hellstone lava ore veins, flat orthographic front view, {BASE_STYLE}",
    },
    {
        "file": "entity_guide.png",
        "kind": "entity",
        "size": (32, 48),
        "seed": 52003,
        "prompt": f"one single chibi 2D side-view fantasy pixel art village guide NPC standing facing right, green tunic, brown hair, friendly adventurer helper, isolated centered single character on solid pure white background #FFFFFF, no shadow, no floor, {BASE_STYLE}",
    },
    {
        "file": "entity_merchant.png",
        "kind": "entity",
        "size": (32, 48),
        "seed": 52004,
        "prompt": f"one single chibi 2D side-view fantasy pixel art old merchant NPC standing facing right, white beard, blue shopkeeper robe and hat, holding a tiny gold pouch, isolated centered single character on solid pure white background #FFFFFF, no shadow, no floor, {BASE_STYLE}",
    },
]


def req_json(path: str, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        f"{COMFY_URL}{path}",
        data=data,
        headers={"Content-Type": "application/json"} if data else {},
        method="POST" if data else "GET",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def wait_comfy():
    for _ in range(40):
        try:
            req_json("/system_stats")
            return True
        except Exception:
            time.sleep(1.5)
    return False


def download_image(filename: str, subfolder: str, img_type: str) -> Image.Image:
    qs = urllib.parse.urlencode({"filename": filename, "subfolder": subfolder, "type": img_type})
    with urllib.request.urlopen(f"{COMFY_URL}/view?{qs}", timeout=60) as resp:
        return Image.open(BytesIO(resp.read())).convert("RGBA")


def flood_bg(img: Image.Image, tol: int = 48) -> Image.Image:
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
        if not is_bg and r > 230 and g > 230 and b > 230:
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


def process_entity(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    img = flood_bg(img)
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    tw, th = size
    w, h = img.size
    scale = min(tw / max(1, w), th / max(1, h))
    nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
    resized = img.resize((nw, nh), Image.Resampling.NEAREST)
    out = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    out.paste(resized, ((tw - nw) // 2, th - nh), resized)
    return out


def main():
    if not wait_comfy():
        print("COMFY_UNAVAILABLE")
        return
    for i, item in enumerate(ASSETS, 1):
        print(f"[{i}/{len(ASSETS)}] 生成 {item['file']}...")
        wf = {
            "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": CKPT}},
            "2": {"class_type": "CLIPTextEncode", "inputs": {"text": item["prompt"], "clip": ["1", 1]}},
            "3": {"class_type": "CLIPTextEncode", "inputs": {"text": NEG_BASE, "clip": ["1", 1]}},
            "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 1}},
            "5": {
                "class_type": "KSampler",
                "inputs": {
                    "seed": item["seed"],
                    "steps": 18,
                    "cfg": 7.0,
                    "sampler_name": "euler",
                    "scheduler": "normal",
                    "denoise": 1.0,
                    "model": ["1", 0],
                    "positive": ["2", 0],
                    "negative": ["3", 0],
                    "latent_image": ["4", 0],
                },
            },
            "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
            "7": {"class_type": "SaveImage", "inputs": {"filename_prefix": f"terraria_v020_{i}", "images": ["6", 0]}},
        }
        res = req_json("/prompt", {"prompt": wf, "client_id": "terraria_v020"})
        pid = res["prompt_id"]
        out_info = None
        for _ in range(180):
            hist = req_json(f"/history/{pid}")
            if pid in hist and hist[pid].get("outputs"):
                for node_out in hist[pid]["outputs"].values():
                    if node_out.get("images"):
                        out_info = node_out["images"][0]
                        break
                if out_info:
                    break
            time.sleep(1.5)
        if not out_info:
            print(f"  超时跳过: {item['file']}")
            continue
        raw = download_image(out_info["filename"], out_info.get("subfolder", ""), out_info.get("type", "output"))
        if item["kind"] == "tile":
            final_img = raw.convert("RGB").resize(item["size"], Image.Resampling.NEAREST)
        else:
            final_img = process_entity(raw, item["size"])
        final_img.save(OUT_DIR / item["file"])
        print(f"  已保存: {OUT_DIR / item['file']}")
    print("V020_COMFY_DONE")


if __name__ == "__main__":
    main()
