import { useMemo, useState } from 'react';
import { CheckCheck, ArrowUpRight } from 'lucide-react';
import type { NavRoute, NotificationItem } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDateTime } from '../../utils/format.ts';
import {
  EmptyState,
  PageHeader,
  SampleMarker,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function NotificationsView({
  notifications,
  onRefresh,
  onNavigate,
  notify,
}: {
  notifications: NotificationItem[];
  onRefresh: () => Promise<void>;
  onNavigate: (route: NavRoute, targetId?: number | null) => void;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [category, setCategory] = useState('All');
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(notifications.map((n) => n.category)))],
    [notifications]
  );

  const filtered = useMemo(
    () =>
      notifications
        .filter((n) => category === 'All' || n.category === category)
        .filter((n) => !showUnreadOnly || !n.isRead),
    [notifications, category, showUnreadOnly]
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: number) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to mark as read.');
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      await onRefresh();
      notify('success', 'All notifications marked as read.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to mark notifications read.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description={`${unreadCount} unread updates covering submissions, reviewer feedback, invitations, and deadlines.`}
        actions={
          unreadCount > 0 ? (
            <button type="button" onClick={() => void markAllRead()} className={secondaryBtnClass}>
              <CheckCheck className="w-4 h-4" />
              <span>Mark all as read</span>
            </button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#ECEEF2] rounded-md">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                category === cat ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-[13px] text-[#5B6472] cursor-pointer">
          <input
            type="checkbox"
            checked={showUnreadOnly}
            onChange={(e) => setShowUnreadOnly(e.target.checked)}
            className="accent-[#334E70]"
          />
          <span>Unread only</span>
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No notifications in this view"
          description="You are caught up on all updates matching this category."
        />
      ) : (
        <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
          {filtered.map((n) => (
            <article
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 transition-colors ${
                !n.isRead ? 'bg-[#FAFBFD]' : 'bg-white'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#737B87]">
                  <span className="font-medium text-[#334E70]">{n.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatDateTime(n.createdAt)}</span>
                  {!n.isRead ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#202A36]">Unread</span>
                    </>
                  ) : null}
                  {n.isSample ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <SampleMarker />
                    </>
                  ) : null}
                </div>
                <h2 className={`text-[14.5px] ${!n.isRead ? 'font-semibold text-[#202A36]' : 'font-medium text-[#5B6472]'}`}>
                  {n.title}
                </h2>
                <p className="text-[13px] text-[#5B6472] leading-relaxed">{n.description}</p>
              </div>

              <div className="flex items-center gap-3 shrink-0 text-[12.5px]">
                {!n.isRead ? (
                  <button
                    type="button"
                    onClick={() => void markRead(n.id)}
                    className="text-[#5B6472] hover:text-[#202A36] cursor-pointer whitespace-nowrap"
                  >
                    Mark read
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    if (!n.isRead) void markRead(n.id);
                    onNavigate(n.targetModule, n.targetId);
                  }}
                  className="inline-flex items-center gap-1 font-medium text-[#334E70] hover:underline cursor-pointer whitespace-nowrap"
                >
                  <span>Open</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
