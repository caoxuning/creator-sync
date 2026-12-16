export const categories={outsourcing:'外包',production:'制作',licensing:'授权',other:'其他'};
export function parseMoney(value:string,zero=false):number {
  if(!/^\d+(\.\d{1,2})?$/.test(value))throw Error('金额须为最多两位小数的十进制元。');
  const [whole,fraction='']=value.split('.');
  const cents=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
  if(cents<(zero?0n:1n)||cents>1000000000000n)throw Error('金额超出允许范围。');
  return Number(cents);
}
export function money(value:number){return (value/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});}
export function validDate(value:string){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
export function isManager(role:string){return role==='owner'||role==='admin';}
