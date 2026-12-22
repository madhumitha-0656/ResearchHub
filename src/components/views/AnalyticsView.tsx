import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import type { AnalyticsData } from '../../types/research.ts';
import { LoadingPanel, PageHeader } from '../ui/Primitives.tsx';

export function AnalyticsView({
  data,
  loading,
}: {
  data: AnalyticsData | null;
  loading: boolean;
}) {
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Research Analytics" description="Quantitative summary derived directly from your recorded projects, manuscripts, and publications." />
        <LoadingPanel rows={5} />
      </div>
    );
  }

  const summary = data?.summary;

  return (
    <div className="space-y-7">
      <PageHeader
        title="Research Analytics"
        description="Portfolio progress, submission throughput, and domain coverage derived directly from your ResearchHub records."
      />

      {/* Restrained summary bar */}
      <section className="bg-white border border-[#E7E9ED] rounded-md overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-[#E7E9ED] sm:divide-x">
          <div className="px-5 py-4">
            <p className="text-[12px] text-[#737B87]">Total Projects</p>
            <p className="mt-1 text-[24px] font-semibold text-[#202A36] tabular-nums">
              {summary?.totalProjects ?? 0}
            </p>
            <p className="mt-1 text-[12px] text-[#5B6472] tabular-nums">
              {summary?.activeProjects ?? 0} active · {summary?.completedProjects ?? 0} completed
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[#737B87]">Papers Submitted</p>
            <p className="mt-1 text-[24px] font-semibold text-[#202A36] tabular-nums">
              {summary?.papersSubmitted ?? 0}
            </p>
            <p className="mt-1 text-[12px] text-[#5B6472] tabular-nums">
              {summary?.pendingReviews ?? 0} under review or revision
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[#737B87]">Published Papers</p>
            <p className="mt-1 text-[24px] font-semibold text-[#202A36] tabular-nums">
              {summary?.publishedPapers ?? 0}
            </p>
            <p className="mt-1 text-[12px] text-[#5B6472]">Indexed in publications</p>
          </div>
          <div className="px-5 py-4">
            <p className="text-[12px] text-[#737B87]">Collaborations & Data</p>
            <p className="mt-1 text-[24px] font-semibold text-[#202A36] tabular-nums">
              {summary?.collaborations ?? 0}
            </p>
            <p className="mt-1 text-[12px] text-[#5B6472] tabular-nums">
              Active teams · {summary?.totalDatasets ?? 0} datasets archived
            </p>
          </div>
        </div>
      </section>

      {/* Project Progress + Monthly Submissions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15.5px] font-semibold text-[#202A36]">Project Progress</h2>
          <p className="text-[12.5px] text-[#737B87] mt-0.5 mb-5">
            Completion percentage across non-archived projects
          </p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data?.projectProgressSeries ?? []}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid stroke="#ECEEF2" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fill: '#737B87', fontSize: 12 }}
                  axisLine={{ stroke: '#E7E9ED' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={150}
                  tick={{ fill: '#202A36', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(v: unknown) => [`${String(v)}%`, 'Progress']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E7E9ED',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="progress" fill="#334E70" radius={[0, 3, 3, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15.5px] font-semibold text-[#202A36]">Monthly Submissions & Publications</h2>
          <p className="text-[12.5px] text-[#737B87] mt-0.5 mb-5">
            Recorded manuscript submissions versus published works (Apr–Dec)
          </p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data?.monthlySubmissions ?? []}
                margin={{ top: 8, right: 16, left: -16, bottom: 4 }}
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
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="submissions"
                  name="Submissions"
                  stroke="#334E70"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="publications"
                  name="Publications"
                  stroke="#4B8B83"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Domain Distribution + Completion Breakdown Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15.5px] font-semibold text-[#202A36]">Research Domain Distribution</h2>
          <p className="text-[12.5px] text-[#737B87] mt-0.5 mb-5">
            Projects, papers, and datasets grouped by primary domain
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data?.domainDistribution ?? []}
                margin={{ top: 4, right: 12, left: -16, bottom: 20 }}
              >
                <CartesianGrid stroke="#ECEEF2" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="domain"
                  tick={{ fill: '#5B6472', fontSize: 11 }}
                  axisLine={{ stroke: '#E7E9ED' }}
                  tickLine={false}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={48}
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
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="projects" name="Projects" fill="#334E70" barSize={16} />
                <Bar dataKey="papers" name="Papers" fill="#4B8B83" barSize={16} />
                <Bar dataKey="datasets" name="Datasets" fill="#9AA5B4" barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white border border-[#E7E9ED] rounded-md p-5">
          <h2 className="text-[15.5px] font-semibold text-[#202A36]">Project Completion Status</h2>
          <p className="text-[12.5px] text-[#737B87] mt-0.5 mb-5">
            Distribution of active portfolio statuses
          </p>
          <div className="space-y-4">
            {(data?.completionBreakdown ?? []).map((item) => {
              const total = summary?.totalProjects || 1;
              const pct = Math.round((item.value / total) * 100);
              return (
                <div key={item.name}>
                  <div className="flex items-center justify-between text-[13px] mb-1.5">
                    <span className="font-medium text-[#202A36]">{item.name}</span>
                    <span className="font-mono text-[12px] tabular-nums text-[#5B6472]">
                      {item.value} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-[#ECEEF2] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor:
                          item.name === 'Completed'
                            ? '#2E6F52'
                            : item.name === 'Active'
                            ? '#334E70'
                            : item.name === 'Under Review'
                            ? '#4B8B83'
                            : '#8A94A3',
                      }}
                    />
                  </div>
                </div>
              );
            })}
            {(!data?.completionBreakdown || data.completionBreakdown.length === 0) ? (
              <p className="text-[13px] text-[#737B87]">No project records available yet.</p>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
