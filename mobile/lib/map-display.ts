type Point = { latitude: number; longitude: number };

// Round only the displayed route. Timing, GPS and station coordinates use the source geometry.
export function smoothSelectedPath(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const result = [points[0]];
  for (let index = 1; index < points.length - 1; index++) {
    const [a,b,c] = [points[index-1],points[index],points[index+1]];
    const scale = Math.cos(b.latitude * Math.PI / 180);
    const distance = (point: Point) => Math.hypot(point.latitude-b.latitude,(point.longitude-b.longitude)*scale)*111195;
    const before=distance(a),after=distance(c);
    const dot=((b.latitude-a.latitude)*(c.latitude-b.latitude)+(b.longitude-a.longitude)*(c.longitude-b.longitude)*scale**2)*111195**2/(before*after);
    if (Math.min(before,after)<1 || dot > .995 || dot < -.95) { result.push(b); continue; }
    const radius=Math.min(8,before*.15,after*.15);
    const move=(key:keyof Point,t:number)=>{
      const start=b[key]+(a[key]-b[key])*radius/before;
      const end=b[key]+(c[key]-b[key])*radius/after;
      return (1-t)**2*start+2*(1-t)*t*b[key]+t*t*end;
    };
    for (const t of [0,.25,.5,.75,1]) result.push({latitude:move('latitude',t),longitude:move('longitude',t)});
  }
  return [...result,points[points.length-1]];
}
