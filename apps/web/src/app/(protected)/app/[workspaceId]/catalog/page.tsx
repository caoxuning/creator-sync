import type { Metadata } from 'next';
export const metadata: Metadata = { title: '品牌与商品' };
import { Catalog } from '@/components/catalog/catalog';
import '@/components/catalog/catalog.css';

export default function CatalogPage() {
  return <Catalog />;
}
