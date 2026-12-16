import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import { formatIstDateTime } from '../../shared/coachflowRules.ts';
import type { NotificationItem } from '../../shared/types.ts';
import { useToast } from './ToastProvider.tsx';

export function NotificationsPanel({ apiBasePath }: { apiBasePath: string }) {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{ notifications: NotificationItem[] }>(
      `${apiBasePath}/notifications`,
      { accessToken },
    );
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load notifications.');
    } else {
      setItems(res.data.notifications);
    }
    setLoading(false);
  }, [accessToken, apiBasePath]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const markRead = async (id: string) => {
    const res = await apiRequest(`${apiBasePath}/notifications/${id}/read`, {
      method: 'PATCH',
      accessToken,
    });
    if (res.ok) {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      showToast({ type: 'success', title: 'Notification marked read' });
    }
  };

  const markAllRead = async () => {
    const res = await apiRequest(`${apiBasePath}/notifications/read-all`, {
      method: 'POST',
      accessToken,
    });
    if (res.ok) {
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      showToast({ type: 'success', title: 'All notifications marked read' });
    }
  };

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <section className="yagpal-enter rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-950 dark:text-white">
            Notification Centre
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            {unreadCount} unread · Synced with Supabase
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-[#00E599]/40 dark:hover:text-[#00E599] whitespace-nowrap"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3 p-6">
          <div className="h-14 rounded-lg bg-slate-100 dark:bg-zinc-900 animate-pulse" />
          <div className="h-14 rounded-lg bg-slate-100 dark:bg-zinc-900 animate-pulse" />
        </div>
      ) : error ? (
        <div className="p-6 text-sm text-red-700 dark:text-rose-400">{error}</div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <Bell className="h-8 w-8 text-slate-300 dark:text-zinc-700" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-zinc-200">
            No notifications yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Schedule updates, fee reminders, and test notices will appear here automatically.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-zinc-800/80">
          {items.map((item) => (
            <li
              key={item.id}
              className={`flex flex-col gap-2 px-5 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between sm:px-6 ${
                item.isRead
                  ? 'bg-white dark:bg-[#070B09]'
                  : 'bg-cyan-50/50 dark:bg-[#00E599]/[0.05]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <span className="font-semibold text-slate-950 dark:text-white">{item.title}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatIstDateTime(item.createdAt)}</span>
                  {!item.isRead && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-indigo-700 dark:text-[#00E599]">
                        Unread
                      </span>
                    </>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-700 dark:text-zinc-300">{item.message}</p>
              </div>
              {!item.isRead && (
                <button
                  type="button"
                  onClick={() => void markRead(item.id)}
                  className="self-start min-h-[36px] text-xs font-semibold text-indigo-700 hover:underline dark:text-[#00E599] whitespace-nowrap shrink-0"
                >
                  Mark Read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
