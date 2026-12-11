"""Fetch four OSM route relations and export display-only track geometry."""

import json
from pathlib import Path
from urllib.request import Request, urlopen

ROUTES = [
    ("KTM2", "Tanjung Malim–Port Klang", 9984969, "2", "#DC2420", 6),
    ("KTM1", "Batu Caves–Pulau Sebang", 9985624, "1", "#3C5A9F", 3),
    ("ERL6", "KLIA Ekspres", 8119878, "6", "#882A85", 7),
    ("ERL7", "KLIA Transit", 8119876, "7", "#139593", 3),
]
OUTPUT = Path(__file__).resolve().parents[1] / "assets" / "home-commuter-rail.json"


def fetch(route):
    key, name, relation_id, ref, color, width = route
    url = f"https://api.openstreetmap.org/api/0.6/relation/{relation_id}/full.json"
    with urlopen(Request(url, headers={"User-Agent": "MariBus rail overlay exporter"}), timeout=30) as response:
        elements = json.load(response)["elements"]
    indexed = {(element["type"], element["id"]): element for element in elements}
    relation = indexed["relation", relation_id]
    if relation["tags"].get("ref") != ref or relation["tags"].get("route") != "train":
        raise ValueError(f"Unexpected route relation: {relation_id}")

    def coord(node_id):
        node = indexed["node", node_id]
        return [round(node["lat"], 6), round(node["lon"], 6)]

    ways = [indexed["way", m["ref"]]["nodes"] for m in relation["members"] if m["type"] == "way" and not m["role"]]
    paths = []
    for index, way in enumerate(ways):
        if paths and paths[-1][-1] in (way[0], way[-1]):
            oriented = way if paths[-1][-1] == way[0] else way[::-1]
            paths[-1].extend(oriented[1:])
            continue
        # OSM relations can omit a connector. Preserve gaps instead of drawing across them.
        next_way = ways[index + 1] if index + 1 < len(ways) else []
        paths.append(list(way[::-1] if next_way and way[0] in (next_way[0], next_way[-1]) else way))
    stations = []
    for member in relation["members"]:
        if member["type"] != "node" or member["role"] != "stop":
            continue
        node_id = member["ref"]
        tags = indexed["node", node_id].get("tags", {})
        title = tags.get("name:en") or tags.get("name")
        if title:
            stations.append([title, *coord(node_id)])
    if sum(map(len, paths)) < 100 or len(stations) < 3:
        raise ValueError(f"Incomplete overlay for {name}")
    print(f"{name}: {len(paths)} paths, {len(stations)} named stops")
    return dict(id=key, name=name, color=color, width=width, relation=relation_id,
                paths=[[coord(node_id) for node_id in path] for path in paths], stations=stations)


if __name__ == "__main__":
    routes = [fetch(route) for route in ROUTES]
    OUTPUT.write_text("[\n" + ",\n".join(json.dumps(route, separators=(",", ":")) for route in routes) + "\n]\n",
                      encoding="utf-8")
