#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""通过本机 ComfyUI 生成 Terraria Demo 的像素贴图。

用法:
    D:\\AI\\venv312\\Scripts\\python.exe scripts\\generate_comfy_sprites.py
    D:\\AI\\venv312\\Scripts\\python.exe scripts\\generate_comfy_sprites.py --force

依赖: Python 3 + Pillow (PIL.Image)，ComfyUI 运行在 http://127.0.0.1:8188。
"""

import json
import sys
import time
import urllib.request
from pathlib import Path

from PIL import Image


BASE_URL = "http://127.0.0.1:8188"
CHECKPOINT = "sd_xl_base_1.0_0.9vae.safetensors"
PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUTPUT_DIR = PROJECT_ROOT / "public" / "sprites"

PIXEL_STYLE = (
    "Terraria 16-bit pixel art style, crisp pixels, vibrant retro game sprite, "
    "sharp clean pixel edges, high saturation, handcrafted game asset"
)
ENTITY_RULES = (
    "isolated centered single sprite on solid pure white background #FFFFFF, "
    "no shadow, no floor, no background scenery, no text, no watermark"
)
NEGATIVE_PROMPT = (
    "blurry, low resolution, smooth gradients, photorealistic, 3d render, "
    "depth of field, perspective, isometric, border, frame, signature, "
    "text, watermark, ui, multiple sprites, duplicate, cropped, out of frame"
)

TILES = [
    {
        "filename": "tile_grass.png",
        "prompt": (
            "2D side-view pixel art game tile of lush green grass top edge over "
            "rich brown soil dirt block, flat orthographic front view, seamless "
            "horizontal texture, Terraria style"
        ),
    },
    {
        "filename": "tile_dirt.png",
        "prompt": (
            "2D pixel art seamless tile texture of rich earthy brown soil dirt "
            "with tiny pebbles, flat orthographic game tile, Terraria style"
        ),
    },
    {
        "filename": "tile_stone.png",
        "prompt": (
            "2D pixel art seamless tile texture of rugged grey underground cave "
            "stone rock with subtle cracks, flat orthographic game tile, Terraria style"
        ),
    },
    {
        "filename": "tile_wood.png",
        "prompt": (
            "2D pixel art seamless tile texture of warm wooden planks timber "
            "blocks, flat orthographic game tile, Terraria style"
        ),
    },
    {
        "filename": "tile_copper_ore.png",
        "prompt": (
            "2D pixel art seamless tile texture of grey underground stone "
            "embedded with glowing orange bronze copper ore veins, flat "
            "orthographic game tile, Terraria style"
        ),
    },
    {
        "filename": "tile_iron_ore.png",
        "prompt": (
            "2D pixel art seamless tile texture of dark grey underground stone "
            "embedded with shiny silver metallic iron ore chunks, flat "
            "orthographic game tile, Terraria style"
        ),
    },
]

ENTITIES = [
    {
        "filename": "entity_player.png",
        "width": 32,
        "height": 48,
        "prompt": (
            "16-bit pixel art side-view retro RPG adventurer hero standing facing "
            "right, blue tunic, brown hair, pixel boots, Terraria style, isolated "
            "centered single sprite on solid pure white background"
        ),
    },
    {
        "filename": "entity_slime.png",
        "width": 32,
        "height": 24,
        "prompt": (
            "16-bit pixel art cute translucent emerald green jelly slime monster "
            "with tiny glossy highlight, Terraria style, isolated centered single "
            "sprite on solid pure white background"
        ),
    },
    {
        "filename": "entity_zombie.png",
        "width": 32,
        "height": 48,
        "prompt": (
            "16-bit pixel art side-view pixel zombie monster walking facing right, "
            "green skin, torn blue shirt, Terraria style, isolated centered single "
            "sprite on solid pure white background"
        ),
    },
    {
        "filename": "entity_boss_p1.png",
        "width": 64,
        "height": 64,
        "prompt": (
            "16-bit pixel art giant floating monstrous eyeball boss facing right, "
            "white sclera with red veins, crimson iris, trailing fleshy tentacles "
            "on left, Terraria Eye of Cthulhu style, isolated centered single "
            "sprite on solid pure white background"
        ),
    },
    {
        "filename": "entity_boss_p2.png",
        "width": 64,
        "height": 64,
        "prompt": (
            "16-bit pixel art enraged monstrous floating eyeball boss facing right "
            "with giant gaping toothy jagged mouth and fangs open to the right, "
            "glowing crimson aura, Terraria Eye of Cthulhu phase 2 style, isolated "
            "centered single sprite on solid pure white background"
        ),
    },
    {
        "filename": "entity_eye_minion.png",
        "width": 24,
        "height": 24,
        "prompt": (
            "16-bit pixel art small flying demon eyeball minion facing right with "
            "red iris and tiny tendrils, Terraria style, isolated centered single "
            "sprite on solid pure white background"
        ),
    },
]


def request_json(path, payload=None, timeout=30):
    """向 ComfyUI 发送 GET/POST 请求并解析 JSON。"""
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(
        BASE_URL + path,
        data=data,
        headers=headers,
        method="POST" if data is not None else "GET",
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        body = response.read()
    if not body:
        return {}
    return json.loads(body.decode("utf-8"))


def wait_for_server(timeout_seconds=60):
    """等待 /system_stats 返回 200，最长 60 秒。"""
    print("正在连接 ComfyUI: " + BASE_URL)
    start = time.monotonic()
    last_notice = -999.0
    last_error = None
    while time.monotonic() - start < timeout_seconds:
        try:
            with urllib.request.urlopen(
                BASE_URL + "/system_stats", timeout=3
            ) as response:
                if response.status == 200:
                    print("ComfyUI 已就绪，开始生成像素素材。")
                    return
                last_error = "system_stats HTTP " + str(response.status)
        except OSError as error:
            last_error = str(error)
        elapsed = time.monotonic() - start
        if elapsed - last_notice >= 5:
            print(
                "等待 ComfyUI 启动中... "
                + str(int(elapsed))
                + "/"
                + str(int(timeout_seconds))
                + " 秒"
            )
            last_notice = elapsed
        time.sleep(1)
    raise TimeoutError(
        "ComfyUI 在 "
        + str(int(timeout_seconds))
        + " 秒内未就绪，最后一次错误: "
        + str(last_error)
    )


def build_workflow(asset, index):
    """构造 SDXL 文生图 API Workflow。"""
    is_entity = asset in ENTITIES
    positive = asset["prompt"] + ", " + PIXEL_STYLE
    if is_entity:
        positive += (
            ", centered composition, solid pure white background #FFFFFF, "
            "no shadow, no floor, no text, no watermark"
        )
        negative = (
            NEGATIVE_PROMPT
            + ", floor, ground shadow, scenery, background, extra limbs, deformed"
        )
    else:
        positive += (
            ", seamless tileable 2D game texture, perfectly flat frontal "
            "orthographic view, no perspective, no border, no shadow, no text, "
            "no watermark"
        )
        negative = (
            NEGATIVE_PROMPT
            + ", non-tileable seams, background object, scenery, drop shadow"
        )

    seed = (int(time.time() * 1000) + index * 104729) % 2147483647
    filename_prefix = "comfy_terraria_" + Path(asset["filename"]).stem
    return {
        "1": {
            "class_type": "CheckpointLoaderSimple",
            "inputs": {"ckpt_name": CHECKPOINT},
        },
        "2": {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": positive, "clip": ["1", 1]},
        },
        "3": {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": negative, "clip": ["1", 1]},
        },
        "4": {
            "class_type": "EmptyLatentImage",
            "inputs": {"width": 1024, "height": 1024, "batch_size": 1},
        },
        "5": {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed,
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
        "6": {
            "class_type": "VAEDecode",
            "inputs": {"samples": ["5", 0], "vae": ["1", 2]},
        },
        "7": {
            "class_type": "SaveImage",
            "inputs": {
                "filename_prefix": filename_prefix,
                "images": ["6", 0],
            },
        },
    }


def wait_for_image(prompt_id, timeout_seconds=300):
    """轮询 /history/<prompt_id>，返回第一张输出图的信息。"""
    encoded_id = urllib.request.quote(prompt_id, safe="")
    start = time.monotonic()
    last_notice = -999.0
    while time.monotonic() - start < timeout_seconds:
        history = request_json("/history/" + encoded_id)
        entry = history.get(prompt_id)
        if isinstance(entry, dict):
            status = entry.get("status")
            if isinstance(status, dict) and status.get("status_str") == "error":
                messages = status.get("messages")
                raise RuntimeError(
                    "ComfyUI 执行 " + prompt_id + " 失败: " + str(messages)
                )
            outputs = entry.get("outputs")
            if isinstance(outputs, dict):
                for node_output in outputs.values():
                    if not isinstance(node_output, dict):
                        continue
                    images = node_output.get("images")
                    if isinstance(images, list) and images:
                        image = images[0]
                        if isinstance(image, dict) and image.get("filename"):
                            return (
                                str(image["filename"]),
                                str(image.get("subfolder", "")),
                                str(image.get("type", "output")),
                            )
            if isinstance(status, dict) and status.get("completed") is True:
                raise RuntimeError("ComfyUI 任务完成但没有返回图片: " + prompt_id)
        elapsed = time.monotonic() - start
        if elapsed - last_notice >= 10:
            print(
                "  等待出图中... "
                + str(int(elapsed))
                + "/"
                + str(int(timeout_seconds))
                + " 秒"
            )
            last_notice = elapsed
        time.sleep(1)
    raise TimeoutError("等待 ComfyUI 出图超时: " + prompt_id)


def download_image(filename, subfolder, image_type):
    """从 /view 下载原图并转换为 RGBA PIL Image。"""
    query = "&".join(
        [
            "filename=" + urllib.request.quote(filename, safe=""),
            "subfolder=" + urllib.request.quote(subfolder, safe=""),
            "type=" + urllib.request.quote(image_type, safe=""),
        ]
    )
    url = BASE_URL + "/view?" + query
    temp_path = OUTPUT_DIR / (".download_" + str(int(time.time() * 1000)) + ".png")
    try:
        with urllib.request.urlopen(url, timeout=90) as response:
            temp_path.write_bytes(response.read())
        with Image.open(temp_path) as source:
            return source.convert("RGBA")
    finally:
        temp_path.unlink(missing_ok=True)


def process_tile(image, destination):
    """居中裁剪为正方形，最近邻缩放为 32x32 的不透明地形贴图。"""
    rgb = image.convert("RGB")
    width, height = rgb.size
    side = min(width, height)
    left = (width - side) // 2
    top = (height - side) // 2
    cropped = rgb.crop((left, top, left + side, top + side))
    result = cropped.resize((32, 32), Image.NEAREST)
    result.save(destination, "PNG")
    print("  已居中裁剪并缩放为 32x32 不透明地形贴图。")


def is_background(pixel, background, tolerance=38):
    """判断像素是否接近纯白背景。"""
    return (
        abs(pixel[0] - background[0]) <= tolerance
        and abs(pixel[1] - background[1]) <= tolerance
        and abs(pixel[2] - background[2]) <= tolerance
    )


def process_entity(image, destination, target_width, target_height):
    """边缘泛洪抠白底，裁剪外接框后等比居中缩放。"""
    rgba = image.convert("RGBA")
    width, height = rgba.size
    pixels = rgba.load()

    # 用四角像素估计背景色，避免把角色眼白误当作整张图背景。
    corners = [
        pixels[0, 0],
        pixels[width - 1, 0],
        pixels[0, height - 1],
        pixels[width - 1, height - 1],
    ]
    background = (
        sum(pixel[0] for pixel in corners) // 4,
        sum(pixel[1] for pixel in corners) // 4,
        sum(pixel[2] for pixel in corners) // 4,
    )

    visited = bytearray(width * height)
    stack = []

    def push_if_background(x, y):
        if x < 0 or y < 0 or x >= width or y >= height:
            return
        offset = y * width + x
        if visited[offset]:
            return
        if is_background(pixels[x, y], background):
            visited[offset] = 1
            stack.append((x, y))

    # 从四条边泛洪，只清除与边缘连通的白色背景。
    for x in range(width):
        push_if_background(x, 0)
        push_if_background(x, height - 1)
    for y in range(height):
        push_if_background(0, y)
        push_if_background(width - 1, y)

    while stack:
        x, y = stack.pop()
        pixels[x, y] = (255, 255, 255, 0)
        push_if_background(x - 1, y)
        push_if_background(x + 1, y)
        push_if_background(x, y - 1)
        push_if_background(x, y + 1)
        push_if_background(x - 1, y - 1)
        push_if_background(x + 1, y - 1)
        push_if_background(x - 1, y + 1)
        push_if_background(x + 1, y + 1)

    alpha_box = rgba.getchannel("A").getbbox()
    if alpha_box is None:
        raise RuntimeError("抠图后没有剩余不透明像素: " + str(destination.name))
    trimmed = rgba.crop(alpha_box)
    sprite_width, sprite_height = trimmed.size
    scale = min(target_width / sprite_width, target_height / sprite_height)
    scaled_width = max(1, round(sprite_width * scale))
    scaled_height = max(1, round(sprite_height * scale))
    scaled = trimmed.resize((scaled_width, scaled_height), Image.NEAREST)

    canvas = Image.new("RGBA", (target_width, target_height), (0, 0, 0, 0))
    canvas.alpha_composite(
        scaled,
        (
            (target_width - scaled_width) // 2,
            (target_height - scaled_height) // 2,
        ),
    )
    canvas.save(destination, "PNG")
    print(
        "  已抠白底、裁剪外接框并等比缩放至 "
        + str(target_width)
        + "x"
        + str(target_height)
        + "。"
    )


def generate_asset(asset, index):
    """提交单个素材并完成下载与后处理。"""
    destination = OUTPUT_DIR / asset["filename"]
    workflow = build_workflow(asset, index)
    response = request_json(
        "/prompt",
        {"prompt": workflow, "client_id": "terraria_comfy_sprites"},
        timeout=30,
    )
    prompt_id = response.get("prompt_id")
    if not prompt_id:
        raise RuntimeError("提交工作流失败，ComfyUI 返回: " + str(response))
    print("  已提交工作流，prompt_id=" + str(prompt_id))
    filename, subfolder, image_type = wait_for_image(str(prompt_id))

    image = download_image(filename, subfolder, image_type)
    if asset in ENTITIES:
        process_entity(
            image,
            destination,
            int(asset["width"]),
            int(asset["height"]),
        )
    else:
        process_tile(image, destination)
    print("  已保存: " + str(destination))


def main():
    force = "--force" in sys.argv[1:]
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    assets = TILES + ENTITIES

    existing = [asset for asset in assets if (OUTPUT_DIR / asset["filename"]).exists()]
    if len(existing) == len(assets) and not force:
        print("12 张像素素材均已存在，无需重新生成。使用 --force 可强制覆盖。")
        return

    try:
        wait_for_server(60)
    except TimeoutError as error:
        print("错误: " + str(error))
        print("请先启动 ComfyUI（http://127.0.0.1:8188）后重试。")
        sys.exit(1)

    total = len(assets)
    generated = 0
    failed = []
    for index, asset in enumerate(assets):
        destination = OUTPUT_DIR / asset["filename"]
        prefix = "[" + str(index + 1) + "/" + str(total) + "] " + asset["filename"]
        if destination.exists() and not force:
            print(prefix + " 已存在，跳过。")
            continue
        print(prefix + " 开始生成...")
        try:
            generate_asset(asset, index)
            generated += 1
        except Exception as error:  # 单张失败不阻断后续素材
            failed.append(asset["filename"])
            print("  生成失败: " + str(error))

    print(
        "完成: 新生成 "
        + str(generated)
        + " 张，跳过 "
        + str(len(existing) if not force else max(0, total - generated - len(failed)))
        + " 张，失败 "
        + str(len(failed))
        + " 张。"
    )
    if failed:
        print("失败素材: " + ", ".join(failed))
        print("可直接重新运行脚本续跑，已成功文件会自动跳过。")
        sys.exit(1)


if __name__ == "__main__":
    main()
