import type { Metadata } from 'next';
export const metadata: Metadata = { title: '品牌与创作者' };
import {PublicProfiles} from '@/components/marketplace/public-profile';
import '@/components/catalog/catalog.css';
import '@/components/marketplace/marketplace.css';
export default function Page(){return <PublicProfiles/>;}
