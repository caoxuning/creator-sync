import type { Metadata } from 'next';
export const metadata: Metadata = { title: '创作者档案' };
import {CreatorProfilePage} from '@/components/cooperations/creator-profile';

export default function Page(){return <CreatorProfilePage/>;}
