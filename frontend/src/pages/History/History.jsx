import React, { useState, useEffect } from 'react';
import { History as HistoryIcon, Eye, X, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { useUi } from '../../context/UiContext';
import { TableSkeleton } from '../../components/Skeletons';
import StatusBadge from '../../components/StatusBadge';

export default function History() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [recipientResults, setRecipientResults] = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const { toast } = useUi();

  const fetchCampaigns = async () => {
    setLoading(true);
    try {
      const res = await api.get('/campaigns');
      setCampaigns(res.data);
    } catch {
      toast.error('Failed to load campaign history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCampaigns();
  }, []);

  const handleOpenDetails = async (c) => {
    setSelectedCampaign(c);
    setLoadingDetails(true);
    try {
      const res = await api.get(`/campaigns/${c.id}/recipients`);
      setRecipientResults(res.data);
    } catch {
      toast.error('Failed to load campaign recipient details.');
      setRecipientResults([]);
    } finally {
      setLoadingDetails(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-950 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Campaign History</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Audit delivery status and individual recipient logs
          </p>
        </div>
        <button
          type="button"
          onClick={fetchCampaigns}
          className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {/* History List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm">
        {loading ? (
          <TableSkeleton rows={4} />
        ) : campaigns.length === 0 ? (
          <div className="text-center py-14">
            <HistoryIcon className="w-12 h-12 text-slate-400 dark:text-slate-600 mx-auto mb-3" aria-hidden="true" />
            <p className="text-slate-600 dark:text-slate-400 text-sm">No campaign executions recorded yet.</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {campaigns.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">{c.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{new Date(c.created_at).toLocaleString()}</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>{c.total_recipients} recipients</span>
                    <span>
                      <strong className="text-emerald-600 dark:text-emerald-400">{c.successful_count}</strong> sent /{' '}
                      <strong className="text-rose-600 dark:text-rose-400">{c.failed_count}</strong> failed
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenDetails(c)}
                    className="min-h-[44px] w-full px-3 py-2 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 dark:bg-sky-600/10 dark:hover:bg-sky-600/20 dark:text-sky-400 dark:border-sky-600/30 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5"
                  >
                    <Eye className="w-4 h-4" aria-hidden="true" />
                    <span>View Recipient Details</span>
                  </button>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider">
                    <th className="pb-3 font-semibold">Campaign Name</th>
                    <th className="pb-3 font-semibold">Status</th>
                    <th className="pb-3 font-semibold">Total Recipients</th>
                    <th className="pb-3 font-semibold">Sent / Failed</th>
                    <th className="pb-3 font-semibold">Created Date</th>
                    <th className="pb-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                  {campaigns.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 font-bold text-slate-900 dark:text-slate-100">{c.name}</td>
                      <td className="py-3.5">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="py-3.5 text-slate-700 dark:text-slate-300 font-semibold">{c.total_recipients}</td>
                      <td className="py-3.5 text-xs">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">{c.successful_count}</span> /{' '}
                        <span className="text-rose-600 dark:text-rose-400 font-bold">{c.failed_count}</span>
                      </td>
                      <td className="py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {new Date(c.created_at).toLocaleString()}
                      </td>
                      <td className="py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(c)}
                          className="min-h-[44px] px-3.5 py-2 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 dark:bg-sky-600/10 dark:hover:bg-sky-600/20 dark:text-sky-400 dark:border-sky-600/30 text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>View Results</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Recipient Results Modal */}
      {selectedCampaign && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 id="history-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {selectedCampaign.name}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">Recipient Delivery Breakdown Log</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCampaign(null)}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingDetails ? (
              <TableSkeleton rows={3} />
            ) : recipientResults.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-8">No recipient records found for this campaign.</p>
            ) : (
              <div className="max-h-96 overflow-y-auto space-y-2.5 pr-1">
                {recipientResults.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-slate-200 text-sm">{r.recipient_name}</span>
                      <span className="text-xs text-sky-600 dark:text-sky-400 font-mono ml-2 break-all">
                        ({r.recipient_email})
                      </span>
                      {r.error_message && (
                        <p className="text-xs text-rose-700 dark:text-rose-400 mt-1.5 font-mono bg-rose-50 dark:bg-rose-500/10 p-2 rounded border border-rose-200 dark:border-rose-500/20">
                          Reason: {r.error_message}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-slate-500 font-mono">Retries: {r.retry_count}</span>
                      <StatusBadge status={r.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedCampaign(null)}
                className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium rounded-xl"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
