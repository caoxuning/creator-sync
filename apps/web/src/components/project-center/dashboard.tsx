'use client';

import { Children, isValidElement, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowRight, BookOpen, Check, ChevronRight, CirclePause, FileText, LayoutDashboard, ListOrdered, Map, RefreshCw, Search } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {DiagramBlock} from './diagram-block';
import type { ProjectCenterData } from './types';
import './project-center.css';

type View = '总览' | '宏观规划' | '开发顺序' | '联调验收' | '文档库';
type DocumentResponse = { document: ProjectCenterData['documents'][number]; content: string };
const views = [{ name: '总览', icon: LayoutDashboard }, { name: '宏观规划', icon: Map }, { name: '开发顺序', icon: ListOrdered }, { name: '联调验收', icon: ArrowLeftRight }, { name: '文档库', icon: BookOpen }] as const;
const batchLabels = { done: '已完成', next: '下一批', later: '待排期' } as const;
const lineLabels = { done: '已完成', next: '待启动', later: '排后', blocked: '待授权 / 独立推进' } as const;
const labels = { partial: '已有实现 · 未整包放行', pending: '待实现 / 待核查', verified: '已验证', scoped: '范围限定正式关闭' };
const date = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' });

function Status({ value, chain = false }: { value: keyof typeof labels; chain?: boolean }) {
  return <span className={`pc-status pc-status-${value}`}>{(value === 'verified' || value === 'scoped') && <Check size={12} />}{chain && value === 'partial' ? '待整链放行' : labels[value]}</span>;
}

// Resolve only catalogued Markdown files. Filesystem paths never become navigation URLs.
function documentTarget(href: string, currentPath: string, documents: ProjectCenterData['documents']) {
  try {
    const decoded = decodeURIComponent(href.split('#')[0].split('?')[0]).replaceAll('\\', '/');
    if (!decoded || /^[a-z][a-z\d+.-]*:/i.test(decoded) || decoded.startsWith('//')) return undefined;
    const base = new URL(currentPath, 'https://project.invalid/');
    const resolved = decodeURIComponent(new URL(decoded, base).pathname).slice(1);
    return documents.find(doc => doc.path === resolved);
  } catch { return undefined; }
}

export function ProjectCenterDashboard({ initialData }: { initialData: ProjectCenterData }) {
  const [data, setData] = useState<ProjectCenterData | null>(initialData);
  const [view, setView] = useState<View>('总览');
  const [stageCode, setStageCode] = useState(initialData.roadmap[0]?.code ?? '');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('全部分类');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [document, setDocument] = useState<DocumentResponse | null>(null);
  const [documentError, setDocumentError] = useState('');
  const [documentLoading, setDocumentLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const documentRequest = useRef<AbortController | null>(null);
  const refreshRequest = useRef<AbortController | null>(null);
  const documentGeneration = useRef(0);
  const readerHeading = useRef<HTMLHeadingElement>(null);
  const stageDetail = useRef<HTMLElement>(null);

  useEffect(() => () => { documentRequest.current?.abort(); refreshRequest.current?.abort(); }, []);
  useEffect(() => {
    if (!selectedId || view !== '文档库' || !data) return;
    const controller = new AbortController();
    documentRequest.current = controller;
    const generation = ++documentGeneration.current;
    setDocument(null); setDocumentError(''); setDocumentLoading(true);
    void (async () => {
      try {
        const response = await fetch(`/dev/project/document?id=${encodeURIComponent(selectedId)}`, { method: 'GET', cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('read failed');
        const result: DocumentResponse = await response.json();
        if (result.document?.id !== selectedId || typeof result.content !== 'string') throw new Error('invalid document');
        if (!controller.signal.aborted && generation === documentGeneration.current) setDocument(result);
      } catch {
        if (!controller.signal.aborted && generation === documentGeneration.current) { setDocument(null); setDocumentError('文档读取失败，请重试。'); }
      } finally {
        if (!controller.signal.aborted && generation === documentGeneration.current) setDocumentLoading(false);
      }
    })();
    return () => controller.abort();
  }, [selectedId, view, data, retry]);

  function openDocument(id: string) {
    documentRequest.current?.abort(); ++documentGeneration.current;
    setDocument(null); setDocumentError(''); setDocumentLoading(true);
    setSelectedId(id); setView('文档库'); setRetry(value => value + 1);
    window.requestAnimationFrame(() => readerHeading.current?.focus());
  }
  function changeView(next: View) {
    if (next === view) return;
    documentRequest.current?.abort(); ++documentGeneration.current;
    setDocument(null); setDocumentError(''); setView(next);
  }
  function chooseStage(code: string) {
    setStageCode(code);
    if (window.matchMedia('(max-width: 760px)').matches) {
      window.requestAnimationFrame(() => stageDetail.current?.scrollIntoView({ block: 'start' }));
    }
  }
  async function refresh() {
    refreshRequest.current?.abort(); documentRequest.current?.abort(); ++documentGeneration.current;
    const controller = new AbortController(); refreshRequest.current = controller;
    setRefreshing(true); setRefreshError(''); setData(null); setDocument(null); setDocumentError(''); setDocumentLoading(false); setSelectedId(null);
    try {
      const response = await fetch('/dev/project/data', { method: 'GET', cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('refresh failed');
      const result: ProjectCenterData = await response.json();
      if (!Array.isArray(result.documents) || !Array.isArray(result.roadmap) || !Array.isArray(result.chains) || !Array.isArray(result.roles) || !result.focus) throw new Error('invalid data');
      if (!controller.signal.aborted) { setData(result); setCategory('全部分类'); }
    } catch { if (!controller.signal.aborted) setRefreshError('项目资料刷新失败，旧快照已清除。'); }
    finally { if (!controller.signal.aborted) setRefreshing(false); }
  }
  const stage = data?.roadmap.find(item => item.code === stageCode) ?? data?.roadmap[0];
  const selected = data?.documents.find(item => item.id === selectedId);
  const docs = data?.documents.filter(doc => (category === '全部分类' || doc.category === category) && `${doc.title} ${doc.path}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) ?? [];
  const roleSummary = data?.roles.map(role => `${role.name} ${role.completed}/${role.total}`).join('、') ?? '';
  const roleCompleted = data?.roles.reduce((sum, role) => sum + role.completed, 0) ?? 0;
  const roleTotal = data?.roles.reduce((sum, role) => sum + role.total, 0) ?? 0;
  const pendingRoleNames = data?.roles.filter(role => role.completed < role.total).map(role => role.name).join('、') ?? '';
  function evidence(ids: string[]) {
    const sources = data?.documents.filter(doc => ids.includes(doc.id)) ?? [];
    return <div className="pc-evidence"><h3>依据文档</h3>{sources.length ? sources.map(doc => <button key={doc.id} onClick={() => openDocument(doc.id)}><FileText size={15} /><span>{doc.title}<small>{doc.path} · {doc.id}</small></span><ChevronRight size={14} /></button>) : <p className="pc-muted">暂无关联文档</p>}</div>;
  }
  function bullets(items: string[], empty: string) {
    return items.length ? <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="pc-muted">{empty}</p>;
  }

  return <div className="pc-workbench">
    <aside className="pc-sidebar">
      <div className="pc-identity"><span className="pc-mark">B/C</span><div><strong>品牌内容协作平台</strong><small>本地开发工作台</small></div></div>
      <nav aria-label="项目中心视图">{views.map(({ name, icon: Icon }) => <button key={name} aria-current={view === name ? 'page' : undefined} onClick={() => changeView(name)}><Icon size={18} />{name}</button>)}</nav>
      <div className="pc-sidebar-note"><span className="pc-local-dot" />本机开发环境<span>只读项目资料</span></div>
    </aside>
    <main className="pc-main">
      <header className="pc-header"><div><div className="pc-breadcrumb">开发工作台 <ChevronRight size={12} /> {view}</div><h1>项目中心</h1></div><div className="pc-refresh"><span>{data ? `读取时间 ${date(data.updatedAt)}` : '正在核对资料'}<small>状态据文档核对，非实时测试</small></span><button className="pc-icon" title="刷新项目资料" aria-label="刷新项目资料" disabled={refreshing} onClick={() => void refresh()}><RefreshCw size={17} /></button></div></header>
      <div className="pc-content">
        {refreshing && <p role="status" className="pc-empty">正在刷新项目资料…</p>}
        {refreshError && <div role="alert" className="pc-error">{refreshError}<button onClick={() => void refresh()}>重试刷新</button></div>}
        {data && view === '总览' && <>
          <section className="pc-section pc-overview-intro"><div className="pc-section-title"><h2>双端主线</h2><Status value="scoped" /></div><div className="pc-mainline"><div><strong>品牌端</strong><span>需求 · 合作 · 验收</span></div><ArrowLeftRight size={24} /><div><strong>创作者端</strong><span>报价 · 执行 · 交付</span></div></div><div className="pc-gate"><strong>当前阶段：Q7 全链回归与独立确认复核已完成（第十四轮 clean）；2026-12-29 平台管理员首次公共授权、最小脱敏安全日志与 X-04 本地生产级收口完成，独立复核复审 APPROVE（0 blockers）；U 收尾与 B—M 复核完成；角色放行 {roleCompleted}/{roleTotal}{pendingRoleNames ? `（${pendingRoleNames}待主控决策）` : ''}</strong><p>U01—U06 已按主控范围决策完成独立复核与收尾审计（范围限定，非无限定全链 verified）；B—M 十二包门禁均 accepted、artifacts 失配 0（GHI releaseReady 仍 false）；联调验收首批 P0 已通过 X-01 跨链权限失效 10 项 + B1 团队角色转换/项目深链 4 项（真实页面+真实API/PG，共14项）；2026-12-29 完成平台管理员首次公共授权、发布后限制/下架审核语义、最小脱敏安全日志与 X-04 本地生产级收口（生产构建、本地全栈容器、备份恢复演练、容量/性能与安全检查；不做公网部署/TLS，B 历史门禁未重签），独立复核复审 APPROVE（0 blockers）；角色计数为 {roleSummary}{pendingRoleNames ? `，${pendingRoleNames}尚未完成，待完整验收与主控决策` : '，全部角色已完成'}。</p><button className="pc-link" onClick={() => changeView('联调验收')}>查看范围边界 <ArrowRight size={15} /></button> <button className="pc-link" onClick={() => changeView('宏观规划')}>宏观规划与后续批次 <ArrowRight size={15} /></button></div></section>
          <section className="pc-section pc-focus"><span className="pc-kicker">当前优先</span><h2>{data.focus.title}</h2><p>{data.focus.reason}</p><ol>{data.focus.steps.map((step, index) => <li key={index}>{step}</li>)}</ol><button className="pc-link" onClick={() => changeView('开发顺序')}>查看开发顺序 <ArrowRight size={15} /></button></section>
          <section className="pc-section"><div className="pc-section-title"><h2>角色放行</h2><span className="pc-muted">按完整验证计数</span></div><div className="pc-roles">{data.roles.map((role, index) => <div key={role.name}><div><h3>{role.name}</h3><strong aria-label={`${role.name} ${role.completed}/${role.total}`} data-role-count>{role.completed}/{role.total}</strong></div><p>{role.roles.join(' · ')}</p><span className="pc-muted">{index === 2 ? '独立平台管理角色' : '目标角色矩阵'} · {role.completed === role.total ? '已完成独立复核放行' : '待主控决策（未完成）'}</span></div>)}</div></section>
          <section className="pc-section"><div className="pc-section-title"><h2>联调清单</h2><button className="pc-link" onClick={() => changeView('联调验收')}>全部验收链 <ArrowRight size={15} /></button></div>{data.chains.map(chain => <button className="pc-chain-summary" key={chain.id} onClick={() => { changeView('联调验收'); window.requestAnimationFrame(() => window.document.getElementById(`chain-${chain.id}`)?.scrollIntoView({ block: 'start' })); }}><span className="pc-code">{chain.id}</span><strong>{chain.title}</strong><Status value={chain.status} chain /><ChevronRight size={16} /></button>)}</section>
          <section className="pc-section pc-doc-summary"><div><h2>项目文档</h2><p className="pc-muted">{data.documents.length} 份 · 原始规划、当前基准、设计、分包与核查记录</p></div><button className="pc-link" onClick={() => changeView('文档库')}>打开文档库 <ArrowRight size={15} /></button></section>
        </>}
        {data && view === '宏观规划' && <>
          <section className="pc-section">
            <div className="pc-section-title"><div><h2>宏观规划</h2><p className="pc-muted">A—S 十九个工作包 · 联调批次 · 后续主线 · 状态据文档核对（2026-12-29），非实时测试</p></div></div>
            <div className="pc-bands" aria-label="工作包分组进度">{data.macro.bands.map(band => <div key={band.title} className="pc-band" data-band-status={band.status}>
              <div className="pc-band-head"><strong>{band.title}</strong><Status value={band.status} /></div>
              <div className="pc-band-codes">{band.codes.map(code => { const item = data.roadmap.find(r => r.code === code); return <button key={code} data-band-stage={code} title={item?.title ?? code} aria-label={`${code} ${item?.title ?? ''}`} onClick={() => { changeView('开发顺序'); setStageCode(code); }}><span className="pc-band-code">{code}</span><span className={`pc-band-dot pc-band-dot-${item?.status ?? 'pending'}`} /></button>; })}</div>
              <p>{band.note}</p>
            </div>)}</div>
            <p className="pc-muted pc-band-legend"><span className="pc-band-dot pc-band-dot-verified" />门禁已验证　<span className="pc-band-dot pc-band-dot-partial" />已有实现 · 未整包放行　<span className="pc-band-dot pc-band-dot-pending" />待实现 / 待核查；点击字母进入该阶段详情</p>
          </section>
          <section className="pc-section">
            <div className="pc-section-title"><div><h2>联调验收批次</h2><p className="pc-muted">按 U01—U06 backlog §9 · 全部真实页面 + 真实 API/PostgreSQL，不以 mock 折算证据</p></div></div>
            <ol className="pc-batches" aria-label="联调批次时间线">{data.macro.batches.map(batch => <li key={batch.id} className="pc-batch" data-batch-status={batch.status}>
              <div className="pc-batch-head"><span className={`pc-batch-state pc-batch-state-${batch.status}`}>{batch.status === 'done' && <Check size={12} />}{batchLabels[batch.status]}</span><strong>{batch.title}</strong>{batch.date && <small>{batch.date}</small>}</div>
              <ul>{batch.items.map((item, index) => <li key={index}>{item}</li>)}</ul>
              <p className="pc-muted">{batch.evidence}</p>
            </li>)}</ol>
          </section>
          <section className="pc-section">
            <div className="pc-section-title"><div><h2>批次之后的主线</h2><p className="pc-muted">角色计数按完整验收口径记录；当前为 {roleSummary}{pendingRoleNames ? `（${pendingRoleNames}尚未完成）` : ''}</p></div></div>
            <div className="pc-lines">{data.macro.lines.map(line => <div key={line.id} className="pc-line" data-line-status={line.status}>
              <div className="pc-batch-head"><span className={`pc-batch-state pc-batch-state-${line.status === 'blocked' ? 'later' : line.status}`}>{lineLabels[line.status]}</span><strong>{line.title}</strong></div>
              <p>{line.summary}</p>
            </div>)}</div>
            <div className="pc-paused"><h3><CirclePause size={15} /> 按主控决定暂停 / 搁置</h3><ul>{data.macro.paused.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
            {evidence(data.macro.evidenceDocIds)}
          </section>
        </>}
        {data && view === '开发顺序' && <section className="pc-section">
          <div className="pc-section-title"><div><h2>开发顺序</h2><p className="pc-muted">A—S · 原始规划工时与前置依赖</p></div><span className="pc-muted">{data.roadmap.length} 个阶段</span></div>
          <div className="pc-roadmap-layout">
            <div className="pc-roadmap" aria-label="开发阶段">{data.roadmap.map(item => <button key={item.code} data-stage={item.code} aria-pressed={stage?.code === item.code} onClick={() => chooseStage(item.code)}>
              <span className="pc-stage-code">{item.code}</span><span className="pc-stage-title"><strong>{item.title}</strong><small>前置 {item.dependencies.join(' / ') || '无'} · {item.hours === null ? '原估时见外部总规划' : `${item.hours} 小时`}</small></span><Status value={item.status} /><ChevronRight size={14} />
            </button>)}</div>
            {stage && <section ref={stageDetail} className="pc-stage-detail" aria-label="阶段详情">
              <div className="pc-section-title"><h2>{stage.code} · {stage.title}</h2><Status value={stage.status} /></div><p className="pc-muted">{stage.hours === null ? '原始总规划不在本仓库，原估时不展示；标题取自仓库内验收文档' : `原规划估时 ${stage.hours} 小时`}</p>
              <div className="pc-dependencies"><span>前置阶段</span>{stage.dependencies.length ? stage.dependencies.map(code => <button key={code} aria-label={`前置 ${code}`} onClick={() => chooseStage(code)}>{code}<ArrowRight size={12} /></button>) : <span className="pc-muted">无</span>}</div>
              <div className="pc-covered"><h3>已有交付</h3>{bullets(stage.delivered, '尚未记录交付')}</div><div className="pc-missing"><h3>剩余缺口</h3>{bullets(stage.remaining, '未记录缺口，仍以验收证据为准')}</div>{evidence(stage.evidenceDocIds)}
            </section>}
          </div>
        </section>}
        {data && view === '联调验收' && <section className="pc-section"><div className="pc-section-title"><div><h2>联调验收</h2><p className="pc-muted">U01—U06 · 均为范围限定正式整链关闭（非无限定全链 verified）</p></div><Status value="scoped" chain /></div>{data.chains.map(chain => <section id={`chain-${chain.id}`} className="pc-chain" data-chain={chain.id} key={chain.id}><div className="pc-section-title"><h3><span className="pc-code">{chain.id}</span>{chain.title}</h3><Status value={chain.status} chain /></div><div className="pc-chain-columns"><div className="pc-covered"><h3>已有覆盖</h3>{bullets(chain.covered, '尚未记录覆盖')}</div><div className="pc-missing"><h3>{chain.status === 'scoped' ? '范围边界与未宣称' : '放行缺口'}</h3>{bullets(chain.missing, chain.status === 'scoped' ? '未记录范围边界' : '未记录缺口，仍需核查证据')}</div></div>{evidence(chain.evidenceDocIds)}</section>)}</section>}
        {data && view === '文档库' && <section className="pc-section"><div className="pc-section-title"><h2>文档库</h2><span className="pc-muted">{docs.length} / {data.documents.length} 份</span></div><div className="pc-doc-toolbar"><label className="pc-search"><Search size={17} /><input type="search" aria-label="搜索文档标题或路径" placeholder="搜索标题或路径" value={query} onChange={event => setQuery(event.target.value)} /></label><select aria-label="文档分类" value={category} onChange={event => setCategory(event.target.value)}>{['全部分类', ...new Set(data.documents.map(doc => doc.category))].map(value => <option key={value}>{value}</option>)}</select>{(query || category !== '全部分类') && <button className="pc-link" onClick={() => { setQuery(''); setCategory('全部分类'); }}>清除筛选</button>}</div><div className="pc-library"><div className="pc-doc-list" aria-label="文档目录">{docs.length ? docs.map(doc => <button data-document={doc.id} aria-pressed={selectedId === doc.id} key={doc.id} onClick={() => openDocument(doc.id)}><span className="pc-doc-category">{doc.category}</span><strong>{doc.title}</strong><small>{doc.path}</small></button>) : <p className="pc-empty">没有匹配的文档</p>}</div><section className="pc-reader" aria-busy={documentLoading} aria-label="文档阅读区"><div className="pc-reader-heading"><h2 ref={readerHeading} tabIndex={-1}>{selected?.title ?? '选择文档'}</h2>{selected && <><p>{selected.path}</p><small>来源 ID {selected.id} · {(selected.bytes / 1024).toFixed(1)} KB<br />修改于 {date(selected.updatedAt)}</small></>}</div>{documentLoading && <p role="status" className="pc-empty">正在读取文档…</p>}{documentError && <div className="pc-error" role="alert">{documentError}<button onClick={() => setRetry(value => value + 1)}>重试读取</button></div>}{!selected && <p className="pc-empty">尚未选择文档</p>}{document && <article aria-label="文档正文" className="pc-markdown"><Markdown remarkPlugins={[remarkGfm]} skipHtml components={{ pre: ({children}) => {const child = Children.toArray(children)[0]; return isValidElement<{className?: string}>(child) && child.props.className === 'language-mermaid' ? <>{children}</> : <pre role="region" aria-label="代码片段" tabIndex={0}>{children}</pre>;}, code: ({className, children}) => className === 'language-mermaid' ? <DiagramBlock source={String(children)}/> : <code className={className}>{children}</code>, img: ({ alt }) => <span className="pc-muted">[图片：{alt || '无描述'}]</span>, a: ({ href, children }) => { const target = documentTarget(href ?? '', document.document.path, data.documents); if (target) return <button className="pc-inline-link" onClick={() => openDocument(target.id)}>{children}</button>; try { const url = new URL(href ?? ''); if (url.protocol === 'https:' && !url.username && !url.password) return <a href={url.href} target="_blank" rel="noopener noreferrer">{children}</a>; } catch { /* Unknown local references remain text. */ } return <span>{children}</span>; }, table: ({ children }) => <div className="pc-table-scroll" role="region" aria-label="文档表格" tabIndex={0}><table>{children}</table></div> }}>{document.content}</Markdown></article>}</section></div></section>}
      </div>
    </main>
  </div>;
}
