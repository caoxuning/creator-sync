'use client';
import {useRef} from 'react';
import {useSearchParams} from 'next/navigation';
import {useWorkspace} from '../shell';
import {useSession} from '../session';
import {SchedulingContent} from './content';
import {Loading} from '../ui';
import {todayShanghai,weekDays} from './domain';
import './scheduling.css';

export function ResourceSchedulingPage() {
  const {workspace}=useWorkspace(),{user,loading}=useSession(),params=useSearchParams();
  const scope=`${workspace.id}:${workspace.kind}:${workspace.role}:${user?.id??''}:${loading}`,current=useRef(scope);current.current=scope;
  let week=todayShanghai();try{if(params.get('week'))week=weekDays(params.get('week')!)[0];}catch{/* Invalid dates fall back to the current Shanghai week. */}
  const raw=params.get('project_id')??'',projectId=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(raw)?raw:'';
  const rawBooking=params.get('booking_id')??'',bookingId=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(rawBooking)?rawBooking:'';
  if(!user||loading)return <Loading label="正在确认登录状态"/>;
  return <SchedulingContent key={scope} base={`/workspaces/${workspace.id}`} role={workspace.role} userId={user.id} week={week} projectId={projectId} bookingId={bookingId} scopeActive={()=>current.current===scope}/>;
}
