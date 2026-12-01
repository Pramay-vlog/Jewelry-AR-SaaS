"""Headless Blender export script for multi-category Jewelry AR GLB + metadata generation.

Usage:
  blender --background jewelry_source.blend --python blender/scripts/export_ring_glb.py -- \
    --category watch \
    --output public/assets/watches/classic-chronograph.glb \
    --asset-id classic-chronograph-01 \
    --name "Classic Chronograph" \
    --material-preset platinum \
    --recenter \
    --draco
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

try:
    import bpy
    from mathutils import Vector
except ImportError as exc:
    raise SystemExit("This script must be executed inside Blender's Python runtime.") from exc


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Export a validated jewelry GLB and metadata JSON.")
    parser.add_argument("--output", required=True, help="Destination .glb path.")
    parser.add_argument("--asset-id", required=True, help="Unique asset ID (e.g., solitaire-gold-01).")
    parser.add_argument("--name", required=True, help="Human-readable product jewelry name.")
    parser.add_argument(
        "--category",
        default="ring",
        choices=["ring", "earring", "bracelet", "necklace", "watch", "watch-set"],
        help="Target jewelry AR category.",
    )
    parser.add_argument(
        "--material-preset",
        default="yellow-gold",
        choices=["yellow-gold", "white-gold", "rose-gold", "platinum"],
        help="Default PBR metal preset.",
    )
    parser.add_argument(
        "--target-finger",
        default="ring",
        choices=["index", "middle", "ring", "pinky"],
        help="Default finger target.",
    )
    parser.add_argument("--scale", type=float, default=1.0, help="Runtime scale multiplier.")
    parser.add_argument("--version", type=int, default=1, help="Asset integer version.")
    parser.add_argument("--recenter", action="store_true", help="Center exported objects around origin.")
    parser.add_argument("--draco", action="store_true", help="Enable Draco mesh compression.")
    parser.add_argument(
        "--model-url",
        default=None,
        help="Public URL recorded in .meta.json (defaults to /assets/<category-folder>/<filename>).",
    )
    return parser.parse_args(argv)


CATEGORY_FOLDERS = {
    "ring": "rings",
    "earring": "earrings",
    "bracelet": "bracelets",
    "necklace": "necklaces",
    "watch": "watches",
    "watch-set": "watches",
}


def prepare_ring_meshes(recenter: bool = False) -> tuple[Vector, Vector]:
    mesh_objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not mesh_objects:
        raise RuntimeError("No MESH objects found in Blender scene.")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in mesh_objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objects[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    for obj in mesh_objects:
        for corner in obj.bound_box:
            world_pt = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, world_pt.x)
            mins.y = min(mins.y, world_pt.y)
            mins.z = min(mins.z, world_pt.z)
            maxs.x = max(maxs.x, world_pt.x)
            maxs.y = max(maxs.y, world_pt.y)
            maxs.z = max(maxs.z, world_pt.z)

    center = (mins + maxs) * 0.5
    if recenter:
        for obj in mesh_objects:
            obj.location -= center
        bpy.context.view_layer.update()
        center = Vector((0.0, 0.0, 0.0))

    size = maxs - mins
    return size, center


def main() -> None:
    args = parse_args()
    out_path = Path(args.output).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    size, center = prepare_ring_meshes(recenter=bool(args.recenter))
    print(f"[export_ring_glb] Bounding size (m): {size.x:.4f} x {size.y:.4f} x {size.z:.4f}")
    print(f"[export_ring_glb] Center offset (m): {center.x:.4f}, {center.y:.4f}, {center.z:.4f}")

    bpy.ops.export_scene.gltf(
        filepath=os.fspath(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=bool(args.draco),
    )

    meta_path = out_path.with_suffix(".meta.json")
    folder = CATEGORY_FOLDERS.get(args.category, "rings")
    model_url = args.model_url or f"/assets/{folder}/{out_path.name}"
    metadata = {
        "assetId": args.asset_id,
        "name": args.name,
        "category": args.category,
        "format": "glb",
        "version": args.version,
        "units": "meters",
        "targetFinger": args.target_finger,
        "anchorOffset": {"x": 0, "y": 0, "z": 0},
        "scale": args.scale,
        "materialPreset": args.material_preset,
        "modelUrl": model_url,
        "status": "draft",
        "compression": {"draco": bool(args.draco), "ktx2": False},
    }
    meta_path.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    print(f"[export_ring_glb] Wrote GLB: {out_path}")
    print(f"[export_ring_glb] Wrote metadata: {meta_path}")


if __name__ == "__main__":
    main()
