'use client';

import {LoadError} from '@/components/ui';

export default function ProjectError({reset}:{reset:()=>void}){
 return <main className="page"><h1>项目进度中心</h1><LoadError message="项目文档或原始规划暂不可读取，请重试。" retry={reset}/></main>;
}
