import type { Metadata } from 'next';
export const metadata: Metadata = { title: '公开资料' };
import {PublicProfiles} from '@/components/marketplace/public-profile';
import '@/components/catalog/catalog.css';
import '@/components/marketplace/marketplace.css';
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;return <PublicProfiles id={id}/>;}
