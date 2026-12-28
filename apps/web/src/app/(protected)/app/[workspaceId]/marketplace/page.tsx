import type { Metadata } from 'next';
export const metadata: Metadata = { title: '供需中心' };
import {Suspense} from 'react';
import {WorkspaceMarketplace} from '@/components/marketplace/workspace-marketplace';
import {Loading} from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/brand-workflow/workflow.css';
import '@/components/marketplace/marketplace.css';
import '@/components/marketplace/creator-listings.css';
export default function Page(){return <Suspense fallback={<Loading/>}><WorkspaceMarketplace/></Suspense>;}
