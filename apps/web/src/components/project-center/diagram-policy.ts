export function diagramSource(value: string): string {
  const source = value.trim();
  if (source.length > 60000 || /\0|%%\{|^---|^\s*click\s/mi.test(source) || /https?:\/\/|data:|javascript:|file:|url\s*\(|\b(?:img|image|icon)\s*:|<(?:img|iframe|script)\b|!\[/i.test(source) || !/^(flowchart|graph|erDiagram|sequenceDiagram)\b/.test(source)) {
    throw Error('Unsupported diagram source');
  }
  return source;
}

export function exportSize(width: number, height: number): {width: number; height: number} {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw Error('Invalid diagram dimensions');
  const scale = Math.min(2400 / width, 4000 / width, 4000 / height);
  return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))};
}
