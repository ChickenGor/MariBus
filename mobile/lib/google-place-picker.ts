import { apiBase, validPlace, type Place } from './journeys';

export type GooglePickerRequest={query:string;requestId:string;field:'from'|'to';autocomplete?:boolean};
export function pickerUrl(request:GooglePickerRequest,base?:string){
  const url=new URL(request.autocomplete?'/static/google-autocomplete.html':'/static/google-place-picker.html',apiBase(base));
  url.search=new URLSearchParams({q:request.query.slice(0,200),request:request.requestId}).toString();
  return url.href;
}
// Android's WEB_MESSAGE_LISTENER supplies sourceOrigin, while iOS/legacy
// Android supply the full document URL. Navigation stays locked to the page;
// the per-query nonce still authenticates every accepted bridge message.
export function pickerSource(sourceUrl:string,expectedUrl:string):boolean{
  if(sourceUrl===expectedUrl)return true;
  try{const source=new URL(sourceUrl),expected=new URL(expectedUrl);
    return source.origin===expected.origin&&source.pathname==='/'&&!source.search&&!source.hash&&!source.username&&!source.password;
  }catch{return false;}
}
export function pickerSelection(raw:string,sourceUrl:string,expectedUrl:string,requestId:string,now=Date.now()):Place|null{
  if(raw.length>4096||!pickerSource(sourceUrl,expectedUrl))return null;
  try{
    const p=JSON.parse(raw);
    if(p?.type!=='google-place'||p.requestId!==requestId||typeof p.id!=='string'||!/^[A-Za-z0-9_-]{5,256}$/.test(p.id)||typeof p.name!=='string')return null;
    const autocomplete=new URL(expectedUrl).pathname==='/static/google-autocomplete.html';
    if(autocomplete&&(typeof p.userLabel!=='string'||!p.userLabel.trim()))return null;
    const value={id:`google:${p.id}`,name:p.name.trim().slice(0,200),lat:p.lat,lng:p.lng,kind:'place' as const,source:autocomplete?'google-autocomplete' as const:'google-ui-kit' as const,...(autocomplete?{userLabel:p.userLabel.trim().slice(0,200)}:{}),expiresAt:now+30*86400000};
    return validPlace(value)&&Math.abs(value.lat)<=85?value:null;
  }catch{return null;}
}
