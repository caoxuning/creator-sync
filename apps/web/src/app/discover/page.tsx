import {Suspense} from 'react';
import {Discovery} from '@/components/marketplace/discover';
import {Loading} from '@/components/ui';
import '@/components/catalog/catalog.css';
import '@/components/marketplace/marketplace.css';
export default function Page(){return <Suspense fallback={<Loading/>}><Discovery/></Suspense>;}
