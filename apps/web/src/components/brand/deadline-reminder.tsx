"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, BellRing, CalendarClock, X } from "lucide-react";
import { useSession } from "../session";
import type { CalendarItem } from "@/lib/planning";
import {
  upcomingItems,
  reminderStorageKey,
  claimDailyReminder,
} from "@/lib/home-reminders";

export function DeadlineReminder({
  workspaceId,
  today,
  items,
}: {
  workspaceId: string;
  today: string;
  items: CalendarItem[];
}) {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const attempted = useRef<string | null>(null);
  const upcoming = upcomingItems(items, today);
  const key = user ? reminderStorageKey(user.id, workspaceId) : null;
  useEffect(() => {
    if (!key || !upcoming.length || attempted.current === `${key}:${today}`)
      return;
    attempted.current = `${key}:${today}`;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {}
    if (claimDailyReminder(storage, key, today)) setOpen(true);
  }, [key, today, upcoming.length]);
  if (!upcoming.length || !user) return null;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="cat-button home-deadline-trigger"
          aria-label="查看交期提醒"
          title="查看今天及未来3天的计划交期"
        >
          <BellRing size={16} />
          <span>交期提醒</span>
          <span className="home-state home-state-pending">
            {upcoming.length}
          </span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="cat-scope cat-overlay cat-dialog-overlay" />
        <Dialog.Content className="cat-scope cat-dialog home-deadline-dialog">
          <header className="cat-dialog-head">
            <div>
              <span className="home-deadline-kicker">
                <CalendarClock size={16} />
                临近交期
              </span>
              <Dialog.Title>内容计划交期提醒</Dialog.Title>
            </div>
            <Dialog.Close
              className="cat-icon"
              aria-label="关闭交期提醒"
              title="关闭交期提醒"
            >
              <X size={20} />
            </Dialog.Close>
          </header>
          <Dialog.Description className="home-deadline-description">
            今天及未来3天有 {upcoming.length} 项计划内容到期。
          </Dialog.Description>
          <ul className="home-deadline-list">
            {upcoming.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/app/${workspaceId}/plans?plan=${item.plan_id}&item=${item.id}`}
                  onClick={() => setOpen(false)}
                >
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.plan_name}</span>
                  </div>
                  <span
                    className={`home-state ${item.due_date === today ? "home-state-pending" : "home-state-running"}`}
                  >
                    <time dateTime={item.due_date}>
                      {item.due_date === today
                        ? "今天到期"
                        : `${item.due_date.slice(5).replace("-", "月")}日到期`}
                    </time>
                  </span>
                  <ArrowUpRight size={16} />
                </Link>
              </li>
            ))}
          </ul>
          <footer className="home-deadline-footer">
            <Dialog.Close asChild>
              <button type="button" className="cat-button primary">
                关闭提醒
              </button>
            </Dialog.Close>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
