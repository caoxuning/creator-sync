export type Rect = {left:number;top:number;width:number;height:number};
export type Region = {x:number;y:number;width:number;height:number};
type Point = {x:number;y:number};
export function containedRect(frame:Rect,naturalWidth:number,naturalHeight:number):Rect|null {
  if(![frame.left,frame.top,frame.width,frame.height,naturalWidth,naturalHeight].every(Number.isFinite)||Math.min(frame.width,frame.height,naturalWidth,naturalHeight)<=0)return null;
  const scale=Math.min(frame.width/naturalWidth,frame.height/naturalHeight),width=naturalWidth*scale,height=naturalHeight*scale;
  return {left:frame.left+(frame.width-width)/2,top:frame.top+(frame.height-height)/2,width,height};
}
export function validRegion(r:Region):boolean {
  return [r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&r.x+r.width<=1&&r.y+r.height<=1;
}
export function percentRegion(fields:Record<keyof Region,string>):Region|null {
  if(Object.values(fields).some(value=>!value.trim()))return null;
  const r={x:Number(fields.x)/100,y:Number(fields.y)/100,width:Number(fields.width)/100,height:Number(fields.height)/100};
  return validRegion(r)?r:null;
}
export function dragRegion(rect:Rect,start:Point,end:Point):Region|null {
  if(![rect.left,rect.top,rect.width,rect.height,start.x,start.y,end.x,end.y].every(Number.isFinite)||rect.width<=0||rect.height<=0||start.x<rect.left||start.y<rect.top||start.x>rect.left+rect.width||start.y>rect.top+rect.height)return null;
  const clamp=(n:number)=>Math.min(1,Math.max(0,n));
  const ax=clamp((start.x-rect.left)/rect.width),ay=clamp((start.y-rect.top)/rect.height),bx=clamp((end.x-rect.left)/rect.width),by=clamp((end.y-rect.top)/rect.height);
  const r={x:Math.min(ax,bx),y:Math.min(ay,by),width:Math.abs(ax-bx),height:Math.abs(ay-by)};
  return validRegion(r)?r:null;
}
