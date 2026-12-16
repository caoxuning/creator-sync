import { useEffect, useRef, type ReactNode } from 'react';
export function MessagingModal({ title, children, close, busy = false }: {
    title: string;
    children: ReactNode;
    close: () => void;
    busy?: boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close(); }, []);
    return <dialog ref={ref} className="MessagingModal" role="alertdialog" aria-label={title} onCancel={e => { e.preventDefault(); if (!busy)
        close(); }} onKeyDown={e => { if (e.key === 'Tab') {
        const nodes = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]') ?? []);
        if (!nodes.length)
            return;
        const first = nodes[0], last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
        }
        else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    } }}><h2>{title}</h2>{children}</dialog>;
}
