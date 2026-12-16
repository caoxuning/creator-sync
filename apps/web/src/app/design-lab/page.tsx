import type { Metadata } from 'next';
import { DesignLab } from '@/components/design-lab/design-lab';
import './trial.css';

export const metadata: Metadata = { title: '动态设计试样', description: '独立设计试样，使用示例项目，不操作正式业务数据。' };

export default function DesignLabPage() {
  return <DesignLab />;
}
