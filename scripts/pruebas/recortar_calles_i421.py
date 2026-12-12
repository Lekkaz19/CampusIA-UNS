"""Recorta el contexto visual OSM con Shapely y pyproj (disponibles en QGIS)."""

import json
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import shape
from shapely.ops import transform


def clip_streets(context, margin_m=120):
    project = Transformer.from_crs(4326, 32717, always_xy=True).transform
    unproject = Transformer.from_crs(32717, 4326, always_xy=True).transform
    campus, = (shape(feature["geometry"]) for feature in context["features"]
               if feature["properties"]["kind"] == "campus")
    buffer = transform(project, campus).buffer(margin_m)
    streets = []
    for feature in context["features"]:
        if feature["properties"]["kind"] != "street":
            continue
        clipped = transform(project, shape(feature["geometry"])).intersection(buffer)
        if clipped.is_empty:
            continue
        parts = getattr(clipped, "geoms", [clipped])
        for index, part in enumerate(parts):
            if part.geom_type != "LineString" or not part.length:
                continue
            coords = [[round(x, 8), round(y, 8)] for x, y in transform(unproject, part).coords]
            streets.append({**feature, "id": f"{feature['id']}:{index}",
                            "geometry": {"type": "LineString", "coordinates": coords}})
    return {"type": "FeatureCollection", "features": streets}


if __name__ == "__main__":
    directory = Path(__file__).resolve().parents[2] / "assets" / "cartografia"
    source = json.loads((directory / "entorno-osm.json").read_text(encoding="utf-8"))
    derived = clip_streets(source)
    (directory / "calles-entorno-recortadas.json").write_text(
        json.dumps(derived, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"{len(derived['features'])} segmentos de contexto visual")
