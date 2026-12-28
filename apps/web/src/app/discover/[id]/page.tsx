import type { Metadata } from 'next';
export const metadata: Metadata = { title: '公开内容详情' };
import {Suspense} from 'react';
import {Discovery} from '@/components/marketplace/discover';
import {Loading} from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/marketplace/marketplace.css';
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;return <Suspense fallback={<Loading/>}><Discovery id={id}/></Suspense>;}
