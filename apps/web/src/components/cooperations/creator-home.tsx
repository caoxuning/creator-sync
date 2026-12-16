'use client';

import {useWorkspace} from '../shell';
import {CreatorProjects} from '../creator-production/projects';

export function CreatorHomePage() {
  const {workspace} = useWorkspace();
  return <CreatorProjects key={`${workspace.id}:${workspace.role}`} home/>;
}
