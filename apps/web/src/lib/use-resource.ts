'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from './api';

export function useResource<T>(path: string | null,monotonicVersion=false) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{path: string | null; data?: T; error?: string; loading: boolean}>({path, loading: Boolean(path)});
  const current=useRef<{path:string|null;data?:T}>({path});
  const pending=useRef<AbortController|null>(null),sequence=useRef(0),mounted=useRef(false);
  if(current.current.path!==path)current.current={path};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;sequence.current++;pending.current?.abort();};},[]);
  function lower(data:T){
    const before=(current.current.data as {version?:unknown}|undefined)?.version;
    const after=(data as {version?:unknown}|undefined)?.version;
    return monotonicVersion&&typeof before==='number'&&typeof after==='number'&&after<before;
  }
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    pending.current=controller;
    const ticket=++sequence.current;
    const active=()=>mounted.current&&!controller.signal.aborted&&ticket===sequence.current&&current.current.path===path;
    setState({path, loading: true});
    api<T>(path, {signal: controller.signal}).then(
      data => {if(active()){
        // Project revisions are monotonic only for opted-in resources at this path.
        if(!lower(data))current.current={path,data};
        setState({path,data:current.current.data,loading:false});
      }},
      error => {if(active())setState({path,error:errorMessage(error),loading:false});},
    );
    return () => {controller.abort();if(pending.current===controller)pending.current=null;};
  }, [path, version,monotonicVersion]);
  const reload = useCallback(() => setVersion(v => v + 1), []);
  const replace = useCallback((data:T)=>{
    if(!mounted.current||current.current.path!==path||lower(data))return;
    sequence.current++;pending.current?.abort();pending.current=null;
    current.current={path,data};setState({path,data,loading:false});
  }, [path,monotonicVersion]);
  return { ...(state.path === path ? state : {path, loading: Boolean(path)}), reload, replace };
}
