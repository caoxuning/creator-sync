export const SHANGHAI = 'Asia/Shanghai';
const dayMs = 86_400_000;
export function toShanghaiInput(value: string) {
  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(value) || !Number.isFinite(Date.parse(value))) throw Error('时间必须包含时区。');
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone: SHANGHAI, year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
  const get = (type: string) => parts.find(p => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}
export function shanghaiInput(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error('请填写上海日期与时间。');
  const aware = `${value}:00+08:00`;
  if (!Number.isFinite(Date.parse(aware)) || toShanghaiInput(aware) !== value) throw Error('日期或时间无效。');
  return aware;
}
export function todayShanghai() {return toShanghaiInput(new Date().toISOString()).slice(0,10);}
export function addDays(day: string, count: number) {
  const time = Date.parse(shanghaiInput(`${day}T00:00`));
  return toShanghaiInput(new Date(time + count * dayMs).toISOString()).slice(0,10);
}
export function weekDays(day: string) {
  const weekday = new Date(shanghaiInput(`${day}T12:00`)).getUTCDay();
  const monday = addDays(day,-((weekday+6)%7));
  return Array.from({length:7},(_,i) => addDays(monday,i));
}
export function weekRange(day: string) {const days=weekDays(day);return {from:shanghaiInput(`${days[0]}T00:00`),to:shanghaiInput(`${addDays(days[6],1)}T00:00`)};}
export function interval(start: string,end: string,maxDays: number) {
  const starts_at=shanghaiInput(start),ends_at=shanghaiInput(end),duration=Date.parse(ends_at)-Date.parse(starts_at);
  if(duration<=0||duration>maxDays*dayMs)throw Error(`结束时间须晚于开始时间，单次最多 ${maxDays} 天。`);
  return {starts_at,ends_at};
}
export function canRegister(role:string,userId:string,resource:{kind:string;user_id:string|null;archived:boolean;eligible:boolean}) {
  return !resource.archived&&resource.eligible&&(['owner','admin'].includes(role)||role==='member'&&resource.kind==='person'&&resource.user_id===userId);
}
export function displayTime(value:string) {return toShanghaiInput(value).replace('T',' ');}
export function lastOccupiedShanghaiDate(endsAt:string) {
  toShanghaiInput(endsAt);
  return toShanghaiInput(new Date(Date.parse(endsAt)-1).toISOString()).slice(0,10);
}
export function daySegments<T extends {id:string;starts_at:string;ends_at:string}>(items:T[],day:string) {
  const start=Date.parse(shanghaiInput(`${day}T00:00`)),end=start+dayMs,lanes:number[]=[];
  return items.filter(item=>Date.parse(item.starts_at)<end&&Date.parse(item.ends_at)>start).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id)).map(item=>{
    const startMinute=Math.max(0,(Date.parse(item.starts_at)-start)/60000),endMinute=Math.min(1440,(Date.parse(item.ends_at)-start)/60000);
    let lane=lanes.findIndex(last=>last<=startMinute);if(lane<0)lane=lanes.length;lanes[lane]=endMinute;
    return {item,startMinute,endMinute,lane};
  });
}
export const kindLabels={person:'人员',equipment:'设备',venue:'场地'};
export const warningLabels:Record<string,string>={outside_project_deadline:'超出项目交期',outside_task_deadline:'超出任务交期',task_closed:'关联任务已关闭',resource_ineligible:'人员已不符合预约资格',project_closed:'关联项目已关闭'};
