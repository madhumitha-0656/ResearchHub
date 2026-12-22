import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Plus, Upload, Database, ArrowRight, Calendar } from 'lucide-react';
import type { DashboardData, NavRoute, ResearcherProfile } from '../../types/research.ts';
import { formatDate } from '../../utils/format.ts';
import {
  LoadingPanel,
  SampleMarker,
  StatusText,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';

export function DashboardView({
  data,
  profile,
  loading,
  onNavigate,
  onOpenProject,
  onOpenSubmission,
  onOpenFeedback,
  onQuickUploadPaper,
  onQuickAddDataset,
}: {
  data: DashboardData | null;
  profile: ResearcherProfile | null;
  loading: boolean;
  onNavigate: (route: NavRoute, targetId?: number | null) => void;
  onOpenProject: (projectId: number) => void;
  onOpenSubmission: (submissionId: number) => void;
  onOpenFeedback: (submissionId: number) => void;
  onQuickUploadPaper: () => void;
  onQuickAddDataset: () => void;
}) {
  const firstName = profile?.fullName
    ? profile.fullName.replace(/^Dr\.\s*|^Prof\.\s*/i, '').split(' ')[0]
    : 'Researcher';

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-20 bg-white border border-[#E7E9ED] rounded-md animate-pulse" />
        <LoadingPanel rows={6} />
      </div>
    );
  }

  const stats = data?.stats ?? {
    totalProjects: 0,
    activeProjects: 0,
    completedProjects: 0,
    papersSubmitted: 0,
    publishedPapers: 0,
    pendingReviews: 0,
    collaborations: 0,
    totalDatasets: 0,
    unreadNotifications: 0,
  };

  const statItems = [
    { label: 'Total Projects', value: stats.totalProjects, route: 'projects' as NavRoute },
    { label: 'Active Projects', value: stats.activeProjects, route: 'projects' as NavRoute },
    { label: 'Completed', value: stats.completedProjects, route: 'projects' as NavRoute },
    { label: 'Papers Submitted', value: stats.papersSubmitted, route: 'submissions' as NavRoute },
    { label: 'Published Papers', value: stats.publishedPapers, route: 'publications' as NavRoute },
    { label: 'Pending Reviews', value: stats.pendingReviews, route: 'submissions' as NavRoute },
    { label: 'Collaborations', value: stats.collaborations, route: 'collaborations' as NavRoute },
  ];

  return (
    <div className="space-y-7">
      {/* Greeting & Quick Actions */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pb-6 border-b border-[#E7E9ED]">
        <div>
          <p className="text-[12.5px] text-[#737B87]">{todayFormatted}</p>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight text-[#202A36]">
            Welcome back, {profile?.fullName || firstName}
          </h1>
          <p className="mt-1 text-[14px] text-[#5B6472]">
            {stats.activeProjects} active projects · {stats.pendingReviews} submissions awaiting review or revision · {stats.unreadNotifications} unread notifications
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('create-project')}
            className={primaryBtnClass}
          >
            <Plus className="w-4 h-4" />
            <span>Create Research</span>
          </button>
          <button
            type="button"
            onClick={onQuickUploadPaper}
            className={secondaryBtnClass}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Paper</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddDataset}
            className={secondaryBtnClass}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Add Dataset</span>
          </button>
        </div>
      </div>

      {/* Unified hairline KPI strip (no card soup) */}
      <section aria-label="Research summary metrics" className="bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 divide-[#E7E9ED] sm:divide-x">
          {statItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.route)}
              className="px-4 py-4 text-left hover:bg-[#F8F9FA] transition-colors cursor-pointer"
            >
              <p className="text-[12px] text-[#737B87] truncate">{item.label}</p>
              <p className="mt-1.5 text-[24px] font-semibold text-[#202A36] tabular-nums leading-none">
                {item.value}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Main Split: Chart + Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-[#E7E9ED] rounded-md p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="text-[15.5px] font-semibold text-[#202A36]">Research Activity</h2>
              <p className="text-[12.5px] text-[#737B87] mt-0.5">
                Active projects, paper submissions, and dataset uploads over the last six months
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#334E70] hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Full analytics</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data?.activitySeries ?? []}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid stroke="#ECEEF2" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#737B87', fontSize: 12 }}
                  axisLine={{ stroke: '#E7E9ED' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#737B87', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E7E9ED',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#202A36',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="projects"
                  name="Active Projects"
                  stroke="#334E70"
                  strokeWidth={2}
                  fill="#334E70"
                  fillOpacity={0.08}
                />
                <Area
                  type="monotone"
                  dataKey="papers"
                  name="Paper Activity"
                  stroke="#4B8B83"
                  strokeWidth={2}
                  fill="#4B8B83"
                  fillOpacity={0.08}
                />
                <Area
                  type="monotone"
                  dataKey="datasets"
                  name="Datasets Added"
                  stroke="#737B87"
                  strokeWidth={1.5}
                  fill="#737B87"
                  fillOpacity={0.04}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white border border-[#E7E9ED] rounded-md p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[15.5px] font-semibold text-[#202A36]">Upcoming Deadlines</h2>
            <Calendar className="w-4 h-4 text-[#737B87]" />
          </div>
          {data?.deadlines && data.deadlines.length > 0 ? (
            <ul className="divide-y divide-[#E7E9ED]">
              {data.deadlines.map((dl) => (
                <li key={dl.id} className="py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (dl.targetModule === 'projects' && dl.targetId) {
                        onOpenProject(dl.targetId);
                      } else if (dl.targetModule === 'feedback' && dl.targetId) {
                        onOpenFeedback(dl.targetId);
                      } else {
                        onNavigate(dl.targetModule, dl.targetId);
                      }
                    }}
                    className="w-full text-left group cursor-pointer"
                  >
                    <p className="text-[13px] font-medium text-[#202A36] group-hover:text-[#334E70] transition-colors line-clamp-2">
                      {dl.title}
                    </p>
                    <p className="mt-1 text-[12px] text-[#737B87] tabular-nums">
                      {dl.type} · Due {formatDate(dl.dueDate)}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-[#737B87] py-6">No upcoming deadlines scheduled.</p>
          )}
        </section>
      </div>

      {/* Project Overview Table */}
      <section className="bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E7E9ED] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-[15.5px] font-semibold text-[#202A36]">Project Overview</h2>
            <p className="text-[12.5px] text-[#737B87]">Recently updated research initiatives</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="text-[12.5px] font-medium text-[#334E70] hover:underline whitespace-nowrap cursor-pointer"
          >
            View all projects
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E7E9ED] bg-[#F8F9FA] text-[12px] font-medium text-[#5B6472]">
                <th className="py-2.5 px-5">Project Title</th>
                <th className="py-2.5 px-4">Domain</th>
                <th className="py-2.5 px-4 w-44">Progress</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5 text-right">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E9ED] text-[13px]">
              {(data?.recentProjects ?? []).map((proj) => (
                <tr
                  key={proj.id}
                  onClick={() => onOpenProject(proj.id)}
                  className="hover:bg-[#F8F9FA] transition-colors cursor-pointer"
                >
                  <td className="py-3 px-5">
                    <div className="font-medium text-[#202A36]">{proj.title}</div>
                    {proj.isSample ? <SampleMarker /> : null}
                  </td>
                  <td className="py-3 px-4 text-[#5B6472] whitespace-nowrap">{proj.domain}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 bg-[#ECEEF2] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#334E70] rounded-full"
                          style={{ width: `${proj.progress}%` }}
                        />
                      </div>
                      <span className="text-[12px] font-mono tabular-nums text-[#5B6472] w-9 text-right">
                        {proj.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <StatusText status={proj.status} />
                  </td>
                  <td className="py-3 px-5 text-right text-[#737B87] font-mono text-[12px] tabular-nums whitespace-nowrap">
                    {formatDate(proj.updatedAt)}
                  </td>
                </tr>
              ))}
              {(!data?.recentProjects || data.recentProjects.length === 0) ? (
                <tr>
                  <td colSpan={5} className="py-8 px-5 text-center text-[13px] text-[#737B87]">
                    No research projects created yet. Click Create Research to begin.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Split: Submission Overview + Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E7E9ED] flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold text-[#202A36]">Submission Overview</h2>
            <button
              type="button"
              onClick={() => onNavigate('submissions')}
              className="text-[12.5px] font-medium text-[#334E70] hover:underline whitespace-nowrap cursor-pointer"
            >
              Track submissions
            </button>
          </div>
          <ul className="divide-y divide-[#E7E9ED]">
            {(data?.submissions ?? []).slice(0, 4).map((sub) => (
              <li key={sub.id} className="px-5 py-3.5 hover:bg-[#F8F9FA] transition-colors">
                <button
                  type="button"
                  onClick={() => onOpenSubmission(sub.id)}
                  className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-[#202A36] truncate">
                      {sub.paperTitle}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#737B87] font-mono tabular-nums">
                      {sub.submissionCode} · Updated {formatDate(sub.lastStatusUpdate)}
                    </p>
                  </div>
                  <StatusText status={sub.status} className="text-[12.5px] shrink-0" />
                </button>
              </li>
            ))}
            {(!data?.submissions || data.submissions.length === 0) ? (
              <li className="px-5 py-8 text-center text-[13px] text-[#737B87]">
                No papers submitted yet.
              </li>
            ) : null}
          </ul>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15.5px] font-semibold text-[#202A36] mb-4">Recent Activities</h2>
          <ul className="divide-y divide-[#E7E9ED]">
            {(data?.activities ?? []).slice(0, 5).map((act) => (
              <li key={act.id} className="py-3 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => onNavigate(act.targetModule, act.targetId)}
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#202A36] group-hover:text-[#334E70]">
                      {act.title}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#737B87] shrink-0">
                      {formatDate(act.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-[#5B6472] leading-snug">
                    {act.summary}
                  </p>
                </button>
              </li>
            ))}
            {(!data?.activities || data.activities.length === 0) ? (
              <li className="py-6 text-center text-[13px] text-[#737B87]">
                No recorded activity yet. Actions you take will appear here.
              </li>
            ) : null}
          </ul>
        </section>
      </div>
    </div>
  );
}
