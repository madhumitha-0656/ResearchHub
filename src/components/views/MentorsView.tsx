import { useMemo, useState } from 'react';
import { Calendar, Send, Mail, X } from 'lucide-react';
import type { Mentor, MentorMessage } from '../../types/research.ts';
import { apiRequest } from '../../lib/api.ts';
import { formatDateTime } from '../../utils/format.ts';
import {
  Avatar,
  ConfirmModal,
  EmptyState,
  PageHeader,
  StatusText,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function MentorsView({
  mentors,
  messages,
  onRefresh,
  notify,
}: {
  mentors: Mentor[];
  messages: MentorMessage[];
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error', message: string) => void;
}) {
  const [selectedMentorId, setSelectedMentorId] = useState<number | null>(mentors[0]?.id ?? null);
  const [body, setBody] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingTopic, setMeetingTopic] = useState('');
  const [cancelTarget, setCancelTarget] = useState<MentorMessage | null>(null);
  const [busy, setBusy] = useState(false);

  const mentorNameById = useMemo(
    () => new Map(mentors.map((m) => [m.id, m.fullName])),
    [mentors]
  );

  const activeMentor = useMemo(
    () => mentors.find((m) => m.id === selectedMentorId) ?? mentors[0] ?? null,
    [mentors, selectedMentorId]
  );

  const thread = useMemo(
    () => messages.filter((m) => m.mentorId === activeMentor?.id),
    [messages, activeMentor]
  );

  const upcomingMeetings = useMemo(
    () => messages.filter((m) => m.isMeetingRequest),
    [messages]
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMentor) return;
    if (!body.trim()) return;
    setBusy(true);
    try {
      await apiRequest(`/api/mentors/${activeMentor.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: body.trim(),
          isMeetingRequest: scheduling,
          meetingDate: scheduling ? meetingDate : '',
          meetingTopic: scheduling ? meetingTopic.trim() : '',
        }),
      });
      setBody('');
      setMeetingDate('');
      setMeetingTopic('');
      setScheduling(false);
      await onRefresh();
      notify('success', scheduling ? 'Discussion meeting request sent.' : 'Message sent to mentor.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelMeeting = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/mentors/messages/${cancelTarget.id}`, { method: 'DELETE' });
      setCancelTarget(null);
      await onRefresh();
      notify('success', 'Meeting request cancelled.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to cancel meeting request.');
    } finally {
      setBusy(false);
    }
  };

  if (mentors.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Mentor Communication" description="Direct correspondence and scheduled discussions with assigned faculty mentors." />
        <EmptyState title="No mentors assigned" description="Assigned academic mentors will appear here for structured research guidance." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mentor Communication"
        description="Structured correspondence, methodology reviews, and scheduled meetings with your assigned academic mentors."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Mentor Directory & Upcoming Meetings */}
        <div className="lg:col-span-4 space-y-5">
          <section className="bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E7E9ED] bg-[#F8F9FA]">
              <h2 className="text-[13px] font-semibold text-[#202A36]">Assigned Mentors</h2>
            </div>
            <ul className="divide-y divide-[#E7E9ED]">
              {mentors.map((mentor) => {
                const selected = mentor.id === activeMentor?.id;
                return (
                  <li key={mentor.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedMentorId(mentor.id)}
                      className={`w-full p-4 flex items-start gap-3 text-left transition-colors cursor-pointer ${
                        selected ? 'bg-[#EEF2F7]' : 'hover:bg-[#F8F9FA]'
                      }`}
                    >
                      <Avatar src={mentor.avatarUrl} name={mentor.fullName} size="md" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#202A36] truncate">
                          {mentor.fullName}
                        </p>
                        <p className="text-[12px] text-[#5B6472] truncate">{mentor.title}</p>
                        <p className="text-[11.5px] text-[#737B87] truncate">{mentor.institution}</p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="bg-white border border-[#E7E9ED] rounded-md p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[13.5px] font-semibold text-[#202A36]">Upcoming Discussions</h2>
              <Calendar className="w-4 h-4 text-[#737B87]" />
            </div>
            {upcomingMeetings.length > 0 ? (
              <ul className="divide-y divide-[#E7E9ED]">
                {upcomingMeetings.map((mtg) => {
                  const canCancel =
                    mtg.senderRole === 'researcher' && mtg.meetingStatus === 'Requested';
                  return (
                    <li key={mtg.id} className="py-3 first:pt-0 last:pb-0 text-[12.5px] space-y-1">
                      <p className="font-medium text-[#202A36]">
                        {mtg.meetingTopic || 'Research Review'}
                      </p>
                      <p className="text-[12px] text-[#5B6472]">
                        With {mentorNameById.get(mtg.mentorId) ?? 'Assigned Mentor'}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-[#737B87]">
                        <span className="font-mono tabular-nums">{mtg.meetingDate || 'TBD'}</span>
                        <StatusText status={mtg.meetingStatus || 'Requested'} className="text-[11.5px]" />
                      </div>
                      {canCancel ? (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(mtg)}
                          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#993838] hover:underline pt-0.5 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Cancel request</span>
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[12.5px] text-[#737B87]">No discussions scheduled yet.</p>
            )}
          </section>
        </div>

        {/* Right: Formal Correspondence View */}
        {activeMentor ? (
          <section className="lg:col-span-8 bg-white border border-[#E7E9ED] rounded-md overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-[#E7E9ED] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="flex items-start gap-3.5">
                  <Avatar src={activeMentor.avatarUrl} name={activeMentor.fullName} size="lg" />
                  <div>
                    <h2 className="text-[16px] font-semibold text-[#202A36]">{activeMentor.fullName}</h2>
                    <p className="text-[12.5px] text-[#5B6472]">
                      {activeMentor.department} · {activeMentor.institution}
                    </p>
                    <p className="text-[12px] text-[#737B87] mt-1">
                      Office hours: {activeMentor.officeHours}
                    </p>
                  </div>
                </div>
                <a
                  href={`mailto:${activeMentor.email}`}
                  className={secondaryBtnClass}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </a>
              </div>
              {activeMentor.specialization || activeMentor.biography ? (
                <div className="pt-2.5 border-t border-[#E7E9ED] space-y-1 text-[12.5px]">
                  {activeMentor.specialization ? (
                    <p className="text-[#202A36]">
                      <span className="font-medium text-[#5B6472]">Specialization:</span>{' '}
                      {activeMentor.specialization}
                    </p>
                  ) : null}
                  {activeMentor.biography ? (
                    <p className="text-[#5B6472] leading-relaxed">{activeMentor.biography}</p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Correspondence Thread */}
            <div className="p-6 space-y-4 max-h-[420px] overflow-y-auto bg-[#FAFBFD]">
              {thread.length === 0 ? (
                <p className="text-[13px] text-[#737B87] text-center py-8">
                  No correspondence recorded with {activeMentor.fullName} yet.
                </p>
              ) : (
                thread.map((msg) => {
                  const canCancel =
                    msg.senderRole === 'researcher' &&
                    msg.isMeetingRequest &&
                    msg.meetingStatus === 'Requested';
                  return (
                    <article
                      key={msg.id}
                      className={`p-4 rounded-md border ${
                        msg.senderRole === 'researcher'
                          ? 'bg-[#EEF2F7] border-[#D4D8DF]'
                          : 'bg-white border-[#E7E9ED]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-3 mb-1.5">
                        <span className="text-[12.5px] font-semibold text-[#202A36]">
                          {msg.senderRole === 'researcher' ? 'You' : activeMentor.fullName}
                        </span>
                        <span className="text-[11.5px] font-mono tabular-nums text-[#737B87]">
                          {formatDateTime(msg.sentAt)}
                        </span>
                      </div>
                      <p className="text-[13.5px] text-[#202A36] leading-relaxed">{msg.body}</p>
                      {msg.isMeetingRequest ? (
                        <div className="mt-2.5 pt-2.5 border-t border-[#E7E9ED] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5B6472]">
                          <div className="flex flex-wrap items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-[#334E70]" />
                            <span className="font-medium text-[#202A36]">{msg.meetingTopic}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{msg.meetingDate}</span>
                            <span aria-hidden="true">·</span>
                            <StatusText status={msg.meetingStatus || 'Requested'} />
                          </div>
                          {canCancel ? (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(msg)}
                              className="text-[12px] font-medium text-[#993838] hover:underline cursor-pointer"
                            >
                              Cancel request
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })
              )}
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="p-5 border-t border-[#E7E9ED] bg-white space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-[#202A36]">
                  {scheduling ? 'Schedule research discussion' : 'New message'}
                </span>
                <button
                  type="button"
                  onClick={() => setScheduling((v) => !v)}
                  className="text-[12px] font-medium text-[#334E70] hover:underline cursor-pointer"
                >
                  {scheduling ? 'Cancel meeting details' : 'Attach meeting request'}
                </button>
              </div>

              {scheduling ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    type="text"
                    value={meetingTopic}
                    onChange={(e) => setMeetingTopic(e.target.value)}
                    placeholder="Discussion topic"
                    className={inputClass}
                  />
                  <input
                    required
                    type="datetime-local"
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              ) : null}

              <textarea
                rows={3}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={`Write a message to ${activeMentor.fullName}...`}
                className={inputClass}
              />

              <div className="flex justify-end">
                <button type="submit" disabled={busy} className={primaryBtnClass}>
                  <Send className="w-3.5 h-3.5" />
                  <span>{scheduling ? 'Send Meeting Request' : 'Send Message'}</span>
                </button>
              </div>
            </form>
          </section>
        ) : null}
      </div>

      <ConfirmModal
        open={cancelTarget !== null}
        title="Cancel meeting request"
        message={`Cancel your requested discussion "${cancelTarget?.meetingTopic || 'Research Review'}" scheduled for ${cancelTarget?.meetingDate || 'TBD'}?`}
        confirmLabel="Cancel Request"
        destructive
        busy={busy}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => void handleCancelMeeting()}
      />
    </div>
  );
}
