# MariBus OpenTripPlanner

This directory contains the checked-in OpenTripPlanner configuration. GTFS, OSM, and generated graph files are intentionally ignored by Git.

1. Prepare official transit and street data from the repository root:

   ```powershell
   .venv\Scripts\python.exe prepare_otp_data.py --with-osm
   ```

2. Build the graph with the pinned OTP 2.10.0 release:

   ```powershell
   docker run --rm -e JAVA_TOOL_OPTIONS=-Xmx6g -v "${PWD}/otp:/var/opentripplanner" docker.io/opentripplanner/opentripplanner:2.10.0 --abortOnUnknownConfig --build --save
   ```

3. Start OpenTripPlanner:

   ```powershell
   docker run --rm -p 127.0.0.1:8080:8080 -e JAVA_TOOL_OPTIONS=-Xmx4g -v "${PWD}/otp:/var/opentripplanner" docker.io/opentripplanner/opentripplanner:2.10.0 --load --serve
   ```

4. Start MariBus in another PowerShell window:

   ```powershell
   $env:GOOGLE_MAPS_API_KEY="your-restricted-browser-key"
   $env:OTP_GRAPHQL_URL="http://localhost:8080/otp/gtfs/v1"
   .venv\Scripts\python.exe app.py
   ```

For production, run OTP as its own memory-optimized service and point `OTP_GRAPHQL_URL` at its private GraphQL endpoint.

For a Java-only local trial, OTP 2.10.0 requires Java 25. Use its shaded JAR with `--abortOnUnknownConfig --build --save otp`, then `--bindAddress 127.0.0.1 --load otp`. This avoids changing the machine's default Java installation. See [trial results](../docs/otp-trial-results.md) for runtime and feed findings. The container commands above require a running Docker engine; only the Java runtime has been exercised locally.

## Trial import of contributed walks

`prepare_otp_walks.py` creates a separate OSM input containing reviewed MariBus paths. It does not upload edits to OpenStreetMap, alter the original extract, or change the deployed planner. Its optional build dependency is separate from Flask:

The build configuration enables `osmDefaults.includeOsmStationEntrances`, supported by the pinned OTP 2.10.0 release, so mapped station entrances are considered in future graph builds. This does not create missing entrances or prove an entrance is connected to the pedestrian network.

```powershell
python -m pip install -r requirements-otp.txt
python prepare_otp_walks.py --paths-json otp/walking-paths.snapshot.json --osm-input otp/malaysia-singapore-brunei.osm.pbf --audit --report otp/walking-audit.json
```

The input snapshot is a JSON array of saved path objects with their Firestore document `id`, `status`, `points` and path attributes. It must be downloaded from the configured MariBus collection using its existing read permissions. Never include credentials. Snapshots and generated reports are ignored by Git.

Audit lists up to five walkable OSM node candidates within 15 m of each endpoint. These are suggestions, not confirmed connections. Check the actual walkway, side of the road, bridge level and access. The importer does not connect arbitrary nearby roads or geometric crossings.

The audit lists existing nodes and `segment_candidates` separately. If a path meets the middle of a street segment, select a reviewed segment anchor. The merge inserts a shared node into the original way's node list without changing its ID, tags or relation memberships. A geometric crossing still requires explicit review; do not redraw a correct path across a barrier just to reach an existing node.

Copy `walking-review.example.json` to a review file. Fill the exact `snapshot_sha256` and `osm_sha256` from the audit, explicitly list approved path IDs, and add anchors:

```json
{
  "snapshot_sha256": "hash from the current audit",
  "osm_sha256": "hash from the current audit",
  "approved_path_ids": ["reviewed-path-document-id"],
  "osm_anchors": [
    {"path_id":"reviewed-path-document-id", "point_index":0, "osm_node_id":123},
    {"path_id":"reviewed-path-document-id", "point_index":4, "osm_node_id":456}
  ]
}
```

IDs above are examples, not valid local connections. Each connected component needs two distinct reviewed OSM anchors. Explicit `junctionPathId` references split the target path and retain branch connectivity; the referenced path must also be included. Stairs, covered walkways and bridges retain their attributes. Point-only entrance/exit features require a separate station-access model and are rejected as walking ways. New contributions or changed extracts invalidate the review hashes.

For an anchor inside an OSM segment, replace `osm_node_id` with the audited way ID and its zero-based segment index:

```json
{"path_id":"reviewed-path-document-id", "point_index":0, "osm_way_id":123, "segment_index":2}
```

The segment must belong to an allowed walking street, the projected connection must be within 15 m, and the projection must lie inside the segment. Endpoint projections use a node anchor instead. Multiple reviewed connections on the same segment are inserted in order. Invalid indexes, changed segment endpoints and missing source ways abort the merge.

Create an isolated trial directory and merge to a new filename:

```powershell
New-Item -ItemType Directory -Force otp/walking-trial
python prepare_otp_walks.py --paths-json otp/walking-paths.snapshot.json --osm-input otp/malaysia-singapore-brunei.osm.pbf --review-json otp/walking-review.json --output otp/walking-trial/malaysia-with-walks.osm.pbf --report otp/walking-import-report.json
```

Copy the checked-in OTP configurations and the validated Klang Valley GTFS archives into that trial directory. Build using it as the OTP base directory. Do not put both original and merged OSM extracts in the build directory. Existing output files are never overwritten. Rebuilding the graph is required; editing a Firestore path alone does not update a running OTP graph.

Run the focused importer checks with:

```powershell
python -m unittest discover -s tests -p test_otp_walks.py -q
```

The real PBF merge test is explicitly skipped if the optional dependency is absent. These checks establish file topology, not OTP routing success. Build the trial graph and verify the Alam Sutera walk and SJ735 bridge before enabling it for riders. Keep Google/MariBus fallback until full-route and guidance checks pass.
