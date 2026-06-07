"""
Persistent image generation subprocess for KiddoVerse.
Uses SDXL + Lightning LoRA for fast local image generation.

Protocol:
  - Prints "READY" to stdout when model is loaded
  - Reads JSON lines from stdin:
      {
        "prompt": "...",
        "negative_prompt": "...",
        "width": 704,
        "height": 1344,
        "steps": 4,
        "guidance_scale": 0.0,
        "seed": -1,
        "num_images": 1,
        "output_path": "..."
      }
  - Prints JSON response to stdout:
      { "success": true, "path": "...", "time": 2.3 }
      { "success": true, "paths": ["...", "..."], "time": 4.1 }
"""

import sys
import json
import time
import os
import uuid

# Ensure output is not buffered
os.environ["PYTHONUNBUFFERED"] = "1"


def log(msg):
    print(f"[ImageGen] {msg}", file=sys.stderr, flush=True)

def snap_to_multiple(value, multiple=8, minimum=64):
    try:
        value = int(value)
    except Exception:
        return minimum
    snapped = (value // multiple) * multiple
    return max(snapped, minimum)


def main():
    log("Loading SDXL Lightning pipeline...")

    import torch
    from diffusers import StableDiffusionXLPipeline, EulerDiscreteScheduler

    CHECKPOINT = r"D:\fyeshi\project\aivid\Fooocus\models\checkpoints\juggernautXL_v8Rundiffusion.safetensors"
    LORA = r"D:\fyeshi\project\aivid\Fooocus\models\loras\sdxl_lightning_4step_lora.safetensors"
    OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "generated_images")
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # Set environment variable to avoid Windows symlink issues during HF hub downloads
    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
    os.environ["YACS_WARNINGS"] = "0"

    # Speed-friendly CUDA settings
    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True
    torch.backends.cudnn.benchmark = True
    if hasattr(torch, "set_float32_matmul_precision"):
        torch.set_float32_matmul_precision("high")

    # Load pipeline from single safetensors file
    pipe = StableDiffusionXLPipeline.from_single_file(
        CHECKPOINT,
        torch_dtype=torch.float16,
        use_safetensors=True,
    ).to("cuda")

    # Use Euler scheduler for Lightning (required for 4-step generation)
    pipe.scheduler = EulerDiscreteScheduler.from_config(
        pipe.scheduler.config,
        timestep_spacing="trailing",
    )

    # Load and fuse Lightning LoRA
    pipe.load_lora_weights(LORA)
    pipe.fuse_lora()

    # Reduce overhead
    pipe.set_progress_bar_config(disable=True)

    # Optimization: enable memory-efficient attention
    try:
        pipe.enable_xformers_memory_efficient_attention()
        log("xformers enabled")
    except Exception:
        log("xformers not available, using default attention")

    # Use channels_last for better Tensor Core utilization
    try:
        pipe.unet.to(memory_format=torch.channels_last)
        pipe.vae.to(memory_format=torch.channels_last)
        log("channels_last enabled")
    except Exception:
        log("channels_last not available")

    # Optional compile for extra speed (set IMAGEGEN_TORCH_COMPILE=1)
    if os.environ.get("IMAGEGEN_TORCH_COMPILE", "0") == "1":
        try:
            pipe.unet = torch.compile(pipe.unet, mode="reduce-overhead")
            log("torch.compile enabled")
        except Exception as e:
            log(f"torch.compile unavailable: {e}")

    # Warmup removed to improve startup speed and reduce memory pressure upfront
    log("Pipeline ready!")
    print("READY", flush=True)

    while True:
        line = sys.stdin.readline()
        if not line:
            # EOF reached
            break
            
        line = line.strip()
        if not line:
            continue

        try:
            request = json.loads(line)
        except json.JSONDecodeError as e:
            print(json.dumps({"success": False, "error": f"Invalid JSON: {e}"}), flush=True)
            continue

        prompt = request.get("prompt", "a cute cat")
        negative_prompt = request.get("negative_prompt", "")
        width = snap_to_multiple(request.get("width", 704))
        height = snap_to_multiple(request.get("height", 1344))
        steps = int(request.get("steps", 4))
        guidance_scale = float(request.get("guidance_scale", 0.0))
        seed = int(request.get("seed", -1))
        num_images = int(request.get("num_images", 1))
        output_path = request.get("output_path", None)

        if num_images < 1:
            num_images = 1

        if output_path:
            base, ext = os.path.splitext(output_path)
            ext = ext or ".png"
            paths = [
                f"{base}_{i + 1}{ext}" if num_images > 1 else output_path
                for i in range(num_images)
            ]
        else:
            batch_id = uuid.uuid4().hex
            paths = [
                os.path.join(OUTPUT_DIR, f"{batch_id}_{i + 1}.png")
                for i in range(num_images)
            ]

        log(f"Generating: '{prompt[:60]}...' ({width}x{height}, {steps} steps, {num_images} image(s))")
        start = time.time()

        try:
            generator = None
            if seed >= 0:
                generator = torch.Generator(device="cuda").manual_seed(seed)

            with torch.inference_mode():
                images = pipe(
                    prompt=prompt,
                    negative_prompt=negative_prompt,
                    num_inference_steps=steps,
                    width=width,
                    height=height,
                    guidance_scale=guidance_scale,
                    num_images_per_prompt=num_images,
                    generator=generator,
                ).images

            for image, path in zip(images, paths):
                image.save(path, format="PNG")

            elapsed = time.time() - start
            log(f"Done in {elapsed:.1f}s -> {paths[0]}")

            if num_images == 1:
                print(json.dumps({
                    "success": True,
                    "path": paths[0],
                    "time": round(elapsed, 2),
                }), flush=True)
            else:
                print(json.dumps({
                    "success": True,
                    "paths": paths,
                    "time": round(elapsed, 2),
                }), flush=True)

        except Exception as e:
            elapsed = time.time() - start
            log(f"Error after {elapsed:.1f}s: {e}")
            print(json.dumps({
                "success": False,
                "error": str(e),
                "time": round(elapsed, 2),
            }), flush=True)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("Shutting down.")
    except Exception as e:
        log(f"Fatal error: {e}")
        print(json.dumps({"success": False, "error": f"Fatal: {e}"}), flush=True)
        sys.exit(1)
