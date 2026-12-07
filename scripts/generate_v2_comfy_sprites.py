import json
import time
import urllib.parse
import urllib.request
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
        "file": "tile_ebonstone.png",
        "kind": "tile",
        "size": (32, 32),
        "seed": 41001,
        "prompt": f"2D seamless game tile texture of dark purple-black corrupted ebonstone cave rock with subtle cracks, flat orthographic front view, {BASE_STYLE}",
    },
    {
        "file": "tile_demonite_ore.png",
        "kind": "tile",
        "size": (32, 32),
        "seed": 41002,
        "prompt": f"2D seamless game tile texture of dark purple-black ebonstone rock embedded with glowing bright violet demonite ore crystals, flat orthographic front view, {BASE_STYLE}",
    },
    {
        "file": "entity_eater.png",
        "kind": "entity",
        "size": (32, 32),
        "seed": 41003,
        "prompt": f"single flying dark purple corruption demon monster facing right with glowing green eyes and small tentacles, isolated centered single creature on solid pure white background #FFFFFF, no shadow, no floor, {BASE_STYLE}",
    },
    {
        "file": "entity_worm_head.png",
        "kind": "entity",
        "size": (48, 48),
        "seed": 41004,
        "prompt": f"single giant dark purple armored monster worm head facing right with sharp silver mandibles jaws and glowing bright green eyes, isolated centered single icon on solid pure white background #FFFFFF, no shadow, no frame, {BASE_STYLE}",
    },
    {
        "file": "entity_worm_body.png",
        "kind": "entity",
        "size": (40, 40),
        "seed": 41005,
        "prompt": f"single round dark purple armored monster worm body segment orb with glowing violet scales and small spikes, isolated centered single round icon on solid pure white background #FFFFFF, no shadow, no frame, {BASE_STYLE}",
    },
    {
        "file": "entity_player.png",
        "kind": "entity",
        "size": (32, 48),
        "seed": 41006,
        "prompt": f"one single chibi 2D side-view fantasy pixel art adventurer hero standing facing right, chunky proportions, blue tunic, brown hair, sturdy brown boots, isolated centered single character on solid pure white background #FFFFFF, no shadow, no floor, {BASE_STYLE}",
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


def download_image(filename: str, subfolder: str, img_type: str) -> Image.Image:
    qs = urllib.parse.urlencode({"filename": filename, "subfolder": subfolder, "type": img_type})
    with urllib.request.urlopen(f"{COMFY_URL}/view?{qs}", timeout=60) as resp:
        from io import BytesIO
        return Image.open(BytesIO(resp.read())).convert("RGBA")


def remove_white_bg_flood(img: Image.Image, threshold: int = 42) -> Image.Image:
    w, h = img.size
    px = img.load()
    visited = bytearray(w * h)
    stack = []
    for x in range(w):
        stack.append((x, 0))
        stack.append((x, h - 1))
    for y in range(h):
        stack.append((0, y))
        stack.append((w - 1, y))
    while stack:
        x, y = stack.pop()
        idx = y * w + x
        if visited[idx]:
            continue
        r, g, b, a = px[x, y]
        if a == 0 or (255 - r <= threshold and 255 - g <= threshold and 255 - b <= threshold):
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
    img = remove_white_bg_flood(img)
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


def make_corrupt_grass_from_ebonstone():
    base = Image.open(OUT_DIR / "tile_ebonstone.png").convert("RGBA").resize((32, 32), Image.Resampling.NEAREST)
    px = base.load()
    purples = [(126, 62, 186, 255), (147, 82, 212, 255), (98, 44, 152, 255)]
    for x in range(32):
        depth = 6 + ((x * 5 + 2) % 4)
        for y in range(depth):
            if y == 0:
                px[x, y] = (178, 118, 240, 255)
            elif y == depth - 1:
                px[x, y] = (72, 30, 112, 255)
            else:
                px[x, y] = purples[(x + y) % 3]
    base.save(OUT_DIR / "tile_corrupt_grass.png")
    print("已基于 ComfyUI 黑檀石合成无缝腐化草地: tile_corrupt_grass.png")


def main():
    for i, item in enumerate(ASSETS, 1):
        print(f"[{i}/{len(ASSETS)}] 开始生成 {item['file']}...")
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
            "7": {"class_type": "SaveImage", "inputs": {"filename_prefix": f"terraria_v2_{i}", "images": ["6", 0]}},
        }
        res = req_json("/prompt", {"prompt": wf, "client_id": "terraria_v2"})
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

    if (OUT_DIR / "tile_ebonstone.png").exists():
        make_corrupt_grass_from_ebonstone()
    print("V2_COMFY_DONE")


if __name__ == "__main__":
    main()
