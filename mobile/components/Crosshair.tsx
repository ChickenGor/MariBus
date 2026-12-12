import Svg, { Circle, Path } from 'react-native-svg';

export function Crosshair({color}:{color:string}){
 return <Svg width={24} height={24} viewBox="0 0 24 24" accessible={false}>
  <Circle cx={12} cy={12} r={7} fill="none" stroke={color} strokeWidth={2}/>
  <Path d="M12 2v5m0 10v5M2 12h5m10 0h5" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round"/>
  <Circle cx={12} cy={12} r={2} fill={color}/>
 </Svg>;
}
