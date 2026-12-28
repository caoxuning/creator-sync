"use client";

// 昼夜天体开关（F「苔原与潮池」，docs/design-review/昼夜合并系统F.md）。
// 显式选择存 localStorage（bcp:theme）；未选择时跟随系统 prefers-color-scheme。
// 首帧主题由 theme-boot.tsx 的内联脚本在绘制前写入 data-theme，本组件只负责交互与同步。
// 开发模式 Strict Mode 的重挂载会把 <html> 属性重置回 JSX 管理的值（清掉脚本写的 data-theme），
// 故初始回写用 useLayoutEffect 在绘制前补上；生产构建中这是无操作（官方指引同名章节）。
import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Theme = "day" | "night";

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem("bcp:theme");
    return value === "day" || value === "night" ? value : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
}

type ThemeOverride = Theme | null;

function applyTheme(theme: Theme, override: ThemeOverride = storedTheme()) {
  document.documentElement.dataset.theme = theme;
  // <meta name="color-scheme"> 与 CSS color-scheme / 显式选择保持同步：
  // 未选择时声明 "light dark" 跟随系统；显式选择后固定为 light / dark。
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = override ? (override === "night" ? "dark" : "light") : "light dark";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("day");
  const override = useRef<ThemeOverride>(null);
  useLayoutEffect(() => {
    const stored = storedTheme();
    override.current = stored;
    const initial = stored ?? systemTheme();
    setTheme(initial);
    applyTheme(initial, stored);
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      // 用户未显式选择时才跟随系统实时变化；显式选择后即使系统后来变化也保持。
      if (override.current) return;
      const next = systemTheme();
      setTheme(next);
      applyTheme(next, null);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== "bcp:theme" && event.key !== null) return;
      const stored = storedTheme();
      override.current = stored;
      const next = stored ?? systemTheme();
      setTheme(next);
      applyTheme(next, stored);
    };
    media.addEventListener("change", onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  function flip() {
    const next: Theme = theme === "day" ? "night" : "day";
    let stored: ThemeOverride = null;
    try {
      if (next === systemTheme()) localStorage.removeItem("bcp:theme");
      else {
        localStorage.setItem("bcp:theme", next);
        stored = next;
      }
    } catch {}
    override.current = stored;
    setTheme(next);
    applyTheme(next, stored);
  }
  const night = theme === "night";
  return (
    <button
      type="button"
      className="icon-button theme-toggle"
      data-testid="theme-toggle"
      aria-label={night ? "切换到日间模式" : "切换到夜间模式"}
      title={night ? "切换到日间模式" : "切换到夜间模式"}
      aria-pressed={night}
      onClick={flip}
    >
      <svg viewBox="0 0 30 30" width={19} height={19} aria-hidden="true">
        <g className="theme-sun">
          <circle cx="15" cy="15" r="6" fill="currentColor" />
          <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <line x1="15" y1="2.5" x2="15" y2="6" />
            <line x1="15" y1="24" x2="15" y2="27.5" />
            <line x1="2.5" y1="15" x2="6" y2="15" />
            <line x1="24" y1="15" x2="27.5" y2="15" />
            <line x1="6.2" y1="6.2" x2="8.6" y2="8.6" />
            <line x1="21.4" y1="21.4" x2="23.8" y2="23.8" />
            <line x1="6.2" y1="23.8" x2="8.6" y2="21.4" />
            <line x1="21.4" y1="8.6" x2="23.8" y2="6.2" />
          </g>
        </g>
        <path
          className="theme-moon"
          d="M20.5 18.8 A 8.5 8.5 0 1 1 13.2 5.4 A 7 7 0 0 0 20.5 18.8 Z"
          fill="currentColor"
        />
      </svg>
    </button>
  );
}