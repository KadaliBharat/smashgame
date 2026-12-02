"""
Pure-Python glTF 2.0 (.glb), PNG texture, and SVG icon asset generator
for Smash Cars Arena.

Generates low-poly cartoon 3D models (.glb), seamless textures (.png),
and crisp HUD icons (.svg) directly into frontend/public/ without
requiring Blender on CI/CD runners.
"""

from __future__ import annotations

import json
import math
import random
import struct
from pathlib import Path
from typing import Iterable

from PIL import Image, ImageDraw

ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT_DIR / "frontend" / "public"
MODELS_DIR = PUBLIC_DIR / "models"
TEXTURES_DIR = PUBLIC_DIR / "textures"
ICONS_DIR = PUBLIC_DIR / "icons"
SOUNDS_DIR = PUBLIC_DIR / "sounds"


def _normalize(v: tuple[float, float, float]) -> tuple[float, float, float]:
    length = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if length < 1e-8:
        return (0.0, 1.0, 0.0)
    return (v[0] / length, v[1] / length, v[2] / length)


def _cross(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> tuple[float, float, float]:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _sub(
    a: tuple[float, float, float], b: tuple[float, float, float]
) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


class MeshBuilder:
    """Builds flat-shaded triangle meshes suitable for low-poly cartoon GLB export."""

    def __init__(self) -> None:
        self.positions: list[tuple[float, float, float]] = []
        self.normals: list[tuple[float, float, float]] = []
        self.indices: list[int] = []

    def add_triangle(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
    ) -> None:
        n = _normalize(_cross(_sub(p1, p0), _sub(p2, p0)))
        base = len(self.positions)
        self.positions.extend([p0, p1, p2])
        self.normals.extend([n, n, n])
        self.indices.extend([base, base + 1, base + 2])

    def add_quad(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
        p3: tuple[float, float, float],
    ) -> None:
        self.add_triangle(p0, p1, p2)
        self.add_triangle(p0, p2, p3)

    def add_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        taper_top_x: float = 1.0,
        taper_top_z: float = 1.0,
    ) -> None:
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        tx, tz = hx * taper_top_x, hz * taper_top_z

        b0 = (cx - hx, cy - hy, cz - hz)
        b1 = (cx + hx, cy - hy, cz - hz)
        b2 = (cx + hx, cy - hy, cz + hz)
        b3 = (cx - hx, cy - hy, cz + hz)

        t0 = (cx - tx, cy + hy, cz - tz)
        t1 = (cx + tx, cy + hy, cz - tz)
        t2 = (cx + tx, cy + hy, cz + tz)
        t3 = (cx - tx, cy + hy, cz + tz)

        # Top (+Y)
        self.add_quad(t0, t3, t2, t1)
        # Bottom (-Y)
        self.add_quad(b0, b1, b2, b3)
        # Front (+Z)
        self.add_quad(b3, b2, t2, t3)
        # Back (-Z)
        self.add_quad(b1, b0, t0, t1)
        # Right (+X)
        self.add_quad(b2, b1, t1, t2)
        # Left (-X)
        self.add_quad(b0, b3, t3, t0)

    def add_cylinder(
        self,
        cx: float,
        cy: float,
        cz: float,
        radius_bottom: float,
        radius_top: float,
        height: float,
        segments: int = 12,
        axis: str = "y",
    ) -> None:
        half = height * 0.5

        def pt(angle: float, r: float, h_off: float) -> tuple[float, float, float]:
            c = math.cos(angle) * r
            s = math.sin(angle) * r
            if axis == "x":
                return (cx + h_off, cy + c, cz + s)
            if axis == "z":
                return (cx + c, cy + s, cz + h_off)
            return (cx + c, cy + h_off, cz + s)

        top_center = pt(0.0, 0.0, half)
        bot_center = pt(0.0, 0.0, -half)

        for i in range(segments):
            a0 = (2.0 * math.pi * i) / segments
            a1 = (2.0 * math.pi * (i + 1)) / segments

            b0 = pt(a0, radius_bottom, -half)
            b1 = pt(a1, radius_bottom, -half)
            t0 = pt(a0, radius_top, half)
            t1 = pt(a1, radius_top, half)

            # Side quad (outward CCW)
            self.add_quad(b1, b0, t0, t1)
            # Top cap
            if radius_top > 1e-5:
                self.add_triangle(top_center, t1, t0)
            # Bottom cap
            if radius_bottom > 1e-5:
                self.add_triangle(bot_center, b0, b1)

    def add_uv_sphere(
        self,
        cx: float,
        cy: float,
        cz: float,
        radius: float,
        rings: int = 6,
        sectors: int = 12,
    ) -> None:
        def vert(r_idx: int, s_idx: int) -> tuple[float, float, float]:
            phi = math.pi * (r_idx / rings)
            theta = 2.0 * math.pi * (s_idx / sectors)
            x = cx + radius * math.sin(phi) * math.cos(theta)
            y = cy + radius * math.cos(phi)
            z = cz + radius * math.sin(phi) * math.sin(theta)
            return (x, y, z)

        for r in range(rings):
            for s in range(sectors):
                p00 = vert(r, s)
                p10 = vert(r + 1, s)
                p11 = vert(r + 1, s + 1)
                p01 = vert(r, s + 1)
                if r != 0:
                    self.add_triangle(p00, p01, p11)
                if r != rings - 1:
                    self.add_triangle(p00, p11, p10)


def write_glb(
    output_path: Path,
    nodes_spec: list[dict],
) -> tuple[int, int]:
    """
    Write a list of named mesh parts into a spec-compliant binary glTF 2.0 (.glb) file.

    Each item in nodes_spec has:
      - name: str
      - builder: MeshBuilder
      - color: tuple[float, float, float, float]
      - metallic: float (optional)
      - roughness: float (optional)
    Returns (total_vertices, total_triangles).
    """
    bin_chunks: list[bytes] = []
    bin_offset = 0

    buffer_views: list[dict] = []
    accessors: list[dict] = []
    materials: list[dict] = []
    meshes: list[dict] = []
    nodes: list[dict] = []

    total_verts = 0
    total_tris = 0

    def append_bin(raw: bytes, target: int) -> tuple[int, int]:
        nonlocal bin_offset
        pad = (4 - (len(raw) % 4)) % 4
        padded = raw + (b"\x00" * pad)
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": bin_offset,
                "byteLength": len(raw),
                "target": target,
            }
        )
        bin_chunks.append(padded)
        bin_offset += len(padded)
        return bv_idx, len(raw)

    for idx, spec in enumerate(nodes_spec):
        builder: MeshBuilder = spec["builder"]
        positions = builder.positions
        normals = builder.normals
        indices = builder.indices
        total_verts += len(positions)
        total_tris += len(indices) // 3

        pos_bytes = b"".join(struct.pack("<3f", *p) for p in positions)
        norm_bytes = b"".join(struct.pack("<3f", *n) for n in normals)
        idx_bytes = b"".join(struct.pack("<H", i) for i in indices)

        min_xyz = [
            min(p[0] for p in positions),
            min(p[1] for p in positions),
            min(p[2] for p in positions),
        ]
        max_xyz = [
            max(p[0] for p in positions),
            max(p[1] for p in positions),
            max(p[2] for p in positions),
        ]

        pos_bv, _ = append_bin(pos_bytes, 34962)
        norm_bv, _ = append_bin(norm_bytes, 34962)
        idx_bv, _ = append_bin(idx_bytes, 34963)

        pos_acc = len(accessors)
        accessors.append(
            {
                "bufferView": pos_bv,
                "componentType": 5126,
                "count": len(positions),
                "type": "VEC3",
                "min": min_xyz,
                "max": max_xyz,
            }
        )

        norm_acc = len(accessors)
        accessors.append(
            {
                "bufferView": norm_bv,
                "componentType": 5126,
                "count": len(normals),
                "type": "VEC3",
            }
        )

        idx_acc = len(accessors)
        accessors.append(
            {
                "bufferView": idx_bv,
                "componentType": 5123,
                "count": len(indices),
                "type": "SCALAR",
            }
        )

        mat_idx = len(materials)
        materials.append(
            {
                "name": f"{spec['name']}_mat",
                "pbrMetallicRoughness": {
                    "baseColorFactor": list(spec["color"]),
                    "metallicFactor": spec.get("metallic", 0.15),
                    "roughnessFactor": spec.get("roughness", 0.55),
                },
            }
        )

        mesh_idx = len(meshes)
        meshes.append(
            {
                "name": spec["name"],
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": pos_acc,
                            "NORMAL": norm_acc,
                        },
                        "indices": idx_acc,
                        "material": mat_idx,
                        "mode": 4,
                    }
                ],
            }
        )

        nodes.append({"name": spec["name"], "mesh": mesh_idx})

    bin_blob = b"".join(bin_chunks)
    gltf_json = {
        "asset": {
            "version": "2.0",
            "generator": "SmashCarsArena Pure-Python GLB Exporter",
        },
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }

    json_bytes = json.dumps(gltf_json, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    json_chunk_data = json_bytes + (b" " * json_pad)

    total_length = 12 + 8 + len(json_chunk_data) + 8 + len(bin_blob)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as f:
        # GLB Header
        f.write(struct.pack("<4sII", b"glTF", 2, total_length))
        # JSON Chunk
        f.write(struct.pack("<II", len(json_chunk_data), 0x4E4F534A))
        f.write(json_chunk_data)
        # BIN Chunk
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)

    return total_verts, total_tris


def _cartoon_face_specs(
    eye_y: float,
    eye_z: float,
    eye_sep: float,
    eye_radius: float,
    mouth_y: float,
    mouth_z: float,
    mouth_width: float,
    iris_color: tuple[float, float, float, float] = (0.14, 0.45, 0.90, 1.0),
) -> list[dict]:
    """Builds expressive Pixar-Cars-style windshield eyes and smiling bumper mouth."""
    eye_whites = MeshBuilder()
    eye_whites.add_uv_sphere(-eye_sep, eye_y, eye_z, eye_radius, rings=6, sectors=12)
    eye_whites.add_uv_sphere(eye_sep, eye_y, eye_z, eye_radius, rings=6, sectors=12)

    iris_r = eye_radius * 0.58
    iris_z = eye_z + eye_radius * 0.62
    eye_iris = MeshBuilder()
    eye_iris.add_uv_sphere(-eye_sep, eye_y, iris_z, iris_r, rings=5, sectors=10)
    eye_iris.add_uv_sphere(eye_sep, eye_y, iris_z, iris_r, rings=5, sectors=10)

    pupil_r = eye_radius * 0.34
    pupil_z = eye_z + eye_radius * 0.88
    eye_pupils = MeshBuilder()
    eye_pupils.add_uv_sphere(-eye_sep, eye_y, pupil_z, pupil_r, rings=4, sectors=8)
    eye_pupils.add_uv_sphere(eye_sep, eye_y, pupil_z, pupil_r, rings=4, sectors=8)

    mouth_recess = MeshBuilder()
    mouth_recess.add_box(0.0, mouth_y, mouth_z, mouth_width, 0.22, 0.14)

    smile_teeth = MeshBuilder()
    smile_teeth.add_box(0.0, mouth_y + 0.02, mouth_z + 0.05, mouth_width * 0.82, 0.12, 0.08)

    return [
        {"name": "EyeWhites", "builder": eye_whites, "color": (0.98, 0.99, 1.0, 1.0), "roughness": 0.2},
        {"name": "EyeIris", "builder": eye_iris, "color": iris_color, "roughness": 0.25},
        {"name": "EyePupils", "builder": eye_pupils, "color": (0.05, 0.06, 0.08, 1.0), "roughness": 0.15},
        {"name": "MouthFrame", "builder": mouth_recess, "color": (0.12, 0.13, 0.16, 1.0), "roughness": 0.75},
        {"name": "SmileTeeth", "builder": smile_teeth, "color": (0.97, 0.98, 1.0, 1.0), "roughness": 0.25},
    ]


def build_models() -> dict[str, tuple[int, int]]:
    stats: dict[str, tuple[int, int]] = {}

    # 1. Cartoon Coupe Racer (Row 1 Left style, +Z forward)
    body = MeshBuilder()
    body.add_box(0.0, 0.48, 0.0, 1.56, 0.46, 2.48, taper_top_x=0.88, taper_top_z=0.90)
    body.add_box(0.0, 0.58, 0.85, 1.38, 0.30, 0.78, taper_top_x=0.84, taper_top_z=0.82)
    body.add_box(0.0, 0.94, -0.22, 1.28, 0.48, 1.24, taper_top_x=0.82, taper_top_z=0.80)
    body.add_box(0.0, 0.92, -1.04, 1.46, 0.10, 0.40)

    chrome = MeshBuilder()
    chrome.add_box(0.0, 0.30, 1.30, 1.66, 0.18, 0.24)
    chrome.add_box(0.0, 0.30, -1.28, 1.60, 0.18, 0.22)
    chrome.add_cylinder(-0.34, 0.36, -1.36, 0.09, 0.11, 0.30, segments=8, axis="z")
    chrome.add_cylinder(0.34, 0.36, -1.36, 0.09, 0.11, 0.30, segments=8, axis="z")

    glass = MeshBuilder()
    glass.add_box(0.0, 0.92, 0.35, 1.06, 0.36, 0.16)
    glass.add_box(0.0, 0.92, -0.22, 1.22, 0.30, 0.82, taper_top_x=0.88, taper_top_z=0.85)

    stats["kart_chassis.glb"] = write_glb(
        MODELS_DIR / "kart_chassis.glb",
        [
            {"name": "BodyPaint", "builder": body, "color": (0.94, 0.22, 0.22, 1.0), "roughness": 0.32},
            {"name": "ChromeBumper", "builder": chrome, "color": (0.85, 0.89, 0.94, 1.0), "metallic": 0.75, "roughness": 0.25},
            {"name": "SideGlass", "builder": glass, "color": (0.45, 0.82, 0.98, 1.0), "roughness": 0.18},
            *_cartoon_face_specs(
                eye_y=0.95, eye_z=0.45, eye_sep=0.28, eye_radius=0.22,
                mouth_y=0.45, mouth_z=1.24, mouth_width=0.72,
                iris_color=(0.18, 0.56, 0.28, 1.0),
            ),
        ],
    )

    # 2. Cartoon Whitewall & Chrome-Hubcap Wheel
    tire = MeshBuilder()
    tire.add_cylinder(0.0, 0.0, 0.0, 0.39, 0.39, 0.34, segments=14, axis="x")

    whitewall = MeshBuilder()
    whitewall.add_cylinder(0.0, 0.0, 0.0, 0.27, 0.27, 0.36, segments=12, axis="x")

    rim = MeshBuilder()
    rim.add_cylinder(0.0, 0.0, 0.0, 0.16, 0.16, 0.38, segments=10, axis="x")

    stats["kart_wheel.glb"] = write_glb(
        MODELS_DIR / "kart_wheel.glb",
        [
            {"name": "TireRubber", "builder": tire, "color": (0.11, 0.12, 0.15, 1.0), "roughness": 0.85},
            {"name": "WhitewallRing", "builder": whitewall, "color": (0.95, 0.96, 0.98, 1.0), "roughness": 0.45},
            {"name": "WheelRim", "builder": rim, "color": (0.78, 0.84, 0.90, 1.0), "metallic": 0.75, "roughness": 0.25},
        ],
    )

    # 3. Rocket Launcher Turret
    mount = MeshBuilder()
    mount.add_cylinder(0.0, 0.12, 0.0, 0.26, 0.22, 0.24, segments=10, axis="y")

    barrel = MeshBuilder()
    barrel.add_cylinder(0.0, 0.28, 0.16, 0.16, 0.19, 0.92, segments=10, axis="z")
    barrel.add_cylinder(0.0, 0.28, 0.62, 0.22, 0.18, 0.14, segments=10, axis="z")

    stats["rocket_launcher.glb"] = write_glb(
        MODELS_DIR / "rocket_launcher.glb",
        [
            {"name": "TurretBase", "builder": mount, "color": (0.24, 0.27, 0.34, 1.0), "metallic": 0.4, "roughness": 0.45},
            {"name": "RocketTube", "builder": barrel, "color": (0.96, 0.48, 0.12, 1.0), "metallic": 0.2, "roughness": 0.40},
        ],
    )

    # 4. Cartoon Bomb
    shell = MeshBuilder()
    shell.add_uv_sphere(0.0, 0.42, 0.0, 0.42, rings=6, sectors=12)

    cap = MeshBuilder()
    cap.add_cylinder(0.0, 0.84, 0.0, 0.14, 0.12, 0.16, segments=8, axis="y")

    fuse = MeshBuilder()
    fuse.add_cylinder(0.0, 0.98, 0.0, 0.04, 0.04, 0.18, segments=6, axis="y")

    stats["bomb.glb"] = write_glb(
        MODELS_DIR / "bomb.glb",
        [
            {"name": "BombShell", "builder": shell, "color": (0.14, 0.15, 0.18, 1.0), "metallic": 0.3, "roughness": 0.4},
            {"name": "BombCollar", "builder": cap, "color": (0.95, 0.22, 0.18, 1.0), "roughness": 0.4},
            {"name": "BombFuse", "builder": fuse, "color": (1.0, 0.85, 0.18, 1.0), "roughness": 0.5},
        ],
    )

    # 5. Weapon / Mystery Crate
    crate_core = MeshBuilder()
    crate_core.add_box(0.0, 0.55, 0.0, 1.05, 1.05, 1.05)

    crate_frame = MeshBuilder()
    crate_frame.add_box(0.0, 0.08, 0.0, 1.14, 0.16, 1.14)
    crate_frame.add_box(0.0, 1.02, 0.0, 1.14, 0.16, 1.14)

    stats["crate.glb"] = write_glb(
        MODELS_DIR / "crate.glb",
        [
            {"name": "CrateCore", "builder": crate_core, "color": (0.98, 0.68, 0.16, 1.0), "roughness": 0.45},
            {"name": "CrateTrim", "builder": crate_frame, "color": (0.42, 0.24, 0.10, 1.0), "roughness": 0.70},
        ],
    )

    # 6. Arena Barrier Obstacle
    barrier_body = MeshBuilder()
    barrier_body.add_box(0.0, 0.85, 0.0, 4.6, 1.7, 1.6, taper_top_x=0.94, taper_top_z=0.68)

    barrier_stripe = MeshBuilder()
    barrier_stripe.add_box(0.0, 1.56, 0.0, 4.45, 0.26, 1.15)

    stats["barrier.glb"] = write_glb(
        MODELS_DIR / "barrier.glb",
        [
            {"name": "BarrierBody", "builder": barrier_body, "color": (0.94, 0.95, 0.98, 1.0), "roughness": 0.55},
            {"name": "BarrierStripe", "builder": barrier_stripe, "color": (0.95, 0.22, 0.22, 1.0), "roughness": 0.45},
        ],
    )

    # 7. Scout Hatch (Row 1 Right green/yellow roof & antenna style)
    hatch_body = MeshBuilder()
    hatch_body.add_box(0.0, 0.46, 0.0, 1.50, 0.44, 2.38, taper_top_x=0.86, taper_top_z=0.90)
    hatch_body.add_box(0.0, 0.56, 0.78, 1.30, 0.28, 0.75, taper_top_x=0.82, taper_top_z=0.80)
    hatch_body.add_box(0.0, 0.90, -0.24, 1.24, 0.44, 1.22, taper_top_x=0.82, taper_top_z=0.82)
    hatch_body.add_box(0.0, 0.98, -1.02, 1.38, 0.10, 0.36)

    hatch_roof = MeshBuilder()
    hatch_roof.add_box(0.0, 1.15, -0.24, 1.12, 0.12, 1.08, taper_top_x=0.90, taper_top_z=0.88)

    hatch_antenna = MeshBuilder()
    hatch_antenna.add_cylinder(-0.36, 1.48, -0.58, 0.03, 0.02, 0.58, segments=6, axis="y")
    hatch_antenna.add_box(0.0, 0.30, 1.22, 1.56, 0.16, 0.22)

    hatch_glass = MeshBuilder()
    hatch_glass.add_box(0.0, 0.88, -0.22, 1.18, 0.28, 0.82, taper_top_x=0.88, taper_top_z=0.84)

    stats["car_buggy.glb"] = write_glb(
        MODELS_DIR / "car_buggy.glb",
        [
            {"name": "BodyPaint", "builder": hatch_body, "color": (0.20, 0.76, 0.32, 1.0), "roughness": 0.35},
            {"name": "RoofCap", "builder": hatch_roof, "color": (0.98, 0.82, 0.20, 1.0), "roughness": 0.35},
            {"name": "BumperTrim", "builder": hatch_antenna, "color": (0.20, 0.24, 0.30, 1.0), "roughness": 0.6},
            {"name": "SideGlass", "builder": hatch_glass, "color": (0.50, 0.85, 0.98, 1.0), "roughness": 0.2},
            *_cartoon_face_specs(
                eye_y=0.92, eye_z=0.38, eye_sep=0.28, eye_radius=0.23,
                mouth_y=0.44, mouth_z=1.18, mouth_width=0.72,
                iris_color=(0.16, 0.36, 0.88, 1.0),
            ),
        ],
    )

    # 8. Titan Hauler Cartoon Truck (Row 2 Right tall friendly green truck style)
    truck_body = MeshBuilder()
    truck_body.add_box(0.0, 0.62, 0.05, 1.76, 0.58, 2.68, taper_top_x=0.94, taper_top_z=0.95)
    truck_body.add_box(0.0, 1.12, 0.26, 1.58, 0.56, 1.24, taper_top_x=0.90, taper_top_z=0.88)
    truck_body.add_box(0.0, 0.92, -0.82, 1.66, 0.36, 0.92)

    truck_lights = MeshBuilder()
    truck_lights.add_box(-0.48, 1.44, 0.62, 0.22, 0.14, 0.20)
    truck_lights.add_box(0.48, 1.44, 0.62, 0.22, 0.14, 0.20)

    truck_chrome = MeshBuilder()
    truck_chrome.add_box(0.0, 0.36, 1.44, 1.86, 0.22, 0.24)
    truck_chrome.add_box(0.0, 0.36, -1.32, 1.80, 0.22, 0.22)

    truck_glass = MeshBuilder()
    truck_glass.add_box(0.0, 1.12, 0.24, 1.52, 0.36, 0.88)

    stats["car_truck.glb"] = write_glb(
        MODELS_DIR / "car_truck.glb",
        [
            {"name": "BodyPaint", "builder": truck_body, "color": (0.28, 0.72, 0.34, 1.0), "roughness": 0.4},
            {"name": "RoofLights", "builder": truck_lights, "color": (1.0, 0.62, 0.10, 1.0), "roughness": 0.3},
            {"name": "ChromeBumper", "builder": truck_chrome, "color": (0.86, 0.90, 0.95, 1.0), "metallic": 0.7, "roughness": 0.25},
            {"name": "SideGlass", "builder": truck_glass, "color": (0.78, 0.56, 0.38, 1.0), "roughness": 0.35},
            *_cartoon_face_specs(
                eye_y=1.14, eye_z=0.88, eye_sep=0.33, eye_radius=0.25,
                mouth_y=0.55, mouth_z=1.38, mouth_width=0.92,
                iris_color=(0.14, 0.34, 0.84, 1.0),
            ),
        ],
    )

    # 9. Sunny Bubble Micro-Car (Row 1 Center / Row 2 Left cute rounded bubble car)
    bubble_body = MeshBuilder()
    bubble_body.add_box(0.0, 0.50, 0.0, 1.48, 0.48, 2.05, taper_top_x=0.82, taper_top_z=0.84)
    bubble_body.add_box(0.0, 0.92, -0.08, 1.24, 0.52, 1.26, taper_top_x=0.78, taper_top_z=0.76)

    bubble_trim = MeshBuilder()
    bubble_trim.add_box(0.0, 0.30, 1.08, 1.54, 0.16, 0.20)
    bubble_trim.add_box(0.0, 0.30, -1.06, 1.50, 0.16, 0.20)

    bubble_glass = MeshBuilder()
    bubble_glass.add_box(0.0, 0.90, -0.10, 1.18, 0.32, 0.78, taper_top_x=0.86, taper_top_z=0.82)

    stats["car_bubble.glb"] = write_glb(
        MODELS_DIR / "car_bubble.glb",
        [
            {"name": "BodyPaint", "builder": bubble_body, "color": (1.0, 0.82, 0.20, 1.0), "roughness": 0.3},
            {"name": "ChromeBumper", "builder": bubble_trim, "color": (0.88, 0.91, 0.96, 1.0), "metallic": 0.7, "roughness": 0.25},
            {"name": "SideGlass", "builder": bubble_glass, "color": (0.52, 0.85, 0.98, 1.0), "roughness": 0.2},
            *_cartoon_face_specs(
                eye_y=0.96, eye_z=0.52, eye_sep=0.28, eye_radius=0.26,
                mouth_y=0.45, mouth_z=1.02, mouth_width=0.68,
                iris_color=(0.35, 0.24, 0.08, 1.0),
            ),
        ],
    )

    # 10. Patrol Cruiser (Row 2 Center / Row 3 Right police car with red & blue siren bar)
    patrol_body = MeshBuilder()
    patrol_body.add_box(0.0, 0.46, 0.0, 1.60, 0.44, 2.55, taper_top_x=0.88, taper_top_z=0.90)
    patrol_body.add_box(0.0, 0.56, 0.86, 1.38, 0.28, 0.80, taper_top_x=0.84, taper_top_z=0.80)
    patrol_body.add_box(0.0, 0.92, -0.18, 1.28, 0.46, 1.26, taper_top_x=0.82, taper_top_z=0.80)

    patrol_siren_red = MeshBuilder()
    patrol_siren_red.add_cylinder(-0.30, 1.24, -0.10, 0.14, 0.12, 0.22, segments=10, axis="y")

    patrol_siren_blue = MeshBuilder()
    patrol_siren_blue.add_cylinder(0.30, 1.24, -0.10, 0.14, 0.12, 0.22, segments=10, axis="y")

    patrol_trim = MeshBuilder()
    patrol_trim.add_box(0.0, 1.20, -0.10, 0.48, 0.12, 0.22)
    patrol_trim.add_box(0.0, 0.30, 1.34, 1.66, 0.18, 0.22)
    patrol_trim.add_box(0.0, 0.30, -1.32, 1.60, 0.18, 0.22)

    patrol_glass = MeshBuilder()
    patrol_glass.add_box(0.0, 0.90, -0.18, 1.22, 0.28, 0.84, taper_top_x=0.88, taper_top_z=0.84)

    stats["car_patrol.glb"] = write_glb(
        MODELS_DIR / "car_patrol.glb",
        [
            {"name": "BodyPaint", "builder": patrol_body, "color": (0.22, 0.68, 0.94, 1.0), "roughness": 0.32},
            {"name": "SirenRed", "builder": patrol_siren_red, "color": (0.96, 0.18, 0.18, 1.0), "roughness": 0.2},
            {"name": "SirenBlue", "builder": patrol_siren_blue, "color": (0.14, 0.42, 0.98, 1.0), "roughness": 0.2},
            {"name": "ChromeBumper", "builder": patrol_trim, "color": (0.90, 0.93, 0.98, 1.0), "metallic": 0.7, "roughness": 0.25},
            {"name": "SideGlass", "builder": patrol_glass, "color": (0.50, 0.85, 0.98, 1.0), "roughness": 0.2},
            *_cartoon_face_specs(
                eye_y=0.94, eye_z=0.44, eye_sep=0.28, eye_radius=0.22,
                mouth_y=0.45, mouth_z=1.28, mouth_width=0.76,
                iris_color=(0.14, 0.22, 0.68, 1.0),
            ),
        ],
    )

    # 11. Cab Rocket Finned Cruiser (Row 3 Center/Left retro finned cab with roof taxi sign)
    cab_body = MeshBuilder()
    cab_body.add_box(0.0, 0.48, 0.0, 1.62, 0.46, 2.58, taper_top_x=0.88, taper_top_z=0.92)
    cab_body.add_box(0.0, 0.92, -0.08, 1.26, 0.46, 1.18, taper_top_x=0.82, taper_top_z=0.80)
    cab_body.add_box(-0.68, 0.82, -0.92, 0.18, 0.36, 0.68)
    cab_body.add_box(0.68, 0.82, -0.92, 0.18, 0.36, 0.68)

    cab_sign = MeshBuilder()
    cab_sign.add_box(0.0, 1.26, 0.06, 0.68, 0.22, 0.24)

    cab_chrome = MeshBuilder()
    cab_chrome.add_box(0.0, 0.30, 1.35, 1.68, 0.18, 0.24)
    cab_chrome.add_box(0.0, 0.30, -1.34, 1.64, 0.18, 0.22)

    cab_glass = MeshBuilder()
    cab_glass.add_box(0.0, 0.90, -0.08, 1.20, 0.28, 0.78, taper_top_x=0.88, taper_top_z=0.84)

    stats["car_interceptor.glb"] = write_glb(
        MODELS_DIR / "car_interceptor.glb",
        [
            {"name": "BodyPaint", "builder": cab_body, "color": (0.24, 0.62, 0.92, 1.0), "roughness": 0.32},
            {"name": "RoofSign", "builder": cab_sign, "color": (1.0, 0.84, 0.16, 1.0), "roughness": 0.3},
            {"name": "ChromeBumper", "builder": cab_chrome, "color": (0.86, 0.90, 0.96, 1.0), "metallic": 0.75, "roughness": 0.25},
            {"name": "SideGlass", "builder": cab_glass, "color": (0.50, 0.85, 0.98, 1.0), "roughness": 0.2},
            *_cartoon_face_specs(
                eye_y=0.94, eye_z=0.50, eye_sep=0.28, eye_radius=0.22,
                mouth_y=0.45, mouth_z=1.28, mouth_width=0.76,
                iris_color=(0.72, 0.16, 0.16, 1.0),
            ),
        ],
    )

    return stats


def build_textures() -> list[str]:
    TEXTURES_DIR.mkdir(parents=True, exist_ok=True)
    created: list[str] = []
    rng = random.Random(42)

    # 1. Lush Stadium Mowed Turf (512x512, soft mowed stripes + organic blades)
    floor = Image.new("RGB", (512, 512), (56, 152, 74))
    draw = ImageDraw.Draw(floor)
    stripe_w = 64
    for col in range(8):
        x0 = col * stripe_w
        base = (60, 160, 78) if col % 2 == 0 else (52, 144, 68)
        draw.rectangle([x0, 0, x0 + stripe_w - 1, 511], fill=base)
    for _ in range(9000):
        px = rng.randint(0, 511)
        py = rng.randint(0, 511)
        delta = rng.randint(-14, 16)
        r0, g0, b0 = floor.getpixel((px, py))
        draw.line(
            [(px, py), (px, min(511, py + rng.randint(1, 3)))],
            fill=(
                max(0, min(255, r0 + delta)),
                max(0, min(255, g0 + delta + 4)),
                max(0, min(255, b0 + delta)),
            ),
        )
    floor.save(TEXTURES_DIR / "arena_floor.png")
    created.append("arena_floor.png")

    # 2. Realistic Race-Track Asphalt (512x512)
    asphalt = Image.new("RGB", (512, 512), (46, 54, 66))
    adraw = ImageDraw.Draw(asphalt)
    for _ in range(18000):
        px = rng.randint(0, 511)
        py = rng.randint(0, 511)
        shade = rng.randint(36, 68)
        adraw.point((px, py), fill=(shade, shade + 4, shade + 10))
    for sx in (110, 140, 372, 402):
        adraw.rectangle([sx, 0, sx + 10, 511], fill=(38, 44, 54))
    asphalt.save(TEXTURES_DIR / "asphalt_road.png")
    created.append("asphalt_road.png")

    # 3. Modern Stadium Concrete & Top Safety Chevron Wall (512x512)
    wall = Image.new("RGB", (512, 512), (206, 214, 226))
    wdraw = ImageDraw.Draw(wall)
    for y in range(120, 512):
        shade = int(198 - (y - 120) * 0.08)
        wdraw.line([(0, y), (511, y)], fill=(shade, shade + 6, shade + 14))
    for _ in range(6000):
        px = rng.randint(0, 511)
        py = rng.randint(120, 511)
        d = rng.randint(-10, 10)
        r0, g0, b0 = wall.getpixel((px, py))
        wdraw.point((px, py), fill=(r0 + d, g0 + d, b0 + d))
    for px in range(0, 512, 128):
        wdraw.line([(px, 120), (px, 511)], fill=(148, 160, 178), width=3)
    # Sleek top safety ribbon
    wdraw.rectangle([0, 0, 511, 118], fill=(241, 245, 249))
    for x in range(-128, 640, 96):
        wdraw.polygon(
            [(x, 118), (x + 48, 118), (x + 110, 12), (x + 62, 12)],
            fill=(230, 57, 70),
        )
    wdraw.rectangle([0, 0, 511, 16], fill=(30, 41, 59))
    wdraw.rectangle([0, 114, 511, 124], fill=(30, 41, 59))
    wdraw.rectangle([0, 488, 511, 511], fill=(51, 65, 85))
    wall.save(TEXTURES_DIR / "wall_stripes.png")
    created.append("wall_stripes.png")

    # 4. Corrugated Industrial Steel Bunker / Container Panel (512x512)
    steel = Image.new("RGB", (512, 512), (218, 224, 232))
    sdraw = ImageDraw.Draw(steel)
    for x in range(0, 512, 32):
        sdraw.rectangle([x, 0, x + 15, 511], fill=(235, 240, 246))
        sdraw.rectangle([x + 16, 0, x + 31, 511], fill=(176, 186, 200))
        sdraw.line([(x + 16, 0), (x + 16, 511)], fill=(138, 148, 164), width=2)
    sdraw.rectangle([0, 0, 511, 26], fill=(95, 108, 128))
    sdraw.rectangle([0, 484, 511, 511], fill=(78, 89, 108))
    sdraw.rectangle([0, 228, 511, 264], fill=(250, 204, 21))
    steel.save(TEXTURES_DIR / "container_panel.png")
    created.append("container_panel.png")

    # 5. Mystery Crate Texture (256x256)
    crate = Image.new("RGB", (256, 256), (242, 168, 48))
    cdraw = ImageDraw.Draw(crate)
    cdraw.rectangle([0, 0, 255, 255], outline=(104, 58, 22), width=18)
    cdraw.line([(16, 16), (240, 240)], fill=(130, 74, 30), width=12)
    cdraw.line([(240, 16), (16, 240)], fill=(130, 74, 30), width=12)
    cdraw.ellipse([76, 76, 180, 180], fill=(255, 232, 92), outline=(104, 58, 22), width=8)
    crate.save(TEXTURES_DIR / "crate_wood.png")
    created.append("crate_wood.png")

    # 6. Pickup / Spawn Pad Texture (256x256)
    pad = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(pad)
    pdraw.ellipse([12, 12, 244, 244], fill=(26, 36, 56, 215), outline=(80, 224, 255, 255), width=12)
    pdraw.ellipse([48, 48, 208, 208], outline=(255, 220, 64, 235), width=8)
    pad.save(TEXTURES_DIR / "hazard_pad.png")
    created.append("hazard_pad.png")

    # 7. Soft Radial Ground Contact Shadow Texture (128x128)
    shadow = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    sh_draw = ImageDraw.Draw(shadow)
    for r in range(60, 0, -2):
        alpha = int(155 * ((1.0 - (r / 60.0)) ** 1.6))
        sh_draw.ellipse([64 - r, 64 - r, 64 + r, 64 + r], fill=(8, 12, 20, alpha))
    shadow.save(TEXTURES_DIR / "contact_shadow.png")
    created.append("contact_shadow.png")

    return created


def build_icons() -> list[str]:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    svgs: dict[str, str] = {
        "favicon.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
            '<rect width="64" height="64" rx="14" fill="#1e293b"/>'
            '<path d="M10 38l6-14h32l6 14v10H10z" fill="#ff4d3d" stroke="#fff" stroke-width="3"/>'
            '<circle cx="20" cy="48" r="7" fill="#ffd43b" stroke="#111" stroke-width="3"/>'
            '<circle cx="44" cy="48" r="7" fill="#ffd43b" stroke="#111" stroke-width="3"/>'
            '<path d="M24 24l4-8h10l4 8z" fill="#38bdf8"/>'
            "</svg>"
        ),
        "blaster.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">'
            '<rect x="6" y="18" width="28" height="12" rx="4" fill="#38bdf8"/>'
            '<rect x="30" y="21" width="12" height="6" rx="2" fill="#facc15"/>'
            '<rect x="12" y="28" width="8" height="10" rx="2" fill="#1e293b"/>'
            "</svg>"
        ),
        "rocket.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">'
            '<path d="M8 30L30 8l10 10-22 22z" fill="#fb923c" stroke="#fff" stroke-width="2"/>'
            '<path d="M30 8l10 2-2 10z" fill="#ef4444"/>'
            '<circle cx="14" cy="34" r="5" fill="#fde047"/>'
            "</svg>"
        ),
        "bomb.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">'
            '<circle cx="22" cy="28" r="14" fill="#1e293b" stroke="#f8fafc" stroke-width="2"/>'
            '<rect x="19" y="10" width="6" height="6" fill="#ef4444"/>'
            '<path d="M25 11l8-6" stroke="#facc15" stroke-width="3" stroke-linecap="round"/>'
            '<circle cx="35" cy="5" r="3" fill="#fb923c"/>'
            "</svg>"
        ),
        "boost.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">'
            '<path d="M26 4L10 26h12l-2 18 18-24H26z" fill="#facc15" stroke="#fff" stroke-width="2"/>'
            "</svg>"
        ),
        "shield.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">'
            '<path d="M24 4L8 10v14c0 10 7 17 16 20 9-3 16-10 16-20V10z" fill="#38bdf8" stroke="#fff" stroke-width="2.5"/>'
            "</svg>"
        ),
        "health.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">'
            '<rect x="19" y="8" width="10" height="32" rx="3" fill="#4ade80"/>'
            '<rect x="8" y="19" width="32" height="10" rx="3" fill="#4ade80"/>'
            "</svg>"
        ),
        "upgrade.svg": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">'
            '<path d="M24 4l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#e879f9" stroke="#fff" stroke-width="2"/>'
            "</svg>"
        ),
    }
    for filename, content in svgs.items():
        (ICONS_DIR / filename).write_text(content, encoding="utf-8")
    return list(svgs.keys())


def ensure_sounds_placeholder() -> None:
    SOUNDS_DIR.mkdir(parents=True, exist_ok=True)
    readme = SOUNDS_DIR / "README.txt"
    readme.write_text(
        "Smash Cars Arena synthesizes zero-latency arcade sound effects via the Web Audio API (src/audio.js).\n"
        "Optional custom .wav/.ogg overrides can be placed in this folder.\n",
        encoding="utf-8",
    )


def verify_glb(path: Path) -> None:
    data = path.read_bytes()
    magic, version, length = struct.unpack("<4sII", data[:12])
    if magic != b"glTF" or version != 2 or length != len(data):
        raise ValueError(f"Invalid GLB header in {path}")


def main() -> None:
    model_stats = build_models()
    for name in model_stats:
        verify_glb(MODELS_DIR / name)
    textures = build_textures()
    icons = build_icons()
    ensure_sounds_placeholder()

    print("Generated GLB models:")
    for name, (verts, tris) in model_stats.items():
        size = (MODELS_DIR / name).stat().st_size
        print(f"  - {name}: {verts} verts, {tris} tris, {size} bytes")
    print(f"Generated textures: {', '.join(textures)}")
    print(f"Generated icons: {', '.join(icons)}")


if __name__ == "__main__":
    main()
