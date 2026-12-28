'use client';
import { useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSession } from '../session';
import { useWorkspace } from '../shell';
import { Loading } from '../ui';
import { MessagingWorkbench } from './workbench';
import './messaging.css';
export function MessagingPage() {
    const { workspace } = useWorkspace(), { user, loading } = useSession(), params = useSearchParams();
    const scope = `${workspace.id}:${workspace.role}:${workspace.kind}:${user?.id}:${loading}`, current = useRef(scope);
    current.current = scope;
    if (!user || loading)
        return <Loading label="正在确认登录状态" />;
    return <MessagingWorkbench key={scope} wid={workspace.id} role={workspace.role} userId={user.id} active={() => current.current === scope} query={params.toString()}/>;
}
