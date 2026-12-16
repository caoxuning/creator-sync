'use client';
import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import {useResource} from '@/lib/use-resource';
import {Loading, LoadError} from '../ui';

type Relation = {id:string;title:string;href:string;status:string};
type Relations = {plans:Relation[];projects:Relation[];results:Relation[]};

export function ProductRelations({base,id}:{base:string;id:string}) {
  const resource = useResource<Relations>(`${base}/products/${id}/relations`);
  if (resource.loading) return <Loading label="正在读取关联记录"/>;
  if (resource.error) return <LoadError message={resource.error} retry={resource.reload}/>;
  return <div className="cat-relations">{(['plans','projects','results'] as const).map((kind)=><section key={kind}>
    <h3>{{plans:'内容计划',projects:'制作项目',results:'已验收成果'}[kind]}</h3>
    {!resource.data?.[kind].length ? <p className="cat-muted">暂无关联记录</p> : <ul>{resource.data[kind].map(row=><li key={row.id}><Link href={row.href}>{row.title}<ArrowUpRight size={15}/></Link><span className="cat-muted">{({active:'进行中',draft:'草稿',archived:'已归档',accepted:'已验收'} as Record<string,string>)[row.status] ?? row.status}</span></li>)}</ul>}
  </section>)}</div>;
}
