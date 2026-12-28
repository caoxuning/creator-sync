"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Layers2, LoaderCircle } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { authenticationDestination, invitationStorage } from "@/lib/domain";
import {
  lastWorkspace,
  loginDestination,
  preferenceStorage,
} from "@/lib/workspace-entry";
import type { User, WorkspaceList } from "@/lib/types";
import type { components } from "@/lib/generated-api";
import { pageRequest } from './detail-page/request';
import { useSession } from "./session";
import { ThemeToggle } from "./theme-toggle";
import { Feedback, IconAction, LoadError, Loading } from "./ui";

// 开发环境登录预填（仅 login 模式由服务端守卫传入；生产恒为 null）。
export type AuthPrefill = { email: string; password: string } | null;

export function AuthForm({ mode, prefill = null }: { mode: "login" | "register"; prefill?: AuthPrefill }) {
  const register = mode === "register";
  const seed = register ? null : prefill;
  const { user, loading, error: sessionError, refresh, setUser } = useSession();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingInvitation, setPendingInvitation] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryAttempt, setEntryAttempt] = useState(0);
  // 主按钮动作反馈（F 试样「昼落土/夜光浪」）：提交瞬间点亮一次，动画结束即熄。
  const [fired, setFired] = useState(false);
  useEffect(() => {
    const invited =
      authenticationDestination(invitationStorage()) === "/invite";
    setPendingInvitation(invited);
    if (!user) return;
    if (invited) {
      router.replace("/invite");
      return;
    }
    const controller = new AbortController();
    setEntryError(null);
    const next = new URLSearchParams(window.location.search).get("next");
    const options = {signal:controller.signal,active:()=>!controller.signal.aborted};
    Promise.all([
      pageRequest<WorkspaceList>("/workspaces", options),
      pageRequest<components['schemas']['PlatformCapabilities']>("/auth/capabilities", options),
    ]).then(
      ([spaces, capabilities]) => {
        if (!controller.signal.aborted) {
          if (!capabilities || typeof capabilities.platform_admin !== 'boolean') {
            setEntryError('无法确认账户入口权限，请重试。');
            return;
          }
          router.replace(
            loginDestination(
              spaces.items,
              next,
              lastWorkspace(preferenceStorage(), user.id),
              capabilities.platform_admin,
            ),
          );
        }
      },
      (reason) => {
        if (!controller.signal.aborted) setEntryError(errorMessage(reason));
      },
    );
    return () => controller.abort();
  }, [user, router, entryAttempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFired(true);
    setError(null);
    try {
      const value = await api<User>(`/auth/${mode}`, {
        method: "POST",
        body: {
          email: String(form.get("email")).trim().toLowerCase(),
          password: String(form.get("password")),
          ...(register ? { name: String(form.get("name")).trim() } : {}),
        },
      });
      setUser(value);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-split">
      <div className="auth-poster">
        {/* 活的场景层（F「苔原与潮池」）：白天雾漫山脊，夜里浮游发光；纯装饰，不进读屏。 */}
        <div className="auth-scene" aria-hidden="true">
          <div className="auth-fog a" />
          <div className="auth-fog b" />
          <div className="auth-fog c" />
          <div className="auth-plankton">
            <i style={{ left: "12%", top: "64%", width: 4, height: 4 }} />
            <i style={{ left: "22%", top: "78%", width: 3, height: 3, animationDelay: "1.2s" }} />
            <i style={{ left: "31%", top: "58%", width: 5, height: 5, animationDelay: "2.6s" }} />
            <i style={{ left: "44%", top: "84%", width: 3, height: 3, animationDelay: ".8s" }} />
            <i style={{ left: "56%", top: "70%", width: 4, height: 4, animationDelay: "3.4s" }} />
            <i style={{ left: "66%", top: "88%", width: 3, height: 3, animationDelay: "1.9s" }} />
            <i style={{ left: "74%", top: "62%", width: 5, height: 5, animationDelay: "4.2s" }} />
            <i style={{ left: "85%", top: "76%", width: 3, height: 3, animationDelay: "2.1s" }} />
            <i style={{ left: "93%", top: "66%", width: 4, height: 4, animationDelay: "5s" }} />
            <i style={{ left: "8%", top: "88%", width: 3, height: 3, animationDelay: "3.8s" }} />
          </div>
          <div className="auth-pool-light" />
          <div className="auth-ridge">
            <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
              <path className="r1" d="M0 210 L180 150 L340 200 L520 120 L700 190 L880 140 L1060 205 L1240 155 L1440 200 L1440 320 L0 320 Z" />
              <path className="r2" d="M0 260 L220 205 L420 250 L640 185 L860 245 L1080 200 L1300 250 L1440 220 L1440 320 L0 320 Z" />
              <path className="r3" d="M0 300 L260 255 L500 292 L760 240 L1020 290 L1260 258 L1440 288 L1440 320 L0 320 Z" />
            </svg>
          </div>
        </div>
        <Link href="/workspaces" className="brand auth-brand">
          <Layers2 size={25} aria-hidden="true" />
          <span>品牌内容工作台</span>
        </Link>
        <div className="auth-poster-mid">
          <div className="auth-poster-title words-day">
            内容在雾里
            <br />
            慢慢长出来
          </div>
          <div className="auth-poster-title words-night">
            夜里退潮
            <br />
            光留在池子里
          </div>
          <p className="auth-lede words-day">
            品牌与创作者的内容协作平台——从需求简报、内容计划到创作交付与验收，在同一张工作台上推进每一步。
          </p>
          <p className="auth-lede words-night">
            同一个平台的夜里，作品在发光。点右上角月亮回到白天；需求、计划、交付与验收，昼夜都在同一张工作台上。
          </p>
          <div className="auth-steps" role="group" aria-label="协作流程">
            <div className="auth-step">
              <span>01</span>
              <strong>需求简报</strong>
            </div>
            <div className="auth-step">
              <span>02</span>
              <strong>内容计划</strong>
            </div>
            <div className="auth-step">
              <span>03</span>
              <strong>创作与审阅</strong>
            </div>
            <div className="auth-step">
              <span>04</span>
              <strong>验收归档</strong>
            </div>
          </div>
        </div>
        <div>
          <div className="auth-strip" aria-hidden="true">
            <div className="auth-shot">
              <picture>
                <source type="image/avif" srcSet="/design-lab/mountain-320.avif 320w, /design-lab/mountain-640.avif 640w" sizes="(max-width: 760px) 32vw, 220px" />
                <img
                  src="/design-lab/mountain.jpg"
                  srcSet="/design-lab/mountain-320.jpg 320w, /design-lab/mountain-640.jpg 640w, /design-lab/mountain.jpg 1400w"
                  sizes="(max-width: 760px) 32vw, 220px"
                  alt=""
                  width={1400}
                  height={1001}
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
            <div className="auth-shot">
              <picture>
                <source type="image/avif" srcSet="/design-lab/forest-320.avif 320w, /design-lab/forest-640.avif 640w" sizes="(max-width: 760px) 22vw, 170px" />
                <img
                  src="/design-lab/forest.jpg"
                  srcSet="/design-lab/forest-320.jpg 320w, /design-lab/forest-640.jpg 640w, /design-lab/forest.jpg 1400w"
                  sizes="(max-width: 760px) 22vw, 170px"
                  alt=""
                  width={1400}
                  height={935}
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
            <div className="auth-shot">
              <picture>
                <source type="image/avif" srcSet="/design-lab/camp-320.avif 320w, /design-lab/camp-640.avif 640w" sizes="(max-width: 760px) 22vw, 170px" />
                <img
                  src="/design-lab/camp.jpg"
                  srcSet="/design-lab/camp-320.jpg 320w, /design-lab/camp-640.jpg 640w, /design-lab/camp.jpg 1400w"
                  sizes="(max-width: 760px) 22vw, 170px"
                  alt=""
                  width={1400}
                  height={933}
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
          </div>
          <div className="auth-strip-note">
            <span>样片台 · 内容示意</span>
            <span>示意图片，仅用于设计展示</span>
          </div>
        </div>
      </div>
      <div className="auth-panel">
      <div className="auth-theme-corner">
        <ThemeToggle />
      </div>
      <main className="auth-main">
        <div className="auth-heading">
          <h1 id="auth-title">{register ? "创建账户" : "登录工作台"}</h1>
          <p className="auth-sub">
            {register
              ? "创建账户后，用受邀邮箱接受工作区邀请即可开始协作。"
              : "使用你在工作区中的邮箱和密码继续。"}
          </p>
        </div>
        {pendingInvitation ? (
          <p className="notice">登录后继续接受工作区邀请</p>
        ) : null}
        {loading ? (
          <Loading label="正在确认登录状态" />
        ) : user ? (
          entryError ? (
            <LoadError
              message={entryError}
              retry={() => setEntryAttempt((value) => value + 1)}
            />
          ) : (
            <Loading label="正在打开工作台" />
          )
        ) : sessionError ? (
          <LoadError message={sessionError} retry={refresh} />
        ) : (
          <form onSubmit={submit} className="form-stack" aria-labelledby="auth-title">
            <Feedback error={error} />
            {register ? (
              <div className="field">
                <label htmlFor="name">姓名</label>
                <input
                  id="name"
                  name="name"
                  autoComplete="name"
                  enterKeyHint="next"
                  maxLength={80}
                  required
                  disabled={busy}
                />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="email">邮箱</label>
              <input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint={register ? "next" : "done"}
                spellCheck={false}
                required
                maxLength={254}
                disabled={busy}
                defaultValue={seed?.email}
              />
            </div>
            <div className="field">
              <label htmlFor="password">
                密码
                {register ? (
                  <span className="label-note">10–128 个字符</span>
                ) : null}
              </label>
              <div className="password-input">
                <input
                  id="password"
                  name="password"
                  type={visible ? "text" : "password"}
                  autoComplete={register ? "new-password" : "current-password"}
                  enterKeyHint="done"
                  minLength={register ? 10 : undefined}
                  maxLength={128}
                  required
                  disabled={busy}
                  defaultValue={seed?.password}
                />
                <IconAction
                  label={visible ? "隐藏密码" : "显示密码"}
                  pressed={visible}
                  controls="password"
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? (
                    <EyeOff size={19} aria-hidden="true" />
                  ) : (
                    <Eye size={19} aria-hidden="true" />
                  )}
                </IconAction>
              </div>
            </div>
            <button
              className={`button primary full${fired ? " act-fired" : ""}`}
              type="submit"
              disabled={busy}
              onAnimationEnd={(event) => {
                // 只认按钮自身的落土动画或夜间 ::before 光浪；忽略内部转圈的 spin。
                if (event.animationName === "act-sink" || event.animationName === "act-surge") setFired(false);
              }}
            >
              {busy ? (
                <LoaderCircle size={17} className="spin" aria-hidden="true" />
              ) : null}
              {busy ? "正在提交..." : register ? "注册并登录" : "登录"}
            </button>
          </form>
        )}
        <p className="auth-alternate">
          {register ? "已有账户？" : "还没有账户？"}
          <Link href={register ? "/login" : "/register"}>
            {register ? "登录" : "创建账户"}
          </Link>
        </p>
      </main>
      <footer className="auth-footer">
        <span className="auth-dev">本地开发与验收环境</span>
        <span>品牌内容工作台 · 账户与协作</span>
      </footer>
      </div>
    </div>
  );
}
