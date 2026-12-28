'use client';

import {ArrowUp} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';

function focusContent(host:HTMLElement|null){
  const target=host?.querySelector<HTMLElement>('.market-masthead h1')??host?.querySelector<HTMLElement>('h1')??document.getElementById('main-content');
  if(!target) return;
  if(!target.hasAttribute('tabindex')) target.setAttribute('tabindex','-1');
  target.focus({preventScroll:true});
}

/**
 * 市场页的上下滑动态反馈：滚动进度线、吸顶页签毛玻璃与背景点缀的轻微视差。
 * 只写 CSS 自定义属性，不触发整页重渲染；prefers-reduced-motion 下关闭视差与平滑滚动，
 * 仅保留进度线和回到顶部按钮这类功能性反馈。
 */
export function MarketScrollEffects(){
  const sentinel=useRef<HTMLSpanElement>(null);
  const button=useRef<HTMLButtonElement>(null);
  const [showTop,setShowTop]=useState(false);
  useEffect(()=>{
    const host=sentinel.current?.closest<HTMLElement>('.market-page, .market-public');
    if(!host) return;
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const topbar=document.querySelector<HTMLElement>('.brand-frame .topbar');
    let frame=0;
    let initialFrame=0;
    let reduced=motion.matches;
    let lastTopbar=0;
    let maxScroll=1;
    const measureTopbar=()=>{
      const height=topbar?Math.ceil(topbar.getBoundingClientRect().height):0;
      if(height>0&&height!==lastTopbar){
        lastTopbar=height;
        host.style.setProperty('--market-topbar-height',`${height}px`);
      }
    };
    const measureRange=()=>{maxScroll=Math.max(1,document.documentElement.scrollHeight-window.innerHeight);};
    const apply=()=>{
      frame=0;
      const y=window.scrollY||document.documentElement.scrollTop||0;
      const progress=Math.min(1,Math.max(0,y/maxScroll));
      host.style.setProperty('--market-scroll-y',reduced?'0px':`${Math.min(y,1400)}px`);
      host.style.setProperty('--market-scroll-progress',progress.toFixed(4));
      host.classList.toggle('market-scrolled',y>16);
      const next=y>480;
      if(!next&&button.current&&document.activeElement===button.current) focusContent(host);
      setShowTop(previous=>previous===next?previous:next);
    };
    const onScroll=()=>{if(!frame)frame=requestAnimationFrame(apply);};
    const flush=()=>{if(frame){cancelAnimationFrame(frame);frame=0;} apply();};
    const onResize=()=>{measureTopbar();measureRange();onScroll();};
    const onMotion=()=>{reduced=motion.matches;flush();};
    measureTopbar();
    measureRange();
    apply();
    initialFrame=requestAnimationFrame(()=>{measureTopbar();measureRange();onScroll();});
    const topbarObserver=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measureTopbar);
    if(topbar&&topbarObserver) topbarObserver.observe(topbar);
    const rangeObserver=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>{measureRange();onScroll();});
    if(rangeObserver){
      rangeObserver.observe(host);
      if(document.body) rangeObserver.observe(document.body);
    }
    window.addEventListener('scroll',onScroll,{passive:true});
    window.addEventListener('resize',onResize);
    motion.addEventListener?.('change',onMotion);
    return ()=>{
      if(frame)cancelAnimationFrame(frame);
      if(initialFrame)cancelAnimationFrame(initialFrame);
      window.removeEventListener('scroll',onScroll);
      window.removeEventListener('resize',onResize);
      motion.removeEventListener?.('change',onMotion);
      topbarObserver?.disconnect();
      rangeObserver?.disconnect();
      host.style.removeProperty('--market-scroll-y');
      host.style.removeProperty('--market-scroll-progress');
      host.style.removeProperty('--market-topbar-height');
      host.classList.remove('market-scrolled');
    };
  },[]);
  const toTop=()=>{
    const host=sentinel.current?.closest<HTMLElement>('.market-page, .market-public')??null;
    focusContent(host);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top:0,behavior:reduced?'auto':'smooth'});
  };
  return <>
    <span ref={sentinel} className="market-scroll-sentinel" aria-hidden="true"/>
    <button ref={button} type="button" className={`market-to-top${showTop?' is-visible':''}`} onClick={toTop} aria-label="回到顶部" title="回到顶部" tabIndex={showTop?0:-1} aria-hidden={!showTop}>
      <ArrowUp size={18} aria-hidden="true"/>
    </button>
  </>;
}
