"""
Blender (bpy) 3D model authoring script for Smash Cars Arena.

Usage (when Blender 3.6+ or 4.x is installed):
    blender --background --python scripts/blender_models.py

Exports low-poly cartoon-style .glb models into frontend/public/models/.
"""

from __future__ import annotations

from pathlib import Path

try:
    import bpy  # type: ignore
except ImportError as exc:
    raise SystemExit(
        "This script must be executed inside Blender: "
        "blender --background --python scripts/blender_models.py"
    ) from exc

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "frontend" / "public" / "models"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name: str, rgba: tuple[float, float, float, float], roughness: float = 0.45):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def export_glb(filepath: Path) -> None:
    filepath.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(filepath),
        export_format="GLB",
        use_selection=False,
        export_apply=True,
    )


def create_kart_chassis() -> None:
    clear_scene()
    red = make_material("BodyPaint", (1.0, 0.27, 0.22, 1.0), 0.35)
    dark = make_material("BumperTrim", (0.15, 0.17, 0.22, 1.0), 0.65)
    yellow = make_material("DriverHelmet", (1.0, 0.86, 0.2, 1.0), 0.30)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.45))
    body = bpy.context.active_object
    body.name = "BodyPaint"
    body.scale = (1.55, 2.55, 0.42)
    body.data.materials.append(red)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 1.32, 0.34))
    bumper = bpy.context.active_object
    bumper.name = "BumperTrim"
    bumper.scale = (1.62, 0.26, 0.22)
    bumper.data.materials.append(dark)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.26, location=(0.0, -0.1, 1.02))
    helmet = bpy.context.active_object
    helmet.name = "DriverHelmet"
    helmet.data.materials.append(yellow)

    export_glb(MODELS_DIR / "kart_chassis.glb")


def create_wheel() -> None:
    clear_scene()
    tire_mat = make_material("TireRubber", (0.12, 0.13, 0.16, 1.0), 0.85)
    rim_mat = make_material("WheelRim", (0.95, 0.82, 0.22, 1.0), 0.35)

    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.38, depth=0.34, rotation=(0.0, 1.5708, 0.0))
    tire = bpy.context.active_object
    tire.name = "TireRubber"
    tire.data.materials.append(tire_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.21, depth=0.36, rotation=(0.0, 1.5708, 0.0))
    rim = bpy.context.active_object
    rim.name = "WheelRim"
    rim.data.materials.append(rim_mat)

    export_glb(MODELS_DIR / "kart_wheel.glb")


def create_extra_vehicles() -> None:
    specs = [
        ("car_buggy.glb", (0.10, 0.75, 0.92, 1.0), (1.25, 2.35, 0.34)),
        ("car_truck.glb", (0.98, 0.48, 0.14, 1.0), (1.82, 2.75, 0.56)),
        ("car_interceptor.glb", (0.68, 0.32, 0.96, 1.0), (1.66, 2.80, 0.34)),
    ]
    for filename, color, scale in specs:
        clear_scene()
        paint = make_material("BodyPaint", color, 0.38)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.5))
        body = bpy.context.active_object
        body.name = "BodyPaint"
        body.scale = scale
        body.data.materials.append(paint)
        export_glb(MODELS_DIR / filename)


def main() -> None:
    create_kart_chassis()
    create_wheel()
    create_extra_vehicles()
    print(f"Exported Blender GLB models to {MODELS_DIR}")


if __name__ == "__main__":
    main()
