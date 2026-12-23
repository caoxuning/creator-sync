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
        <Link href="/workspaces" className="brand auth-brand">
          <Layers2 size={25} aria-hidden="true" />
          <span>品牌内容工作台</span>
        </Link>
        <div className="auth-poster-mid">
          <h1>
            把品牌的想法，
            <br />
            交到对的人手里。
          </h1>
          <p className="auth-lede">
            从需求简报、内容计划到创作交付与验收，品牌与创作者在同一张工作台上推进每一步。
          </p>
          <div className="auth-steps" aria-label="协作流程">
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
              <img
                src="/design-lab/mountain.jpg"
                alt=""
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="auth-shot">
              <img
                src="/design-lab/forest.jpg"
                alt=""
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="auth-shot">
              <img
                src="/design-lab/camp.jpg"
                alt=""
                loading="lazy"
                decoding="async"
              />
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
          <h1>{register ? "创建账户" : "登录工作台"}</h1>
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
          <form onSubmit={submit} className="form-stack">
            <Feedback error={error} />
            {register ? (
              <div className="field">
                <label htmlFor="name">姓名</label>
                <input
                  id="name"
                  name="name"
                  autoComplete="name"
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
                autoComplete="email"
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
                  minLength={register ? 10 : undefined}
                  maxLength={128}
                  required
                  disabled={busy}
                  defaultValue={seed?.password}
                />
                <IconAction
                  label={visible ? "隐藏密码" : "显示密码"}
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
