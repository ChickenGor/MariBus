pm.test('HTTP 200',()=>pm.response.to.have.status(200));
const body=pm.response.json();
pm.test('Selected rail trip is preserved',()=>{pm.expect(body.success).to.equal(true);pm.expect(body.data.trip.trip_id).to.equal('SPL_MonFri_0');pm.expect(body.data.route.route_id).to.equal('PH');});
pm.test('Stops preserve boarding to alighting order',()=>{const s=body.data.stops;const a=s.findIndex(x=>x.stop_id==='SP25'),b=s.findIndex(x=>x.stop_id==='SP24');pm.expect(a).to.be.at.least(0);pm.expect(b).to.be.above(a);});
pm.test('Transit shape contains valid latitude/longitude',()=>{pm.expect(body.data.shape.length).to.be.above(2);for(const p of body.data.shape){pm.expect(Number(p.lat)).to.be.within(-85,85);pm.expect(Number(p.lon)).to.be.within(-180,180);}});
