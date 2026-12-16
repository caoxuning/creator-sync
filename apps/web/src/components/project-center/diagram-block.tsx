'use client';

import {useEffect, useId, useState} from 'react';
import {Download, Maximize2, RotateCcw, ZoomIn, ZoomOut} from 'lucide-react';
import {Modal} from '../ui';
import {diagramSource, exportSize} from './diagram-policy';

type Rendered = {url: string; width: number; height: number};
let renderQueue: Promise<unknown> = Promise.resolve();

async function render(source: string, id: string): Promise<Rendered> {
  const previous = renderQueue;
  const job = previous.catch(() => undefined).then(async () => {
    const mermaid = (await import('mermaid')).default;
    mermaid.initialize({startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, htmlLabels: false,
      secure: ['securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'htmlLabels', 'theme'],
      maxTextSize: 60000, theme: 'base', fontFamily: 'Arial, Microsoft YaHei, sans-serif',
      themeVariables: {primaryColor: '#f0f5f2', primaryTextColor: '#202923', primaryBorderColor: '#638071',
        lineColor: '#64736a', secondaryColor: '#f2f5f8', tertiaryColor: '#fafafa', fontSize: '15px'},
      flowchart: {htmlLabels: false, useMaxWidth: false}, er: {useMaxWidth: false}});
    const {svg} = await mermaid.render(id, diagramSource(source));
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const box = parsed.documentElement.getAttribute('viewBox')?.split(/[ ,]+/).map(Number);
    const width = box?.[2], height = box?.[3];
    if (parsed.querySelector('parsererror') || !width || !height) throw Error('Invalid diagram image');
    // Render only as an image: no generated markup or active SVG enters the page DOM.
    return {url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, width, height};
  });
  renderQueue = job;
  return job;
}

export function DiagramBlock({source}: {source: string}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [image, setImage] = useState<Rendered | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let current = true;
    setImage(null); setError(''); setExpanded(false); setZoom(1);
    void render(source, `architecture${id}`).then(result => {if (current) setImage(result);})
      .catch(() => {if (current) setError('图表暂时无法绘制，请核对源文档。');});
    return () => {current = false;};
  }, [source, id]);
  async function download() {
    if (!image) return;
    setSaving(true); setError('');
    try {
      const img = new Image(); img.src = image.url; await img.decode();
      const size = exportSize(image.width, image.height);
      const canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height;
      const context = canvas.getContext('2d'); if (!context) throw Error('Canvas unavailable');
      context.fillStyle = '#ffffff'; context.fillRect(0, 0, size.width, size.height); context.drawImage(img, 0, 0, size.width, size.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(Error('Export failed')), 'image/png'));
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = 'brand-content-architecture.png'; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {setError('图片导出失败，请重试。');} finally {setSaving(false);}
  }
  const tools = <><button type="button" title="放大查看图表" aria-label="放大查看图表" disabled={!image} onClick={() => setExpanded(true)}><Maximize2 size={16}/></button><button type="button" title="下载图表 PNG" aria-label="下载图表 PNG" disabled={!image || saving} onClick={() => void download()}><Download size={16}/></button></>;
  return <figure className="pc-diagram" data-diagram-state={image ? 'ready' : error ? 'error' : 'loading'}>
    <div className="pc-diagram-toolbar">{tools}</div>
    {image ? <img className="pc-diagram-image" src={image.url} alt="架构与业务设计图" width={image.width} height={image.height}/> : !error && <p role="status">正在绘制图表…</p>}
    {error && <p role="alert">{error}</p>}
    <Modal open={expanded} onOpenChange={setExpanded} title="架构与业务设计图" description="">
      <div className="pc-diagram-expanded">
        <div className="pc-diagram-toolbar"><button type="button" title="缩小图表" aria-label="缩小图表" disabled={zoom <= 0.5} onClick={() => setZoom(value => Math.max(.5, value - .25))}><ZoomOut size={17}/></button><output>{Math.round(zoom * 100)}%</output><button type="button" title="放大图表" aria-label="放大图表" disabled={zoom >= 3} onClick={() => setZoom(value => Math.min(3, value + .25))}><ZoomIn size={17}/></button><button type="button" title="恢复原比例" aria-label="恢复原比例" onClick={() => setZoom(1)}><RotateCcw size={17}/></button><button type="button" title="下载图表 PNG" aria-label="下载图表 PNG" disabled={saving} onClick={() => void download()}><Download size={17}/></button></div>
        <div className="pc-diagram-viewport" tabIndex={0} role="region" aria-label="放大的图表">{image && <img src={image.url} alt="架构与业务设计图（放大）" style={{width: `${image.width * zoom}px`, maxWidth: 'none', height: 'auto'}}/>}</div>
      </div>
    </Modal>
  </figure>;
}
