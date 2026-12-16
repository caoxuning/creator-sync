'use client';

import {BrandWorkPage} from '@/components/brand/work';
import {CreatorHomePage} from '@/components/cooperations/creator-home';
import {useWorkspace} from '@/components/shell';

export default function Page(){
  const {workspace}=useWorkspace();
  return workspace.kind === 'creator' ? <CreatorHomePage/> : <BrandWorkPage/>;
}
