"""Genera los PNG nativos a partir de los Ionicons incluidos en Expo."""
import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ICONS = ROOT / "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons"
OUTPUT = ROOT / "assets/marcadores"
OUTPUT.mkdir(parents=True, exist_ok=True)
glyphs = json.loads((ICONS / "glyphmaps/Ionicons.json").read_text("utf8"))
font = ICONS / "Fonts/Ionicons.ttf"
bold = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts/arialbd.ttf"
variants = {
    "access": ("log-in-outline", "#183B63"),
    "classroom": ("school-outline", "#B3132B"),
    "building": ("business-outline", "#183B63"),
    "lab": ("flask-outline", "#21856A"),
    "library": ("book-outline", "#183B63"),
    "office": ("briefcase-outline", "#9A5C0A"),
    "service": ("information-circle-outline", "#21856A"),
    "sport": ("football-outline", "#21856A"),
    "food": ("restaurant-outline", "#9A5C0A"),
    "restroom": ("water-outline", "#21856A"),
    "culture": ("easel-outline", "#B3132B"),
    "location": ("location-outline", "#183B63"),
    "origin": ("ellipse", "#657386"),
    "destination": ("flag", "#B3132B"),
    "pedestrian": ("walk", "#1769D2"),
}


def marker(name, text, typeface, color, size, font_size):
    for density in (1, 2, 3):
        upscale = density * 3
        edge = size * upscale
        canvas = Image.new("RGBA", (edge, edge))
        draw = ImageDraw.Draw(canvas)
        inset = upscale
        draw.ellipse((inset, inset, edge - inset - 1, edge - inset - 1), fill=color,
                     outline="white", width=2 * upscale)
        face = ImageFont.truetype(str(typeface), font_size * upscale)
        x1, y1, x2, y2 = draw.textbbox((0, 0), text, font=face)
        draw.text(((edge - x1 - x2) / 2, (edge - y1 - y2) / 2), text, fill="white", font=face)
        name_suffix = "" if density == 1 else f"@{density}x"
        canvas.resize((size * density, size * density), Image.Resampling.LANCZOS).save(
            OUTPUT / f"{name}{name_suffix}.png", optimize=True)


for key, (glyph, color) in variants.items():
    size = 22 if key == "origin" else 36 if key in ("destination", "pedestrian") else 30
    marker(key, chr(glyphs[glyph]), font, color, size, 8 if key == "origin" else 17)
for count in range(2, 35):
    marker(f"cluster_{count}", str(count), bold, "#183B63", 37, 16)
marker("cluster_more", "+", bold, "#183B63", 37, 17)
