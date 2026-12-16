'use client';

import {useWorkspace} from '../shell';
import {Projects,ProjectDetail} from '../brand-workflow/projects';
import {CreatorProjects} from './projects';
import {CreatorProjectDetail} from './detail';

export function WorkspaceProjects() {
  const {workspace}=useWorkspace();
  return workspace.kind==='creator'?<CreatorProjects/>:<Projects/>;
}
export function WorkspaceProjectDetail({id}:{id:string}) {
  const {workspace}=useWorkspace();
  return workspace.kind==='creator'?<CreatorProjectDetail id={id}/>:<ProjectDetail id={id}/>;
}
