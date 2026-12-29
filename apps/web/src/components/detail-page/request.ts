import {ApiError} from '../../lib/api';

// Check the caller's lifetime before the shared session-expiry side effect.
export async function pageRequest<T>(path:string,options:{signal:AbortSignal;active:()=>boolean;method?:string;body?:unknown}):Promise<T>{
  const check=()=>{
    if(options.signal.aborted){
      const reason=options.signal.reason;
      if(reason instanceof Error&&reason.name==='TimeoutError')throw reason;
      throw new DOMException('Request expired','AbortError');
    }
    if(!options.active())throw new DOMException('Request expired','AbortError');
  };
  check();const multipart=options.body instanceof FormData;let response:Response;
  try{
    response=await fetch(`/api/v1${path}`,{method:options.method??'GET',credentials:'same-origin',cache:'no-store',signal:options.signal,headers:options.body===undefined||multipart?undefined:{'Content-Type':'application/json'},body:options.body===undefined?undefined:multipart?options.body as FormData:JSON.stringify(options.body)});
  }catch(reason){check();if(reason instanceof Error&&(reason.name==='AbortError'||reason.name==='TimeoutError'))throw reason;throw new ApiError(0,'network_error','无法连接服务，请检查网络后重试。');}
  const value=await response.json().catch(()=>null);check();
  if(!response.ok){
    if(response.status===401)window.dispatchEvent(new Event('bcp:unauthenticated'));
    const messages:Record<number,string>={401:'登录已失效，请重新登录。',403:'你没有执行此操作的权限。',404:'内容不存在或已无法访问。',409:'当前状态已变化，请刷新后重试。',422:'填写的内容不符合要求，请检查后重试。',503:'服务或图片存储暂时不可用，请稍后重试。'};
    const code=typeof value?.error?.code==='string'?value.error.code:'http_error';
    const codeMessages:Record<string,string>={cooperation_terminated:'合作已终止，相关检索与生成已关闭。'};
    throw new ApiError(response.status,code,codeMessages[code]??messages[response.status]??'操作未完成，请稍后重试。');
  }
  return value as T;
}
