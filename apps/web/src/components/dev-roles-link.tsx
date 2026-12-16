"use client";

import Link from 'next/link';
import {useEffect, useState} from 'react';
import {UsersRound} from 'lucide-react';

export function DevRolesLink({collapsed, kind = 'client'}: {collapsed: boolean; kind?: 'client' | 'creator'}) {
  const href = kind === 'creator' ? '/dev/creator-roles' : '/dev/roles';
  const label = kind === 'creator' ? '创作者端验收' : '本地角色验收';
  const [available,setAvailable] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development' || !['127.0.0.1','localhost','[::1]'].includes(window.location.hostname)) return;
    const controller = new AbortController();
    fetch(`${href}/session`, {credentials:'same-origin',cache:'no-store',signal:controller.signal})
      .then(async response => response.ok ? response.json() : null)
      .then(value => {
        if (!controller.signal.aborted) setAvailable(typeof value?.workspaceId === 'string' && Array.isArray(value?.roles) && value.roles.length === 4);
      }).catch(() => {});
    return () => controller.abort();
  }, [href]);
  if (!available) return null;
  return <Link href={href} className="nav-link" aria-label={label} title={collapsed?label:undefined}>
    <UsersRound size={18} aria-hidden="true"/><span className="rail-label">{label}</span>
  </Link>;
}
