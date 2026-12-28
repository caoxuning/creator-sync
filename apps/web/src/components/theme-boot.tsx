"use client";

// 首帧前写入昼夜主题，避免夜间用户看到白闪。显式选择（bcp:theme）优先于系统偏好；
// 存储不可用（隐私模式等）时静默回退系统偏好。
// 直接把 <script> 写进 JSX 会触发 React 19 告警（客户端导航时不执行）；
// 按官方指引（node_modules/next/dist/docs/app/guides/preventing-flash-before-hydration.md）
// 用 useServerInsertedHTML 注入：脚本只随首个文档执行一次，data-theme 在后续导航间保留。
import { useRef } from "react";
import { useServerInsertedHTML } from "next/navigation";

const themeBoot = `try{var s=localStorage.getItem("bcp:theme"),o=s==="day"||s==="night",t=o?s:(window.matchMedia("(prefers-color-scheme: dark)").matches?"night":"day");document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="color-scheme"]');if(m)m.content=o?(t==="night"?"dark":"light"):"light dark";}catch(e){try{document.documentElement.dataset.theme=window.matchMedia("(prefers-color-scheme: dark)").matches?"night":"day";}catch(e2){}}`;

export function ThemeBoot() {
  // 服务端每次 flush 都会调用回调，用 ref 保证脚本只注入一次。
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: themeBoot }} />;
  });
  return null;
}