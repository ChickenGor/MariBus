import { apiBase, validPlace, type Place } from './journeys';

export type GooglePickerRequest={query:string;requestId:string;field:'from'|'to'};
export function pickerUrl(request:GooglePickerRequest,base?:string){
  const url=new URL('/static/google-place-picker.html',apiBase(base));
  url.search=new URLSearchParams({q:request.query.slice(0,200),request:request.requestId}).toString();
  return url.href;
}
export function pickerSelection(raw:string,sourceUrl:string,expectedUrl:string,requestId:string,now=Date.now()):Place|null{
  if(raw.length>4096||sourceUrl!==expectedUrl)return null;
  try{
    const p=JSON.parse(raw);
    if(p?.type!=='google-place'||p.requestId!==requestId||typeof p.id!=='string'||!/^[A-Za-z0-9_-]{5,256}$/.test(p.id)||typeof p.name!=='string')return null;
    const value={id:`google:${p.id}`,name:p.name.trim().slice(0,200),lat:p.lat,lng:p.lng,kind:'place' as const,source:'google-ui-kit' as const,expiresAt:now+30*86400000};
    return validPlace(value)&&Math.abs(value.lat)<=85?value:null;
  }catch{return null;}
}
