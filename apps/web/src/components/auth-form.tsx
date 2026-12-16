"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Layers2, LoaderCircle } from "lucide-react";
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
import { Feedback, IconAction, LoadError, Loading } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const register = mode === "register";
  const { user, loading, error: sessionError, refresh, setUser } = useSession();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingInvitation, setPendingInvitation] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryAttempt, setEntryAttempt] = useState(0);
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
    <div className="auth-page">
      <Link href="/workspaces" className="brand auth-brand">
        <Layers2 size={25} aria-hidden="true" />
        <span>品牌内容工作台</span>
      </Link>
      <main className="auth-main">
        <div className="auth-heading">
          <span className="eyebrow">账户</span>
          <h1>{register ? "创建账户" : "登录工作台"}</h1>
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
              className="button primary full"
              type="submit"
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle size={17} className="spin" aria-hidden="true" />
              ) : (
                <ArrowRight size={17} aria-hidden="true" />
              )}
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
      <footer className="auth-footer">品牌内容工作台 · 账户与协作</footer>
    </div>
  );
}
