import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  ExternalLink,
  Flag,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import type { ResearcherInquiryItem } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDateTime } from '../../utils/format.ts';
import {
  ConfirmModal,
  EmptyState,
  PageHeader,
  StatusText,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

interface InquiryMessageRow {
  id: number;
  inquiryId: number;
  senderUserId: number;
  senderName: string;
  body: string;
  isRead: boolean;
  isSelf: boolean;
  createdAt: string;
}

interface BlockedUserRow {
  id: number;
  blockedUserId: number;
  fullName: string | null;
  createdAt: string;
}

export function InquiriesView({
  notify,
  onRefreshShell,
}: {
  notify: (type: 'success' | 'error', message: string) => void;
  onRefreshShell?: () => Promise<void>;
}) {
  const [tab, setTab] = useState<'inbox' | 'sent' | 'blocked'>('inbox');
  const [inquiries, setInquiries] = useState<ResearcherInquiryItem[]>([]);
  const [blocked, setBlocked] = useState<BlockedUserRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [threadMessages, setThreadMessages] = useState<InquiryMessageRow[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);

  const [blockTarget, setBlockTarget] = useState<{ userId: number; name: string } | null>(null);
  const [reportTarget, setReportTarget] = useState<ResearcherInquiryItem | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [inqRows, blkRows] = await Promise.all([
        apiRequest<ResearcherInquiryItem[]>('/api/inquiries'),
        apiRequest<BlockedUserRow[]>('/api/blocks'),
      ]);
      setInquiries(inqRows);
      setBlocked(blkRows);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load researcher inquiries.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadThread = useCallback(
    async (id: number) => {
      setThreadLoading(true);
      try {
        const res = await apiRequest<{
          inquiry: ResearcherInquiryItem;
          messages: InquiryMessageRow[];
        }>(`/api/inquiries/${id}`);
        setThreadMessages(res.messages);
        setInquiries((prev) =>
          prev.map((row) => (row.id === id ? { ...row, unreadCount: 0 } : row))
        );
        if (onRefreshShell) void onRefreshShell();
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Unable to load conversation thread.');
      } finally {
        setThreadLoading(false);
      }
    },
    [notify, onRefreshShell]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (selectedId) {
      void loadThread(selectedId);
    } else {
      setThreadMessages([]);
    }
  }, [selectedId, loadThread]);

  const inboxItems = useMemo(() => inquiries.filter((i) => i.direction === 'inbox'), [inquiries]);
  const sentItems = useMemo(() => inquiries.filter((i) => i.direction === 'sent'), [inquiries]);
  const list = tab === 'inbox' ? inboxItems : tab === 'sent' ? sentItems : [];
  const activeInquiry = inquiries.find((i) => i.id === selectedId) ?? null;

  const inboxUnread = inboxItems.reduce((sum, item) => sum + (item.unreadCount || 0), 0);

  const handleStatusDecision = async (id: number, status: 'Accepted' | 'Declined') => {
    setBusy(true);
    try {
      await apiRequest(`/api/inquiries/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAll();
      notify('success', status === 'Accepted' ? 'Inquiry accepted.' : 'Inquiry declined.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update inquiry status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInquiry || !replyText.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/api/inquiries/${activeInquiry.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: replyText.trim() }),
      });
      setReplyText('');
      await loadThread(activeInquiry.id);
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBlock = async () => {
    if (!blockTarget) return;
    setBusy(true);
    try {
      await apiRequest('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ blockedUserId: blockTarget.userId }),
      });
      setBlockTarget(null);
      await loadAll();
      notify('success', `${blockTarget.name} has been blocked from messaging you.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to block user.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnblock = async (blockedUserId: number) => {
    setBusy(true);
    try {
      await apiRequest(`/api/blocks/${blockedUserId}`, { method: 'DELETE' });
      await loadAll();
      notify('success', 'User unblocked.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to unblock user.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || reportReason.trim().length < 3) return;
    setBusy(true);
    try {
      const otherUserId =
        reportTarget.direction === 'inbox'
          ? reportTarget.senderUserId
          : reportTarget.recipientUserId;
      await apiRequest('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          reportedUserId: otherUserId,
          targetType: 'inquiry',
          targetId: reportTarget.id,
          reason: reportReason.trim(),
          details: reportDetails.trim(),
        }),
      });
      setReportTarget(null);
      setReportReason('');
      setReportDetails('');
      notify('success', 'Report submitted to platform administrators for review.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Researcher Inquiries"
        description="Structured research questions, method discussions, and collaboration inquiries between registered ResearchHub researchers."
      />

      <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEF2] rounded-md">
        <button
          type="button"
          onClick={() => { setTab('inbox'); setSelectedId(null); }}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
            tab === 'inbox' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          Inbox ({inboxItems.length}){inboxUnread > 0 ? ` · ${inboxUnread} new` : ''}
        </button>
        <button
          type="button"
          onClick={() => { setTab('sent'); setSelectedId(null); }}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
            tab === 'sent' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          Sent ({sentItems.length})
        </button>
        <button
          type="button"
          onClick={() => { setTab('blocked'); setSelectedId(null); }}
          className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer ${
            tab === 'blocked' ? 'bg-white text-[#202A36] shadow-xs' : 'text-[#5B6472] hover:text-[#202A36]'
          }`}
        >
          Blocked ({blocked.length})
        </button>
      </div>

      {tab === 'blocked' ? (
        blocked.length === 0 ? (
          <EmptyState
            title="No blocked researchers"
            description="Users you block from sending inquiries or messages will appear here and can be unblocked at any time."
          />
        ) : (
          <div className="bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
            {blocked.map((b) => (
              <div key={b.id} className="px-5 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-[14px] font-semibold text-[#202A36]">
                    {b.fullName || `User #${b.blockedUserId}`}
                  </p>
                  <p className="text-[12px] text-[#737B87]">
                    Blocked on {formatDateTime(b.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUnblock(b.blockedUserId)}
                  className={secondaryBtnClass}
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )
      ) : loading ? (
        <div className="bg-white border border-[#E7E9ED] rounded-md p-10 text-center text-[13.5px] text-[#5B6472]">
          Loading inquiries…
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          title={tab === 'inbox' ? 'No incoming inquiries yet' : 'No sent inquiries yet'}
          description="Use Ask Researcher inside the Collaborations directory to start a structured research inquiry with a registered scholar."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-[#E7E9ED] rounded-md divide-y divide-[#E7E9ED]">
            {list.map((item) => {
              const selected = item.id === selectedId;
              const counterpart = item.direction === 'inbox' ? item.senderName : item.recipientName;
              const inst = item.direction === 'inbox' ? item.senderInstitution : item.recipientInstitution;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full p-4 text-left transition-colors cursor-pointer space-y-1 ${
                    selected ? 'bg-[#EEF2F7]' : 'hover:bg-[#F8F9FA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#737B87]">
                    <span>{item.inquiryType}</span>
                    <StatusText status={item.status} />
                  </div>
                  <p className="text-[14px] font-semibold text-[#202A36] flex items-center gap-2">
                    <span className="truncate">{item.subject}</span>
                    {item.unreadCount > 0 ? (
                      <span className="font-mono text-[11px] font-semibold text-[#334E70] shrink-0">
                        ({item.unreadCount})
                      </span>
                    ) : null}
                  </p>
                  <p className="text-[12.5px] text-[#5B6472] truncate">
                    {item.direction === 'inbox' ? 'From' : 'To'}: {counterpart}
                    {inst ? ` · ${inst}` : ''}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
            {!activeInquiry ? (
              <div className="p-10 text-center text-[13.5px] text-[#737B87] space-y-2">
                <MessageSquare className="w-5 h-5 mx-auto text-[#A0A7B2]" />
                <p>Select an inquiry to view its conversation history.</p>
              </div>
            ) : (
              <div className="flex flex-col">
                <div className="px-5 py-4 border-b border-[#E7E9ED] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#737B87]">
                    <span>{activeInquiry.inquiryType} · <StatusText status={activeInquiry.status} /></span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setReportTarget(activeInquiry)}
                        className="inline-flex items-center gap-1 text-[12px] text-[#737B87] hover:text-[#993838] cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBlockTarget({
                            userId:
                              activeInquiry.direction === 'inbox'
                                ? activeInquiry.senderUserId
                                : activeInquiry.recipientUserId,
                            name:
                              activeInquiry.direction === 'inbox'
                                ? activeInquiry.senderName
                                : activeInquiry.recipientName,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[12px] text-[#737B87] hover:text-[#993838] cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Block</span>
                      </button>
                    </div>
                  </div>
                  <h2 className="text-[16px] font-semibold text-[#202A36]">{activeInquiry.subject}</h2>
                  <p className="text-[12.5px] text-[#5B6472]">
                    {activeInquiry.direction === 'inbox'
                      ? `From ${activeInquiry.senderName}`
                      : `To ${activeInquiry.recipientName}`}
                  </p>
                  {activeInquiry.contextSource ? (
                    <p className="text-[12px] text-[#737B87] flex items-center gap-1.5">
                      <span>Context: {activeInquiry.contextSource}</span>
                      {activeInquiry.contextUrl ? (
                        <a
                          href={activeInquiry.contextUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#334E70] hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : null}
                    </p>
                  ) : null}

                  {activeInquiry.direction === 'inbox' && activeInquiry.status === 'Pending' ? (
                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusDecision(activeInquiry.id, 'Accepted')}
                        className={primaryBtnClass}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Accept Inquiry</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatusDecision(activeInquiry.id, 'Declined')}
                        className={secondaryBtnClass}
                      >
                        Decline
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="p-5 space-y-3 max-h-[380px] overflow-y-auto bg-[#FAFBFD]">
                  {threadLoading ? (
                    <p className="text-[13px] text-[#737B87] text-center py-6">Loading messages…</p>
                  ) : (
                    threadMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-3.5 rounded-md border text-[13px] ${
                          msg.isSelf
                            ? 'bg-[#EEF2F7] border-[#D4D8DF]'
                            : 'bg-white border-[#E7E9ED]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1 text-[11.5px]">
                          <span className="font-semibold text-[#202A36]">
                            {msg.isSelf ? 'You' : msg.senderName}
                          </span>
                          <span className="font-mono text-[#737B87]">{formatDateTime(msg.createdAt)}</span>
                        </div>
                        <p className="text-[#202A36] whitespace-pre-line leading-relaxed">{msg.body}</p>
                      </div>
                    ))
                  )}
                </div>

                {activeInquiry.status !== 'Declined' ? (
                  <form onSubmit={handleSendReply} className="p-4 border-t border-[#E7E9ED] bg-white space-y-2.5">
                    <textarea
                      rows={2}
                      required
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply…"
                      className={inputClass}
                    />
                    <div className="flex justify-end">
                      <button type="submit" disabled={busy || !replyText.trim()} className={primaryBtnClass}>
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Reply</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="px-5 py-3 border-t border-[#E7E9ED] text-[12.5px] text-[#737B87]">
                    This inquiry was declined.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={blockTarget !== null}
        title="Block researcher"
        message={`Block ${blockTarget?.name ?? 'this researcher'} from sending you new inquiries or replies? You can unblock them later in the Blocked tab.`}
        confirmLabel="Block User"
        destructive
        busy={busy}
        onCancel={() => setBlockTarget(null)}
        onConfirm={() => void handleConfirmBlock()}
      />

      {reportTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#202A36]/40"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md bg-white border border-[#E7E9ED] rounded-md shadow-lg p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[#202A36]">Report inquiry</h2>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="text-[#737B87] hover:text-[#202A36] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className={labelClass}>Reason *</label>
              <input
                required
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="e.g., Spam, harassment, inappropriate request"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Additional details</label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className={inputClass}
                placeholder="Provide optional context for administrators..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportTarget(null)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button type="submit" disabled={busy} className={primaryBtnClass}>
                Submit Report
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
