import 'server-only';
import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import {allowProjectCenter,projectData} from './_server/catalog';
import {ProjectCenterDashboard} from '@/components/project-center/dashboard';

export const dynamic='force-dynamic';
export const runtime='nodejs';
export default async function Page(){
 if(!allowProjectCenter(await headers()))notFound();
 return <ProjectCenterDashboard initialData={await projectData()}/>;
}
