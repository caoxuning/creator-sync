'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { CSSProperties } from 'react';
import * as Sidebar from '@animate-ui/react/primitives/sidebar';
import * as Tabs from '@animate-ui/react/primitives/radix-ui/tabs';
import * as Sheet from '@animate-ui/react/primitives/radix-ui/dialog';
import { AnimateUIProvider } from '@animate-ui/react/provider';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowUpRight, Bookmark, Check, ChevronRight, Clock3, FileText, FolderOpen, ImageIcon, Layers2, PanelLeftClose, PanelLeftOpen, Search, SlidersHorizontal, X } from 'lucide-react';

type Work = { id: string; title: string; category: string; image: string; author: string; version: string; status: string; description: string; position?: string };
const works: Work[] = [
  { id: 'mountain', title: '山野之间', category: '品牌主视觉', image: '/design-lab/mountain.jpg', author: '小林', version: 'V03', status: '待审阅', description: '以山湖、帐篷与自然光为主角，保留真实的户外体验。用于春季主视觉的构图参考。', position: '50% 55%' },
  { id: 'forest', title: '林间来信', category: '生活方式摄影', image: '/design-lab/forest.jpg', author: '阿禾', version: 'V02', status: '修改中', description: '沿着林间小路收集光线与细节，让画面保留行走和呼吸的空间。用于生活方式摄影的色调参考。' },
  { id: 'weekend', title: '周末出发', category: '品牌主视觉', image: '/design-lab/weekend.jpg', author: '小林', version: 'V01', status: '初稿', description: '让远山与营地建立层次，画面不过度修饰。用于春季主视觉的场景参考。' },
  { id: 'camp', title: '日落以后', category: '生活方式摄影', image: '/design-lab/camp.jpg', author: '阿禾', version: 'V01', status: '初稿', description: '记录天色变化后营地的氛围，保持人、装备和环境的自然关系。用于生活方式摄影的场景参考。' },
];
const spring = { type: 'spring' as const, stiffness: 330, damping: 34 };

export function DesignLab() {
  return <MotionConfig reducedMotion="user"><AnimateUIProvider reducedMotion="user">
    <LabWorkspace />
  </AnimateUIProvider></MotionConfig>;
}

function LabWorkspace() {
  const [expanded, setExpanded] = useState(true);
  const [collection, setCollection] = useState('all');
  const [tab, setTab] = useState('works');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [saved, setSaved] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const reduce = useReducedMotion();
  const filtered = works.filter(work =>
    (collection !== 'saved' || saved.includes(work.id)) &&
    (collection !== 'recent' || recent.includes(work.id)) &&
    (category === 'all' || work.category === category) &&
    `${work.title} ${work.category} ${work.author}`.includes(query.trim()),
  );
  function selectCollection(next: string) { setCollection(next); setTab('works'); }
  function toggleSaved(id: string) { setSaved(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]); }

  return <Sidebar.Provider className="lab" open={expanded} onOpenChange={setExpanded} animateOnHover={false}>
    <a className="lab-skip" href="#lab-content">跳到作品内容</a>
    <div className="lab-body" data-expanded={expanded}>
      <Sidebar.Container className="lab-sidebar" style={{ '--lab-rail-width': expanded ? '224px' : '76px' } as CSSProperties}>
        <div className="lab-brand"><span className="lab-brand-mark"><Layers2 size={21} /></span><span className="lab-rail-label">内容工作台<span className="lab-brand-sub">创作与合作</span></span></div>
        <button className="lab-collapse" aria-label={expanded ? '收起侧栏' : '展开侧栏'} aria-expanded={expanded} onClick={() => setExpanded(value => !value)} title={expanded ? '收起侧栏' : '展开侧栏'}>{expanded ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}</button>
        <div className="lab-workspace-name"><span className="lab-avatar workspace-avatar">山</span><span className="lab-rail-label"><strong>山野内容工作室</strong><small>品牌方工作区</small></span></div>
        <Sidebar.Highlight className="lab-navigation" animateOnHover={false}>
          <div className="lab-rail-label lab-nav-caption" data-sidebar="group-label">内容空间</div>
          {[{ value: 'all', label: '全部作品', icon: FolderOpen }, { value: 'saved', label: '我的收藏', icon: Bookmark }, { value: 'recent', label: '最近浏览', icon: Clock3 }].map(item => <div key={item.value} className="lab-nav-item">
            <button data-sidebar="menu-button" data-active={collection === item.value} aria-pressed={collection === item.value} aria-label={item.label} title={!expanded ? item.label : undefined} onClick={() => selectCollection(item.value)}><item.icon size={18} /><span className="lab-rail-label">{item.label}</span>{expanded && <span className="lab-nav-number">{item.value === 'all' ? works.length : item.value === 'saved' ? saved.length : recent.length}</span>}</button>
          </div>)}
        </Sidebar.Highlight>
        <div className="lab-sidebar-bottom"><Link href="/workspaces" aria-label="返回正式工作台" title="返回正式工作台"><ArrowLeft size={17} /><span className="lab-rail-label">返回正式工作台</span></Link><div className="lab-rail-label lab-sample-note">独立试样，不影响正式数据</div></div>
      </Sidebar.Container>

      <main className="lab-main" id="lab-content">
        <header className="lab-topbar"><div className="lab-breadcrumb"><span>内容合作</span><ChevronRight size={14} /><strong>春季内容计划</strong></div><span className="lab-sample">设计试样 · 示例数据</span></header>
        <div className="lab-page">
          <section className="lab-project-heading"><div><div className="lab-project-kicker"><span className="lab-project-dot" />山野品牌 · 春季影像</div><h1>周末，向山而行。</h1><p>记录真实的户外体验，让每一次出发都成为好内容。</p></div><BriefSheet /></section>
          <div className="lab-project-meta"><div className="lab-participants"><span className="lab-avatar person-one">林</span><span className="lab-avatar person-two">禾</span><span>小林、阿禾参与创作</span></div><span className="lab-project-deadline"><Clock3 size={14} />示例交付日 · 11 月 06 日</span></div>
          <Tabs.Root value={tab} onValueChange={setTab} className="lab-tabs">
            <Tabs.List className="lab-tab-list" aria-label="项目内容" transition={spring}><Tabs.Trigger value="works">作品集<span className="lab-tab-count">04</span></Tabs.Trigger><Tabs.Trigger value="brief">项目资料</Tabs.Trigger></Tabs.List>
            <Tabs.Content value="works" className="lab-tab-content" transition={{ duration: reduce ? 0 : .2 }}>
              <div className="lab-toolbar"><div className="lab-section-title"><h2>{collection === 'saved' ? '我的收藏' : collection === 'recent' ? '最近浏览' : '本次创作'}</h2><span>{filtered.length} 件作品</span></div><div className="lab-filters"><label className="lab-search"><Search size={16} /><input aria-label="搜索作品" placeholder="搜索作品" value={query} onChange={event => setQuery(event.target.value)} /></label><label className="lab-filter-select"><SlidersHorizontal size={15} /><span className="sr-only">筛选交付类型</span><select aria-label="筛选交付类型" value={category} onChange={event => setCategory(event.target.value)}><option value="all">全部类型</option><option>品牌主视觉</option><option>生活方式摄影</option></select></label></div></div>
              <LayoutGroup id="lab-works"><motion.div className="lab-gallery" layout="position"><AnimatePresence mode="popLayout" initial={false}>{filtered.map(work => <WorkItem key={work.id} work={work} saved={saved.includes(work.id)} onSave={() => toggleSaved(work.id)} onView={() => setRecent(current => [work.id, ...current.filter(id => id !== work.id)])} />)}</AnimatePresence></motion.div></LayoutGroup>
              {filtered.length === 0 && <div className="lab-empty"><ImageIcon size={30} /><h3>{query ? '没有找到相关作品' : collection === 'saved' ? '还没有收藏作品' : collection === 'recent' ? '还没有浏览记录' : '这个类型下没有作品'}</h3><p>{collection === 'saved' ? '收藏感兴趣的作品，方便下次继续查看。' : query ? '试着换一个名称或类型。' : '打开一件作品，继续了解这次创作。'}</p></div>}
            </Tabs.Content>
            <Tabs.Content value="brief" className="lab-tab-content" transition={{ duration: reduce ? 0 : .2 }}><BriefDetails /></Tabs.Content>
          </Tabs.Root>
          <footer className="lab-footer"><span>春季内容计划</span><span>照片来源：Unsplash · 构造项目，仅用于设计体验</span></footer>
        </div>
      </main>
    </div>
  </Sidebar.Provider>;
}

function WorkItem({ work, saved, onSave, onView }: { work: Work; saved: boolean; onSave: () => void; onView: () => void }) {
  const [open, setOpen] = useState(false);
  const [settled, setSettled] = useState(false);
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : spring;
  return <motion.article className="lab-work" data-testid="work-item" layout="position" initial={{ opacity: 0, y: reduce ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: reduce ? 1 : .98 }} transition={transition}>
    <Dialog.Root open={open} onOpenChange={next => { setOpen(next); setSettled(false); if (next) onView(); }}>
      <motion.div className="lab-work-cover" layoutId={`lab-frame-${work.id}`} transition={transition}><Dialog.Trigger asChild><motion.button className="lab-work-open" aria-label={`查看 ${work.title}`} whileTap={reduce ? undefined : { scale: .995 }}><motion.img className="lab-work-image" layoutId={`lab-image-${work.id}`} src={work.image} alt={work.title} width={1400} height={933} style={{ objectPosition: work.position }} loading="eager" transition={transition} /><span className="lab-work-corner">{work.category}</span><span className="lab-open-icon"><ArrowUpRight size={20} /></span></motion.button></Dialog.Trigger><button className="lab-save" onClick={onSave} aria-label={`${saved ? '取消收藏' : '收藏'} ${work.title}`} aria-pressed={saved} title={saved ? '取消收藏' : '收藏'}><Bookmark size={17} fill={saved ? 'currentColor' : 'none'} /></button></motion.div>
      <div className="lab-work-info"><div><h3>{work.title}</h3><p>{work.author}<span>·</span>{work.version}<span>·</span>{work.category}</p></div><span className={`lab-status ${work.status === '待审阅' ? 'review' : work.status === '修改中' ? 'editing' : ''}`}><span />{work.status}</span></div>
      <AnimatePresence>{open && <Dialog.Portal forceMount><Dialog.Overlay forceMount asChild><motion.div className="lab-scope lab-preview-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : .16 }} /></Dialog.Overlay><Dialog.Content forceMount asChild><motion.section className="lab-scope lab-preview" layoutId={`lab-frame-${work.id}`} data-preview-ready={reduce || settled} onLayoutAnimationComplete={() => setSettled(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition}>
        <div className="lab-preview-top"><span>{work.category} / {work.version}</span><Dialog.Close className="lab-icon" aria-label="关闭作品预览"><X size={20} /></Dialog.Close></div>
        <div className="lab-preview-image"><motion.img layoutId={`lab-image-${work.id}`} src={work.image} alt={work.title} width={1400} height={933} transition={transition} /></div>
        <div className="lab-preview-bottom"><div><Dialog.Title>{work.title}</Dialog.Title><Dialog.Description>{work.description}</Dialog.Description></div><span className="lab-preview-author">{work.author} · {work.version}</span></div>
      </motion.section></Dialog.Content></Dialog.Portal>}</AnimatePresence>
    </Dialog.Root>
  </motion.article>;
}

function BriefSheet() {
  return <Sheet.Root><Sheet.Trigger className="lab-primary"><FileText size={16} />项目简报<ArrowUpRight size={15} /></Sheet.Trigger><Sheet.Portal><Sheet.Overlay className="lab-scope lab-sheet-backdrop" /><Sheet.Content from="right" className="lab-scope lab-sheet"><div className="lab-sheet-heading"><div><span className="lab-eyebrow">春季内容计划</span><Sheet.Title>项目简报</Sheet.Title></div><Sheet.Close className="lab-icon" aria-label="关闭项目简报"><X size={20} /></Sheet.Close></div><Sheet.Description className="lab-sheet-description">示例项目资料，不构成真实合作约定。</Sheet.Description><BriefDetails compact /><Sheet.Close className="lab-sheet-done">返回作品集<ArrowLeft size={16} /></Sheet.Close></Sheet.Content></Sheet.Portal></Sheet.Root>;
}

function BriefDetails({ compact = false }: { compact?: boolean }) {
  return <div className={`lab-brief ${compact ? 'compact' : ''}`}><section><span className="lab-eyebrow">01 / 创作方向</span><h2>把周末，还给山野。</h2><p>围绕春季户外生活，制作一组自然、轻松的品牌影像。优先呈现真实环境与人的关系，避免过度摆拍。</p></section><section><h3>创作要求</h3><ul><li>保留自然光线与场景细节。</li><li>主视觉与生活方式摄影保持色调一致。</li><li>画面为后续标题和排版留出空间。</li></ul></section><section><h3>交付清单</h3><div className="lab-deliverable"><ImageIcon size={19} /><div><strong>品牌主视觉</strong><span>2 组 · 横版构图</span></div><span className="lab-deliverable-mark">01—02</span></div><div className="lab-deliverable"><ImageIcon size={19} /><div><strong>生活方式摄影</strong><span>2 组 · 场景叙事</span></div><span className="lab-deliverable-mark">03—04</span></div></section><section><h3>合作安排</h3><div className="lab-step"><span><Check size={12} /></span><div><strong>需求沟通</strong><small>示例状态 · 已确认创作方向</small></div></div><div className="lab-step current"><span /><div><strong>创作与修改</strong><small>示例状态 · 当前阶段</small></div></div><div className="lab-step"><span /><div><strong>提交与审阅</strong><small>计划交付日 · 11 月 06 日</small></div></div></section><p className="lab-brief-note">以上安排为设计试样中的构造内容，不执行业务操作。</p></div>;
}
