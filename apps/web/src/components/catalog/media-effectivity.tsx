'use client';

import {useState} from 'react';
import {CheckCircle2, Ban} from 'lucide-react';
import {api, errorMessage} from '@/lib/api';
import {useResource} from '@/lib/use-resource';
import {Feedback, LoadError} from '../ui';
import {CatalogDialog} from './primitives';

type Effectivity = {media_id:string; effective:boolean; version:number};

export function MediaEffectivity({base,id,filename,editable,onChange}:{base:string;id:string;filename:string;editable:boolean;onChange?:()=>void}) {
  const resource = useResource<Effectivity>(`${base}/media/${id}/effectivity`);
  const [confirm,setConfirm] = useState(false), [busy,setBusy] = useState(false), [error,setError] = useState<string|null>(null);
  const value = resource.data;
  async function save() {
    if (!value || busy) return;
    setBusy(true); setError(null);
    try {
      await api(`${base}/media/${id}/effectivity`, {method:'PATCH',body:{version:value.version,effective:!value.effective}});
      setConfirm(false); resource.reload(); onChange?.();
    } catch (reason) {setError(errorMessage(reason));}
    finally {setBusy(false);}
  }
  if (resource.error) return <LoadError message={resource.error} retry={resource.reload}/>;
  if (!value) return <span>读取状态中...</span>;
  const action = value.effective ? '停用' : '启用';
  return <div className="cat-effectivity">
    <span>{value.effective ? '当前有效' : '已停用'} · 修订 {value.version}</span>
    {editable && <button className="cat-icon" title={`${action}资料`} aria-label={`${action}资料 ${filename}`} onClick={()=>{setError(null);setConfirm(true);}}>{value.effective ? <Ban size={16}/> : <CheckCircle2 size={16}/>}</button>}
    {confirm && <CatalogDialog title={`${action}资料？`} open busy={busy} onClose={()=>setConfirm(false)} description={value.effective ? '停用后不可选入新的资料来源；已有项目和历史引用仍然保留。' : '启用后可重新选入新的资料来源；已有项目不会自动更新。'}>
      <div className="cat-form"><p>{filename}</p><Feedback error={error}/><div className="cat-actions">
        <button className="cat-button" disabled={busy} onClick={()=>setConfirm(false)}>取消</button>
        <button className="cat-button primary" disabled={busy} onClick={save}>确认{action}</button>
      </div></div>
    </CatalogDialog>}
  </div>;
}
