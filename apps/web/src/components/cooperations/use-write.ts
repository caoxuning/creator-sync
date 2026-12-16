'use client';

import {useEffect, useRef, useState} from 'react';
import {api, ApiError, errorMessage} from '@/lib/api';
import {createRequestScope} from './domain';

export function useCooperationWrite(options?:{onError?:(reason:unknown)=>void}) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const scope = useRef<ReturnType<typeof createRequestScope> | null>(null);
  const locked = useRef(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string | null>(null);
  useEffect(() => {
    const current = createRequestScope();
    scope.current = current;
    return () => current.dispose();
  },[]);
  async function write<T>(path: string, body: unknown, replace: (value:T)=>void, method = 'POST') {
    const current = scope.current;
    if (!current?.active() || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api<T>(path,{method,body,signal:current.signal});
      if (current.active()) replace(result);
    } catch (reason) {
      if (current.active()) {setError(reason instanceof ApiError && reason.code === 'quote_expired' ? '报价已过期，请由创作者修订有效期并重新提交。' : reason instanceof ApiError && reason.code==='quote_source_items_incomplete'?'请逐项列明咨询选项，明确选中包含或取消选中排除，再提交报价。':reason instanceof ApiError && reason.code==='quote_line_items_invalid'?'报价明细或选项引用无效，请核对后重新保存。':errorMessage(reason));optionsRef.current?.onError?.(reason);}
    } finally {
      if (current.active()) {locked.current=false; setBusy(false);}
    }
  }
  return {busy,error,setError,write};
}
