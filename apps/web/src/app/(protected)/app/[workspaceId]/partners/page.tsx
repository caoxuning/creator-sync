import type { Metadata } from 'next';
export const metadata: Metadata = { title: '合作方' };
import { Partners } from '@/components/brand-workflow/partners';
import '@/components/catalog/catalog.css';
import '@/components/brand-workflow/workflow.css';
import '@/components/brand-workflow/partners.css';

export default function PartnersPage() { return <Partners />; }
