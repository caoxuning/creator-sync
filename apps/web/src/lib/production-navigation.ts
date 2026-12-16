export function productionNavigationTarget(current:string,target:string,targetAttribute=''):string|null {
  if(targetAttribute&&targetAttribute!=='_self')return null;
  try {
    const here=new URL(current),next=new URL(target,here);
    if(next.origin!==here.origin||!['http:','https:'].includes(next.protocol))return null;
    if(next.pathname===here.pathname&&next.search===here.search)return null;
    return `${next.pathname}${next.search}${next.hash}`;
  }catch{return null;}
}

export function requestWorkspaceNavigation(href:string,proceed:()=>void) {
  const event=new CustomEvent('bcp:before-navigation',{cancelable:true,detail:{href,proceed}});
  if(window.dispatchEvent(event))proceed();
}
