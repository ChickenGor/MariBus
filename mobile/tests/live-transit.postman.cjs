pm.test('HTTP 200', () => pm.response.to.have.status(200));
const body = pm.response.json();
pm.test('MariBus success array contract', () => {
  pm.expect(body.success).to.equal(true);
  pm.expect(body.data).to.be.an('array');
});
if (pm.request.url.toString().includes('/api/stops')) {
  pm.test('Known Puchong station is searchable with valid coordinates', () => {
    pm.expect(body.data.length).to.be.above(0);
    for (const stop of body.data) {
      pm.expect(stop.stop_id).to.be.a('string');
      pm.expect(stop.stop_name).to.be.a('string');
      pm.expect(Number(stop.stop_lat)).to.be.within(-90, 90);
      pm.expect(Number(stop.stop_lon)).to.be.within(-180, 180);
    }
  });
} else {
  if (pm.request.url.toString().includes('rapid-bus-kl')) pm.test('Noon bus positive control returns journeys', () => pm.expect(body.data.length).to.be.above(0));
  pm.test('Returned journeys match native result requirements', () => {
    for (const j of body.data) {
      pm.expect(j.total_minutes).to.be.a('number');
      pm.expect(j.walk_minutes).to.be.a('number');
      pm.expect(j.departure_time).to.match(/^-?\d+:\d{2}(:\d{2})?$/);
      pm.expect(j.arrival_time).to.match(/^-?\d+:\d{2}(:\d{2})?$/);
      pm.expect(j.from_stop.stop_name).to.be.a('string');
      pm.expect(j.to_stop.distance_m).to.be.a('number');
    }
  });
  console.log('Returned scheduled journeys:', body.data.length, '(zero does not verify route coverage)');
}
