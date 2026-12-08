pm.test('Walking preview responds successfully',()=>pm.response.to.have.status(200));
const body=pm.response.json();
pm.test('Pedestrian result has source and measured estimates',()=>{
 pm.expect(body.success).to.equal(true);
 pm.expect(['osm','osm+community']).to.include(body.data.source);
 pm.expect(['osrm','openrouteservice']).to.include(body.data.provider);
 pm.expect(body.data.distance_m).to.be.above(0);
 pm.expect(body.data.duration_seconds).to.be.above(0);
});
pm.test('Walking segments preserve provenance and GeoJSON order',()=>{
 pm.expect(body.data.segments.length).to.be.above(0);
 for(const s of body.data.segments){
  pm.expect(['osm','community','gap']).to.include(s.kind);
  for(const p of s.coordinates){pm.expect(Math.abs(p[0])).to.be.at.most(180);pm.expect(Math.abs(p[1])).to.be.at.most(85);}
 }
});
