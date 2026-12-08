pm.test('HTTP 200',()=>pm.response.to.have.status(200));
const data=pm.response.json();
pm.test('Rail journeys returned',()=>{pm.expect(data.success).to.equal(true);pm.expect(data.data.length).to.be.above(0);});
pm.test('SPL frequency estimates preserve provenance',()=>{
  const spl=data.data.filter(j=>j.route_short_name==='SPL');
  pm.expect(spl.length).to.be.above(0);
  for(const j of spl){pm.expect(j.timing_source).to.equal('frequency_estimate');pm.expect(j.headway_seconds).to.be.above(0);pm.expect(j.departure_time).to.match(/^12:/);}
});
