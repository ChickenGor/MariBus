"""Merge explicitly reviewed MariBus paths into a private OSM graph input.

Never uploads to OpenStreetMap or changes the source extract. Use --audit first.
Requires the optional requirements-otp.txt dependencies.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path


ID_BASE = 1_000_000_000_000_000


def metres(a, b):
    lat = math.radians((a[0] + b[0]) / 2)
    return math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * math.cos(lat))


def project(origin, a, b):
    scale = math.cos(math.radians(origin[0]))
    dx, dy = (b[1] - a[1]) * scale, b[0] - a[0]
    length = dx * dx + dy * dy
    fraction = max(0, min(1, ((origin[1] - a[1]) * scale * dx + (origin[0] - a[0]) * dy) / length)) if length else 0
    snapped = (a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction)
    return metres(origin, snapped), fraction, snapped


def point(value):
    pair = (float(value['lat']), float(value['lng']))
    if not all(math.isfinite(x) for x in pair) or not (-90 <= pair[0] <= 90 and -180 <= pair[1] <= 180):
        raise ValueError('Invalid path coordinate')
    return pair


def synthetic_id(key):
    return ID_BASE + int(hashlib.sha256(key.encode()).hexdigest()[:12], 16)


def file_hash(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def walkable(tags):
    highway = tags.get('highway', '')
    return (highway in {'footway', 'path', 'pedestrian', 'steps', 'living_street',
                        'residential', 'service', 'unclassified', 'tertiary', 'secondary', 'primary'}
            and tags.get('foot') not in {'no', 'private'}
            and (tags.get('access') not in {'no', 'private'} or tags.get('foot') in {'yes', 'designated', 'permissive'}))


def path_tags(path):
    attributes = set(path.get('pathAttributes') or []) | {path.get('pathType', 'footpath')}
    if attributes & {'entrance', 'exit', 'mall_entrance', 'mall_exit'}:
        raise ValueError(f"{path['id']}: point features cannot be imported as walking ways")
    tags = {'highway':'steps' if attributes & {'stairs', 'escalator'} else 'footway',
            'foot':'yes', 'motor_vehicle':'no', 'bicycle':'no',
            'name':path.get('name') or 'MariBus walking path', 'maribus:path_id':path['id']}
    if attributes & {'bridge', 'pedestrian_bridge'}:
        tags['bridge'] = 'yes'
    if attributes & {'covered', 'covered_walkway'} or path.get('covered') is True:
        tags['covered'] = 'yes'
    if 'escalator' in attributes:
        tags['conveying'] = 'yes'
    if path.get('layer') is not None:
        layer = str(path['layer'])
        if layer not in {str(x) for x in range(-5, 6)}:
            raise ValueError('Invalid reviewed layer')
        tags['layer'] = layer
    return tags


def read_street_nodes(osmium, source, paths, segments=None):
    """Keep nearby nodes only, then check membership in walkable street ways."""
    bounds = []
    for path in paths:
        coords = [point(p) for p in path.get('points', [])]
        if coords:
            bounds.append((min(p[0] for p in coords) - .0003, max(p[0] for p in coords) + .0003,
                           min(p[1] for p in coords) - .0003, max(p[1] for p in coords) + .0003))
    streets = {}
    overall = (min((b[0] for b in bounds), default=0), max((b[1] for b in bounds), default=0),
               min((b[2] for b in bounds), default=0), max((b[3] for b in bounds), default=0))

    # Cache locations in native code and only cross into Python for highway
    # ways, instead of invoking Python for every node in the regional extract.
    processor = (osmium.FileProcessor(str(source)).with_locations('flex_mem')
                 .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
                 .with_filter(osmium.filter.KeyFilter('highway')))
    for way in processor:
        if way.id >= ID_BASE:
            raise ValueError('Source uses reserved MariBus way IDs')
        tags = dict(way.tags)
        if not walkable(tags):
            continue
        previous = None
        for index, node in enumerate(way.nodes):
            if node.ref >= ID_BASE:
                raise ValueError('Source uses reserved MariBus node IDs')
            if not node.location.valid():
                previous = None
                continue
            lat, lng = node.location.lat, node.location.lon
            if segments is not None and previous is not None:
                previous_ref, previous_point = previous
                a, b = previous_point, (lat, lng)
                if (max(a[0], b[0]) >= overall[0] and min(a[0], b[0]) <= overall[1]
                        and max(a[1], b[1]) >= overall[2] and min(a[1], b[1]) <= overall[3]
                        and any(max(a[0], b[0]) >= low and min(a[0], b[0]) <= high
                                and max(a[1], b[1]) >= left and min(a[1], b[1]) <= right
                                for low, high, left, right in bounds)):
                    segments[(way.id, index - 1)] = {'points':[a, b], 'node_refs':[previous_ref, node.ref],
                        'highway':tags['highway'], 'bridge':tags.get('bridge', ''), 'layer':tags.get('layer', '0')}
            previous = (node.ref, (lat, lng))
            if (overall[0] <= lat <= overall[1] and overall[2] <= lng <= overall[3]
                    and any(a <= lat <= b and c <= lng <= d for a, b, c, d in bounds)):
                streets[node.ref] = {'point':(lat, lng), 'way_id':way.id,
                                     'highway':tags['highway'], 'bridge':tags.get('bridge', ''),
                                     'layer':tags.get('layer', '0')}
    return streets


def audit(paths, streets, segments=None):
    result = []
    for path in paths:
        endpoints = []
        for index in sorted({0, len(path.get('points', [])) - 1}):
            if index < 0:
                continue
            origin = point(path['points'][index])
            candidates = sorted((dict(node_id=node, distance_m=round(metres(origin, data['point']), 2), **data)
                                 for node, data in streets.items() if metres(origin, data['point']) <= 15),
                                key=lambda item:item['distance_m'])[:5]
            segment_candidates = []
            for (way, segment), data in (segments or {}).items():
                distance, fraction, snapped = project(origin, *data['points'])
                if distance <= 15 and 0 < fraction < 1:
                    segment_candidates.append({'way_id':way, 'segment_index':segment, 'distance_m':round(distance, 2),
                        'point':snapped, 'highway':data['highway'], 'bridge':data.get('bridge', ''), 'layer':data.get('layer', '0')})
            segment_candidates.sort(key=lambda item:item['distance_m'])
            endpoints.append({'point_index':index, 'candidates':candidates, 'segment_candidates':segment_candidates[:5]})
        result.append({'path_id':path['id'], 'name':path.get('name', ''), 'status':path.get('status', ''),
                       'path_type':path.get('pathType', ''), 'endpoints':endpoints})
    return {'note':'Candidates require review of access, bridge level and actual connection. No automatic joining.', 'paths':result}


def build_overlay(paths, review, streets, segments=None):
    ids = review.get('approved_path_ids', [])
    if not ids or len(set(ids)) != len(ids):
        raise ValueError('Review must contain unique approved_path_ids')
    available = {p['id']:p for p in paths}
    selected = {}
    nodes, ways, refs, parents = {}, {}, {}, {key:key for key in ids}

    def root(key):
        while parents[key] != key:
            key = parents[key]
        return key

    for key in ids:
        path = available.get(key)
        if not path or path.get('status') not in {'published', 'verified'}:
            raise ValueError(f'{key}: missing or unpublished path')
        coords = [point(p) for p in path.get('points', [])]
        if len(coords) < 2 or any(metres(a, b) < .05 for a, b in zip(coords, coords[1:])):
            raise ValueError(f'{key}: at least two distinct consecutive points required')
        if any(metres(a, b) > 1000 for a, b in zip(coords, coords[1:])):
            raise ValueError(f'{key}: segment over 1 km requires correction before import')
        selected[key] = path
        refs[key] = [synthetic_id(f'node:{key}:{i}') for i in range(len(coords))]
        nodes.update(zip(refs[key], coords))
        ways[key] = path_tags(path)
    if len(nodes) != sum(len(ref) for ref in refs.values()):
        raise ValueError('Synthetic node ID collision')

    # Preserve explicit saved junctions, including branches into a segment.
    splits = {}
    for key, path in selected.items():
        for index, value in enumerate(path['points']):
            target = value.get('junctionPathId')
            if not target:
                continue
            if target not in selected or target == key:
                raise ValueError(f'{key}: junction target {target} must also be reviewed')
            origin = point(value)
            coords = [point(p) for p in selected[target]['points']]
            candidates = []
            for segment, (a, b) in enumerate(zip(coords, coords[1:])):
                scale = math.cos(math.radians(origin[0]))
                dx, dy = (b[1] - a[1]) * scale, b[0] - a[0]
                length = dx * dx + dy * dy
                fraction = max(0, min(1, (((origin[1] - a[1]) * scale * dx + (origin[0] - a[0]) * dy) / length))) if length else 0
                snapped = (a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction)
                candidates.append((metres(origin, snapped), segment, fraction))
            distance, segment, fraction = min(candidates)
            if distance > .5:
                raise ValueError(f'{key}: saved junction is {distance:.1f} m from target')
            splits.setdefault((target, segment), []).append((fraction, refs[key][index]))
            parents[root(key)] = root(target)

    substitutions, component_anchors = {}, {}
    base_splits = {}
    for anchor in review.get('osm_anchors', []):
        key, index = anchor['path_id'], anchor['point_index']
        if key not in selected or not isinstance(index, int) or not 0 <= index < len(refs[key]):
            raise ValueError('Anchor refers to an unreviewed path or invalid point index')
        original = refs[key][index]
        if 'osm_node_id' in anchor:
            if 'osm_way_id' in anchor or 'segment_index' in anchor:
                raise ValueError('Anchor must select either a node or a segment')
            node = anchor['osm_node_id']
            if node not in streets:
                raise ValueError(f'{node}: anchor is not on an allowed OSM street')
            target = streets[node]['point']
        else:
            segment_key = (anchor['osm_way_id'], anchor['segment_index'])
            segment = (segments or {}).get(segment_key)
            if not segment:
                raise ValueError('Segment anchor is not on an allowed OSM street')
            _, fraction, target = project(nodes[original], *segment['points'])
            if not 0 < fraction < 1:
                raise ValueError('Segment anchor projects onto an existing endpoint; review a node anchor instead')
            node = synthetic_id(f'osm-split:{segment_key}:{target[0]:.8f}:{target[1]:.8f}')
            if node in nodes and metres(nodes[node], target) > .01:
                raise ValueError('Synthetic split-node collision')
            nodes[node] = target
            base_splits.setdefault(segment_key[0], {}).setdefault(segment_key[1], []).append((fraction, node, segment['node_refs']))
        if metres(nodes[original], target) > 15:
            raise ValueError(f'{key}: OSM anchor exceeds 15 m; extend or correct the path')
        if original in substitutions and substitutions[original] != node:
            raise ValueError('Conflicting anchors for one path point')
        substitutions[original] = node
        component_anchors.setdefault(root(key), set()).add(node)
    for key in selected:
        if len(component_anchors.get(root(key), set())) < 2:
            raise ValueError(f'{key}: connected component needs two distinct reviewed OSM anchors')

    output_ways = []
    for key, original in refs.items():
        expanded = []
        for index, node in enumerate(original):
            expanded.append(node)
            expanded.extend(ref for _, ref in sorted(splits.get((key, index), [])))
        expanded = [substitutions.get(node, node) for node in expanded]
        expanded = [node for i, node in enumerate(expanded) if i == 0 or node != expanded[i - 1]]
        output_ways.append((synthetic_id(f'way:{key}'), expanded, ways[key]))
    used = {node for _, way, _ in output_ways for node in way if node >= ID_BASE}
    if len({way[0] for way in output_ways}) != len(output_ways):
        raise ValueError('Synthetic way ID collision')
    # Segment instructions travel with the overlay, separate from new ways.
    # Keep the original two-value return for existing node-only callers.
    if segments is not None:
        return {node:nodes[node] for node in used}, output_ways, base_splits
    return {node:nodes[node] for node in used}, output_ways


def merge(osmium, source, destination, nodes, ways, base_splits=None):
    if source.resolve() == destination.resolve():
        raise ValueError('Output must not replace the source extract')
    if destination.exists():
        raise ValueError('Output already exists; choose a new filename')
    temporary = destination.with_name(f'.{destination.stem}.part{destination.suffix}')
    try:
        with osmium.SimpleWriter(str(temporary), overwrite=True) as writer:
            remaining = set(base_splits or {})
            # Three streaming passes preserve nodes -> ways -> relations order.
            for entity in osmium.FileProcessor(str(source), osmium.osm.NODE):
                if entity.id >= ID_BASE:
                    raise ValueError('Source uses reserved MariBus node IDs')
                writer.add_node(entity)
            for node, (lat, lng) in sorted(nodes.items()):
                writer.add_node(osmium.osm.mutable.Node(id=node, version=1, location=(lng, lat)))
            for entity in osmium.FileProcessor(str(source), osmium.osm.WAY):
                splits = (base_splits or {}).get(entity.id)
                if not splits:
                    writer.add_way(entity)
                    continue
                remaining.discard(entity.id)
                original = [node.ref for node in entity.nodes]
                if any(not isinstance(index, int) or not 0 <= index < len(original) - 1 for index in splits):
                    raise ValueError('Invalid OSM segment index')
                expanded = []
                for index, ref in enumerate(original):
                    expanded.append(ref)
                    added = set()
                    for _, node, expected in sorted(splits.get(index, [])):
                        if original[index:index + 2] != list(expected):
                            raise ValueError('OSM segment changed since connection review')
                        if node not in added:
                            expanded.append(node)
                            added.add(node)
                writer.add_way(entity.replace(nodes=expanded))
            if remaining:
                raise ValueError('Reviewed OSM way was not found in source')
            for way, refs, tags in sorted(ways):
                writer.add_way(osmium.osm.mutable.Way(id=way, version=1, nodes=refs, tags=tags))
            for entity in osmium.FileProcessor(str(source), osmium.osm.RELATION):
                writer.add_relation(entity)
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--paths-json', required=True, type=Path, help='Local snapshot of saved path objects, including id')
    parser.add_argument('--osm-input', required=True, type=Path)
    parser.add_argument('--report', required=True, type=Path)
    parser.add_argument('--audit', action='store_true')
    parser.add_argument('--review-json', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    try:
        import osmium
        inputs = {args.paths_json.resolve(), args.osm_input.resolve()}
        if args.review_json:
            inputs.add(args.review_json.resolve())
        if args.report.resolve() in inputs or (args.output and args.report.resolve() == args.output.resolve()):
            raise ValueError('Report must be separate from input and graph files')
        paths = json.loads(args.paths_json.read_text(encoding='utf-8-sig'))
        if not isinstance(paths, list) or len({p['id'] for p in paths}) != len(paths):
            raise ValueError('Path snapshot must be a list with unique IDs')
        segments = {}
        streets = read_street_nodes(osmium, args.osm_input, paths, segments)
        report = audit(paths, streets, segments)
        report.update(snapshot_sha256=file_hash(args.paths_json), osm_sha256=file_hash(args.osm_input))
        if not args.audit:
            if not args.review_json or not args.output:
                raise ValueError('Import requires --review-json and --output; use --audit to inspect connections')
            review = json.loads(args.review_json.read_text(encoding='utf-8-sig'))
            if not isinstance(review, dict):
                raise ValueError('Review must be a JSON object')
            if any(review.get(key) != report[key] for key in ('snapshot_sha256', 'osm_sha256')):
                raise ValueError('Review hashes do not match these inputs; audit and review the current snapshot and OSM extract')
            nodes, ways, base_splits = build_overlay(paths, review, streets, segments)
            merge(osmium, args.osm_input, args.output, nodes, ways, base_splits)
            report.update(imported_path_ids=review['approved_path_ids'], added_nodes=len(nodes), added_ways=len(ways),
                          split_osm_ways=len(base_splits), output=str(args.output), snapshot_sha256=hashlib.sha256(args.paths_json.read_bytes()).hexdigest())
        args.report.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
        print(f"{'Audit' if args.audit else 'Import'} complete: {args.report}")
    except (ValueError, KeyError, TypeError, OSError, ImportError) as error:
        parser.exit(1, f'Walking import failed: {error}\n')


if __name__ == '__main__':
    main()
