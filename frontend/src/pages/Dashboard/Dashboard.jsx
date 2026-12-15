import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Send,
  CheckCircle2,
  XCircle,
  Users,
  FileText,
  BarChart3,
  Plus,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  Circle,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import api from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { PageSkeleton } from '../../components/Skeletons';
import StatusBadge from '../../components/StatusBadge';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { theme } = useTheme();

  const fetchStats = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/dashboard/stats');
      setStats(res.data);
    } catch {
      setError('Failed to fetch dashboard statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  if (loading) {
    return <PageSkeleton />;
  }

  const onboardingSteps = [
    {
      step: 1,
      title: 'Add an email template',
      description: 'Write a reusable subject and message with placeholders like {name}.',
      done: (stats?.total_templates || 0) > 0,
      to: '/templates',
      cta: 'Go to Templates',
    },
    {
      step: 2,
      title: 'Add recipients',
      description: 'Import contacts from CSV or add individual recipients.',
      done: (stats?.total_recipients || 0) > 0,
      to: '/recipients',
      cta: 'Add Recipients',
    },
    {
      step: 3,
      title: 'Send your first campaign',
      description: 'Combine a template with recipients and track delivery.',
      done: (stats?.total_campaigns || 0) > 0,
      to: '/campaigns',
      cta: 'Launch Campaign',
    },
  ];

  const allOnboardingDone = onboardingSteps.every((s) => s.done);

  const chartData = [
    { name: 'Successful', count: stats?.successful_emails || 0, fill: '#10b981' },
    { name: 'Failed', count: stats?.failed_emails || 0, fill: '#ef4444' },
    { name: 'Recipients', count: stats?.total_recipients || 0, fill: '#0284c7' },
  ];

  const isDark = theme === 'dark';

  const statCards = [
    { label: 'Total Campaigns', value: stats?.total_campaigns || 0, icon: Send, iconColor: 'text-sky-600 dark:text-sky-400', valueColor: 'text-slate-900 dark:text-slate-100' },
    { label: 'Emails Sent', value: stats?.total_emails_sent || 0, icon: BarChart3, iconColor: 'text-indigo-600 dark:text-indigo-400', valueColor: 'text-slate-900 dark:text-slate-100' },
    { label: 'Successful', value: stats?.successful_emails || 0, icon: CheckCircle2, iconColor: 'text-emerald-600 dark:text-emerald-400', valueColor: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Failed', value: stats?.failed_emails || 0, icon: XCircle, iconColor: 'text-rose-600 dark:text-rose-400', valueColor: 'text-rose-600 dark:text-rose-400' },
    { label: 'Recipients', value: stats?.total_recipients || 0, icon: Users, iconColor: 'text-amber-600 dark:text-amber-400', valueColor: 'text-slate-900 dark:text-slate-100' },
    { label: 'Templates', value: stats?.total_templates || 0, icon: FileText, iconColor: 'text-purple-600 dark:text-purple-400', valueColor: 'text-slate-900 dark:text-slate-100' },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-950 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Campaign Overview</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Monitor campaign delivery, recipient growth, and templates at a glance
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchStats}
            aria-label="Refresh dashboard data"
            className="min-h-[44px] min-w-[44px] px-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl transition-colors inline-flex items-center justify-center"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <Link
            to="/campaigns"
            className="min-h-[44px] flex items-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-medium text-sm rounded-xl transition-colors shadow-md shadow-sky-600/20"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Campaign</span>
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-300 flex items-center justify-between gap-3 text-sm"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchStats}
            className="min-h-[44px] px-3 rounded-lg bg-rose-100 dark:bg-rose-500/20 font-semibold text-xs"
          >
            Retry
          </button>
        </div>
      )}

      {/* Guided Onboarding Checklist */}
      {!allOnboardingDone && (
        <section
          aria-label="Getting started guide"
          className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-500/30 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Quick Start Guide</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Follow these three steps to launch your first campaign
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {onboardingSteps.map((s) => (
              <div
                key={s.step}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                  s.done
                    ? 'bg-emerald-50/70 border-emerald-200 dark:bg-emerald-500/5 dark:border-emerald-500/20'
                    : 'bg-slate-50 border-slate-200 dark:bg-slate-950 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {s.done ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Step {s.step}
                    </p>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{s.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{s.description}</p>
                  </div>
                </div>
                <Link
                  to={s.to}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <span>{s.done ? 'Review' : s.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 6 Key Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-sm"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider">{card.label}</span>
              <card.icon className={`w-4 h-4 ${card.iconColor}`} aria-hidden="true" />
            </div>
            <p className={`text-2xl font-bold ${card.valueColor}`}>{card.value}</p>
          </div>
        ))}
      </div>

      {/* Analytics Chart & Recent Campaigns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
        <div className="lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 rounded-2xl flex flex-col justify-between shadow-sm">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-200 mb-1">Delivery Performance</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-6">Aggregate success vs failure counts</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                <XAxis dataKey="name" stroke={isDark ? '#94a3b8' : '#475569'} fontSize={12} />
                <YAxis stroke={isDark ? '#94a3b8' : '#475569'} fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#cbd5e1',
                    borderRadius: '0.75rem',
                    color: isDark ? '#f8fafc' : '#0f172a',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 rounded-2xl shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-200">Recent Campaigns</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">Latest executed bulk email dispatches</p>
            </div>
            <Link
              to="/history"
              className="min-h-[44px] inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:underline font-semibold"
            >
              <span>View All History</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          {!stats?.recent_campaigns || stats.recent_campaigns.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl px-4">
              <Send className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto mb-3" aria-hidden="true" />
              <p className="text-slate-600 dark:text-slate-400 text-sm">No campaigns executed yet.</p>
              <Link
                to="/campaigns"
                className="min-h-[44px] px-4 py-2 mt-3 inline-flex items-center justify-center rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
              >
                Create your first campaign
              </Link>
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {stats.recent_campaigns.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">{c.name}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                      <span>{c.total_recipients} recipients</span>
                      <span>
                        <strong className="text-emerald-600 dark:text-emerald-400">{c.successful_count}</strong> sent /{' '}
                        <strong className="text-rose-600 dark:text-rose-400">{c.failed_count}</strong> failed
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider">
                      <th className="pb-3 font-semibold">Campaign</th>
                      <th className="pb-3 font-semibold">Status</th>
                      <th className="pb-3 font-semibold">Recipients</th>
                      <th className="pb-3 font-semibold">Success / Failed</th>
                      <th className="pb-3 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                    {stats.recent_campaigns.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-3.5 font-medium text-slate-900 dark:text-slate-200">{c.name}</td>
                        <td className="py-3.5">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="py-3.5 text-slate-700 dark:text-slate-300">{c.total_recipients}</td>
                        <td className="py-3.5 text-xs font-medium">
                          <span className="text-emerald-600 dark:text-emerald-400">{c.successful_count}</span> /{' '}
                          <span className="text-rose-600 dark:text-rose-400">{c.failed_count}</span>
                        </td>
                        <td className="py-3.5 text-xs text-slate-500 dark:text-slate-400">
                          {new Date(c.created_at).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
