import tempfile
import unittest
from pathlib import Path

from prepare_otp_walks import audit, build_overlay, merge, path_tags, read_street_nodes, walkable

try:
    import osmium
except ImportError:
    osmium = None


class WalkingImportTests(unittest.TestCase):
    def setUp(self):
        self.path = {'id':'crossing', 'name':'Station bridge', 'status':'published',
                     'pathType':'pedestrian_bridge', 'pathAttributes':['covered'],
                     'points':[{'lat':3, 'lng':101}, {'lat':3.0005, 'lng':101.0005}, {'lat':3.001, 'lng':101.001}]}
        self.streets = {1:{'point':(3, 101), 'way_id':10, 'highway':'footway'},
                        2:{'point':(3.001, 101.001), 'way_id':11, 'highway':'footway'}}
        self.review = {'approved_path_ids':['crossing'], 'osm_anchors':[
            {'path_id':'crossing', 'point_index':0, 'osm_node_id':1},
            {'path_id':'crossing', 'point_index':2, 'osm_node_id':2}]}

    def test_shared_osm_nodes_and_bridge_tags(self):
        nodes, ways = build_overlay([self.path], self.review, self.streets)
        self.assertEqual(len(nodes), 1)
        self.assertEqual(ways[0][1][0], 1)
        self.assertEqual(ways[0][1][-1], 2)
        self.assertEqual(ways[0][2]['bridge'], 'yes')
        self.assertEqual(ways[0][2]['covered'], 'yes')
        self.assertEqual(ways[0][2]['motor_vehicle'], 'no')

    def test_disconnected_import_rejected(self):
        self.review['osm_anchors'].pop()
        with self.assertRaisesRegex(ValueError, 'two distinct'):
            build_overlay([self.path], self.review, self.streets)

    def test_bad_or_distant_anchor_rejected(self):
        self.review['osm_anchors'][0]['osm_node_id'] = 99
        with self.assertRaisesRegex(ValueError, 'allowed OSM street'):
            build_overlay([self.path], self.review, self.streets)
        self.review['osm_anchors'][0]['osm_node_id'] = 1
        self.streets[1]['point'] = (4, 101)
        with self.assertRaisesRegex(ValueError, 'exceeds 15 m'):
            build_overlay([self.path], self.review, self.streets)

    def test_explicit_branch_splits_target_way(self):
        branch = {'id':'branch', 'status':'published', 'points':[
            {'lat':3.00025, 'lng':101.00025, 'junctionPathId':'crossing'},
            {'lat':3.0003, 'lng':101.0004}]}
        self.review['approved_path_ids'].append('branch')
        nodes, ways = build_overlay([self.path, branch], self.review, self.streets)
        main, fork = ways
        self.assertIn(fork[1][0], main[1])
        self.assertEqual(len(main[1]), 4)
        self.assertEqual(len(nodes), 3)

    def test_unreviewed_branch_target_rejected(self):
        self.path['points'][1]['junctionPathId'] = 'other-path'
        with self.assertRaisesRegex(ValueError, 'must also be reviewed'):
            build_overlay([self.path], self.review, self.streets)

    def test_overlapping_paths_do_not_implicitly_join(self):
        other = dict(self.path, id='different-level')
        self.review['approved_path_ids'].append('different-level')
        with self.assertRaisesRegex(ValueError, 'two distinct'):
            build_overlay([self.path, other], self.review, self.streets)

    def test_reviewed_segment_anchor_shares_node_with_new_way(self):
        segments = {(20, 0):{'points':[(2.9998, 100.9998), (3.0002, 101.0002)],
                              'node_refs':[4, 5], 'highway':'footway'}}
        self.review['osm_anchors'][0] = {'path_id':'crossing', 'point_index':0, 'osm_way_id':20, 'segment_index':0}
        nodes, ways, splits = build_overlay([self.path], self.review, self.streets, segments)
        inserted = ways[0][1][0]
        self.assertIn(inserted, nodes)
        self.assertEqual(splits[20][0][0][1], inserted)
        self.assertAlmostEqual(nodes[inserted][0], 3)
        report = audit([self.path], self.streets, segments)
        self.assertEqual(report['paths'][0]['endpoints'][0]['segment_candidates'][0]['way_id'], 20)

    def test_unavailable_and_distant_segment_rejected(self):
        self.review['osm_anchors'][0] = {'path_id':'crossing', 'point_index':0, 'osm_way_id':20, 'segment_index':0}
        with self.assertRaisesRegex(ValueError, 'allowed OSM street'):
            build_overlay([self.path], self.review, self.streets, {})
        segments = {(20, 0):{'points':[(2.99, 101.01), (3.01, 101.01)], 'node_refs':[4, 5]}}
        with self.assertRaisesRegex(ValueError, 'exceeds 15 m'):
            build_overlay([self.path], self.review, self.streets, segments)

    def test_two_anchors_can_join_the_same_osm_segment(self):
        segments = {(20, 0):{'points':[(2.9998, 100.9998), (3.0012, 101.0012)],
                              'node_refs':[4, 5], 'highway':'footway'}}
        self.review['osm_anchors'] = [
            {'path_id':'crossing', 'point_index':2, 'osm_way_id':20, 'segment_index':0},
            {'path_id':'crossing', 'point_index':0, 'osm_way_id':20, 'segment_index':0}]
        _, ways, splits = build_overlay([self.path], self.review, self.streets, segments)
        ordered = sorted(splits[20][0])
        self.assertEqual([item[1] for item in ordered], [ways[0][1][0], ways[0][1][-1]])

    def test_only_walkable_streets_and_path_geometry(self):
        self.assertFalse(walkable({'highway':'motorway'}))
        self.assertFalse(walkable({'highway':'footway', 'access':'private'}))
        self.assertTrue(walkable({'highway':'footway', 'access':'private', 'foot':'yes'}))
        self.assertEqual(path_tags({'id':'stairs', 'pathType':'stairs'})['highway'], 'steps')
        self.assertEqual(path_tags({'id':'legacy-covered', 'pathType':'covered_walkway'})['covered'], 'yes')
        with self.assertRaisesRegex(ValueError, 'point features'):
            path_tags({'id':'entrance', 'pathType':'entrance'})
        report = audit([self.path], self.streets)
        self.assertEqual(report['paths'][0]['endpoints'][0]['candidates'][0]['node_id'], 1)

    @unittest.skipUnless(osmium, 'Install requirements-otp.txt for the real PBF merge check')
    def test_real_pbf_merge_preserves_base_and_shared_topology(self):
        with tempfile.TemporaryDirectory() as directory:
            source, output = Path(directory) / 'base.osm.pbf', Path(directory) / 'merged.osm.pbf'
            with osmium.SimpleWriter(str(source)) as writer:
                for node, lat, lng in [(1, 3, 101), (2, 3.001, 101.001), (3, 3, 101.002)]:
                    writer.add_node(osmium.osm.mutable.Node(id=node, version=1, location=(lng, lat)))
                writer.add_way(osmium.osm.mutable.Way(id=10, version=1, nodes=[1, 3, 2], tags={'highway':'footway'}))
            streets = read_street_nodes(osmium, source, [self.path])
            nodes, ways = build_overlay([self.path], self.review, streets)
            merge(osmium, source, output, nodes, ways)
            imported = {}
            class Read(osmium.SimpleHandler):
                def way(self, way):
                    imported[way.id] = [node.ref for node in way.nodes]
            Read().apply_file(str(output))
            self.assertEqual(imported[10], [1, 3, 2])
            self.assertEqual(imported[ways[0][0]][0], 1)
            self.assertEqual(imported[ways[0][0]][-1], 2)
            with self.assertRaisesRegex(ValueError, 'already exists'):
                merge(osmium, source, output, nodes, ways)

    @unittest.skipUnless(osmium, 'Install requirements-otp.txt for the real PBF segment check')
    def test_real_pbf_segment_split_preserves_tags_and_relation(self):
        with tempfile.TemporaryDirectory() as directory:
            source, output = Path(directory) / 'base.osm.pbf', Path(directory) / 'merged.osm.pbf'
            with osmium.SimpleWriter(str(source)) as writer:
                for node, lat, lng in [(1, 2.9998, 100.9998), (2, 3.0002, 101.0002), (3, 3.001, 101.001)]:
                    writer.add_node(osmium.osm.mutable.Node(id=node, version=1, location=(lng, lat)))
                writer.add_way(osmium.osm.mutable.Way(id=10, version=1, nodes=[1, 2, 3], tags={'highway':'footway', 'name':'Original walkway'}))
                writer.add_relation(osmium.osm.mutable.Relation(id=12, version=1, members=[('w', 10, '')], tags={'type':'route', 'route':'foot'}))
            segments = {}
            streets = read_street_nodes(osmium, source, [self.path], segments)
            self.review['osm_anchors'] = [
                {'path_id':'crossing', 'point_index':0, 'osm_way_id':10, 'segment_index':0},
                {'path_id':'crossing', 'point_index':2, 'osm_node_id':3}]
            nodes, ways, splits = build_overlay([self.path], self.review, streets, segments)
            merge(osmium, source, output, nodes, ways, splits)
            imported, relations = {}, {}
            class Read(osmium.SimpleHandler):
                def way(self, way):
                    imported[way.id] = ([node.ref for node in way.nodes], dict(way.tags))
                def relation(self, relation):
                    relations[relation.id] = [member.ref for member in relation.members]
            Read().apply_file(str(output))
            self.assertEqual(imported[10][0], [1, ways[0][1][0], 2, 3])
            self.assertEqual(imported[10][1]['name'], 'Original walkway')
            self.assertEqual(relations[12], [10])
            rejected = Path(directory) / 'rejected.osm.pbf'
            with self.assertRaisesRegex(ValueError, 'changed since connection review'):
                merge(osmium, source, rejected, nodes, ways,
                      {10:{0:[(.5, ways[0][1][0], [2, 1])]}})
            self.assertFalse(rejected.exists(), 'failed merge must not publish a partial file')


if __name__ == '__main__':
    unittest.main()
