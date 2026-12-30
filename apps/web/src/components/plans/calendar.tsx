'use client';

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ImageIcon,
  FileText,
  Video,
  LayoutTemplate,
} from 'lucide-react';
import type { CalendarItem } from '@/lib/planning';
import type { Items } from '@/lib/catalog';
import {
  calendarDays,
  channelLabels,
  contentLabels,
  contentUnits,
  shiftMonth,
  todayDate,
} from '@/lib/planning-domain';
import { useResource } from '@/lib/use-resource';
import { Loading, LoadError } from '../ui';

const icons = {
  image: ImageIcon,
  detail_page: LayoutTemplate,
  short_video: Video,
  article: FileText,
};
export function PlanCalendar({
  base,
  month,
  setMonth,
  brand,
  channel,
  refresh,
  onOpen,
}: {
  base: string;
  month: string;
  setMonth: (month: string) => void;
  brand: string;
  channel: string;
  refresh: number;
  onOpen: (planId: string, itemId?: string) => void;
}) {
  const days = calendarDays(month);
  const params = new URLSearchParams({ from_date: days[0], to_date: days[41] });
  if (brand) params.set('brand_id', brand);
  if (channel) params.set('channel', channel);
  const resource = useResource<Items<CalendarItem>>(
    `${base}/calendar?${params}&_refresh=${refresh}`,
  );
  const grouped = new Map<string, CalendarItem[]>();
  for (const item of resource.data?.items ?? []) {
    const group = grouped.get(item.due_date) ?? [];
    group.push(item);
    grouped.set(item.due_date, group);
  }
  const inMonth = (resource.data?.items ?? []).filter((item) =>
    item.due_date.startsWith(month),
  );
  const today = todayDate();
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, index) => days.slice(index * 7, index * 7 + 7));
  function event(item: CalendarItem) {
    const Icon = icons[item.content_type];
    return (
      <button
        key={item.id}
        className={`plan-calendar-event type-${item.content_type}`}
        aria-label={`${item.due_date} ${item.title} · ${item.plan_name}`}
        onClick={() => onOpen(item.plan_id, item.id)}
      >
        <span>
          <Icon size={14} />
          {channelLabels[item.channel]}
        </span>
        <strong>{item.title}</strong>
        <small>
          {item.quantity}
          {contentUnits[item.content_type]} · {item.plan_name}
        </small>
      </button>
    );
  }
  return (
    <section className="plan-calendar" aria-label="内容计划日历">
      <header className="plan-calendar-toolbar">
        <div className="cat-inline">
          <CalendarDays size={19} />
          <label className="sr-only" htmlFor="plan-month">
            计划月份
          </label>
          <input
            id="plan-month"
            type="month"
            aria-label="计划月份"
            required
            min="1900-01"
            max="2100-12"
            value={month}
            onChange={(e) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value))
                setMonth(e.target.value);
            }}
          />
        </div>
        <div className="cat-inline">
          <button
            className="cat-icon"
            aria-label="上个月"
            title="上个月"
            disabled={month <= '1900-01'}
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="cat-button quiet"
            onClick={() => setMonth(today.slice(0, 7))}
          >
            本月
          </button>
          <button
            className="cat-icon"
            aria-label="下个月"
            title="下个月"
            disabled={month >= '2100-12'}
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </header>
      {resource.loading ? (
        <Loading label="正在加载日历" />
      ) : resource.error ? (
        <LoadError message={resource.error} retry={resource.reload} />
      ) : (
        <>
          <div className="plan-calendar-summary">
            {month.replace('-', '年')}月{' '}
            <span>{inMonth.length} 个已排期内容项</span>
          </div>
          <div className="plan-month-grid" role="grid" aria-label={`${month.replace('-', '年')}月内容计划`}>
            <div className="plan-weekdays" role="row">
              {['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map(
                (day) => (
                  <span key={day} role="columnheader">{day}</span>
                ),
              )}
            </div>
            <div className="plan-calendar-days" role="rowgroup">
              {weeks.map((week) => (
                <div className="plan-calendar-week" role="row" key={week[0]}>
                  {week.map((day) => {
                    const events = grouped.get(day) ?? [];
                    return (
                      <div
                        className={`plan-day${!day.startsWith(month) ? ' adjacent' : ''}`}
                        key={day}
                        role="gridcell"
                        aria-label={`${day}${events.length ? `，${events.length} 项内容` : '，无内容'}`}
                        aria-current={day === today ? 'date' : undefined}
                      >
                        <time dateTime={day} className={day === today ? 'today' : ''}>
                          {Number(day.slice(-2))}
                        </time>
                        <div className="plan-day-events">
                          {events.map(event)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="plan-mobile-agenda">
            {days
              .filter((day) => day.startsWith(month) && grouped.has(day))
              .map((day) => (
                <section key={day}>
                  <h3>
                    <time dateTime={day}>{Number(day.slice(-2))} 日</time>
                  </h3>
                  {(grouped.get(day) ?? []).map(event)}
                </section>
              ))}
          </div>
          {inMonth.length === 0 && (
            <div className="cat-empty compact">
              <CalendarDays size={30} />
              <h3>本月没有已排期内容</h3>
            </div>
          )}
        </>
      )}
    </section>
  );
}
