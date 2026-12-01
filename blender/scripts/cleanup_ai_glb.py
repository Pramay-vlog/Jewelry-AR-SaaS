"""Headless Blender cleanup & optimization script for AI-generated jewelry draft GLBs.

Usage:
  blender --background --python blender/scripts/cleanup_ai_glb.py -- \
    --input drafts/ring-draft.glb \
    --output cleaned/ring-clean.glb \
    --category ring \
    --recenter \
    --draco
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

try:
    import bpy
    from mathutils import Vector
except ImportError as exc:
    raise SystemExit("This script must be executed inside Blender's Python runtime.") from exc


CATEGORY_TRIANGLE_BUDGETS = {
    "ring": 45000,
    "earring": 35000,
    "bracelet": 55000,
    "necklace": 65000,
    "watch": 75000,
    "watch-set": 85000,
}


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Clean up AI-generated jewelry draft GLBs.")
    parser.add_argument("--input", required=True, help="Source draft .glb path.")
    parser.add_argument("--output", required=True, help="Destination cleaned .glb path.")
    parser.add_argument(
        "--category",
        default="ring",
        choices=list(CATEGORY_TRIANGLE_BUDGETS.keys()),
        help="Target jewelry category triangle budget.",
    )
    parser.add_argument("--recenter", action="store_true", help="Center mesh bounding box to world origin.")
    parser.add_argument("--draco", action="store_true", help="Enable Draco geometry compression.")
    return parser.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def total_scene_triangles(mesh_objects: list[bpy.types.Object]) -> int:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    count = 0
    for obj in mesh_objects:
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        count += len(mesh.loop_triangles)
        eval_obj.to_mesh_clear()
    return count


def cleanup_meshes(category: str, recenter: bool) -> None:
    mesh_objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not mesh_objects:
        raise RuntimeError("No MESH objects imported from draft GLB.")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in mesh_objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objects[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Merge duplicate vertices on raw AI photogrammetry/image-to-3D geometry
    for obj in mesh_objects:
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0001)
        bpy.ops.object.mode_set(mode="OBJECT")

    # Apply decimate modifier if draft polygon count exceeds category WebAR budget
    budget = CATEGORY_TRIANGLE_BUDGETS[category]
    tris = total_scene_triangles(mesh_objects)
    if tris > budget and tris > 0:
        ratio = max(0.1, min(1.0, (budget * 0.9) / tris))
        for obj in mesh_objects:
            mod = obj.modifiers.new(name="CleanupDecimate", type="DECIMATE")
            mod.ratio = ratio
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=mod.name)

    if recenter:
        mins = Vector((float("inf"), float("inf"), float("inf")))
        maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
        for obj in mesh_objects:
            for corner in obj.bound_box:
                pt = obj.matrix_world @ Vector(corner)
                mins.x = min(mins.x, pt.x)
                mins.y = min(mins.y, pt.y)
                mins.z = min(mins.z, pt.z)
                maxs.x = max(maxs.x, pt.x)
                maxs.y = max(maxs.y, pt.y)
                maxs.z = max(maxs.z, pt.z)
        center = (mins + maxs) * 0.5
        for obj in mesh_objects:
            obj.location -= center


def main() -> None:
    args = parse_args()
    clear_scene()

    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.import_scene.gltf(filepath=str(input_path))
    cleanup_meshes(args.category, args.recenter)

    bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=bool(args.draco),
        export_draco_mesh_compression_level=6,
    )
    print(f"[OK] Cleaned AI draft GLB written to {output_path}")


if __name__ == "__main__":
    main()
