import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Send,
  Paperclip,
  CheckCircle2,
  StopCircle,
  Play,
  FileText,
  Info,
} from 'lucide-react';
import api from '../../services/api';
import { useUi } from '../../context/UiContext';
import { CardGridSkeleton } from '../../components/Skeletons';
import StatusBadge from '../../components/StatusBadge';

export default function Campaigns() {
  const [templates, setTemplates] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loadingPrereqs, setLoadingPrereqs] = useState(true);

  const [campaignName, setCampaignName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [recipientSource, setRecipientSource] = useState('database');
  const [selectedRecipientIds, setSelectedRecipientIds] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [csvValidatedRows, setCsvValidatedRows] = useState([]);
  const [attachmentFile, setAttachmentFile] = useState(null);

  const [activeCampaign, setActiveCampaign] = useState(null);
  const [progress, setProgress] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const pollingRef = useRef(null);

  const { toast, confirm, demoMode } = useUi();

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/templates'),
      api.get('/recipients?limit=200'),
      api.get('/recipients/groups/list'),
    ])
      .then(([tplRes, recRes, grpRes]) => {
        if (!active) return;
        setTemplates(tplRes.data);
        setRecipients(recRes.data.items);
        setGroups(grpRes.data);
      })
      .catch(() => {
        if (active) toast.error('Failed to load campaign prerequisites.');
      })
      .finally(() => {
        if (active) setLoadingPrereqs(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const fetchProgressOnce = useCallback(async (campaignId) => {
    try {
      const res = await api.get(`/campaigns/${campaignId}/progress`);
      setProgress(res.data);
      if (res.data.status !== 'SENDING' && res.data.status !== 'QUEUED') {
        if (pollingRef.current) clearInterval(pollingRef.current);
        setActiveCampaign((prev) => (prev ? { ...prev, status: res.data.status } : prev));
      }
    } catch {
      // ignore transient polling failure
    }
  }, []);

  useEffect(() => {
    if (!activeCampaign) return undefined;
    fetchProgressOnce(activeCampaign.id);

    if (activeCampaign.status === 'SENDING' || activeCampaign.status === 'QUEUED') {
      pollingRef.current = setInterval(() => {
        fetchProgressOnce(activeCampaign.id);
      }, 1500);
    }

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [activeCampaign?.id, activeCampaign?.status, fetchProgressOnce]);

  const handleCsvSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await api.post('/recipients/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setCsvValidatedRows(res.data.valid_rows);
      toast.success(`Validated ${res.data.valid_count} valid recipient(s) from CSV.`);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'CSV upload validation failed.');
    }
  };

  const handleCreateAndSend = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!campaignName.trim() || !selectedTemplateId) {
      toast.error('Enter a campaign name and choose a template.');
      return;
    }

    const formData = new FormData();
    formData.append('name', campaignName.trim());
    formData.append('template_id', selectedTemplateId);

    let recipientLabel = '';
    if (recipientSource === 'database') {
      if (selectedRecipientIds.length === 0) {
        toast.error('Select at least one saved recipient.');
        return;
      }
      formData.append('recipient_ids', JSON.stringify(selectedRecipientIds));
      recipientLabel = `${selectedRecipientIds.length} saved recipient(s)`;
    } else if (recipientSource === 'group') {
      if (!selectedGroupId) {
        toast.error('Select a recipient group.');
        return;
      }
      formData.append('recipient_group_ids', JSON.stringify([parseInt(selectedGroupId, 10)]));
      recipientLabel = 'selected recipient group';
    } else if (recipientSource === 'csv') {
      if (csvValidatedRows.length === 0) {
        toast.error('Upload a CSV with at least one valid email address.');
        return;
      }
      formData.append('raw_recipients', JSON.stringify(csvValidatedRows));
      recipientLabel = `${csvValidatedRows.length} CSV recipient(s)`;
    }

    const confirmed = await confirm({
      title: demoMode ? 'Run simulated campaign?' : 'Launch email campaign?',
      message: demoMode
        ? `Simulate sending "${campaignName.trim()}" to ${recipientLabel}? Demo Mode is enabled — no real emails will be sent.`
        : `Send "${campaignName.trim()}" to ${recipientLabel} using your saved SMTP settings?`,
      confirmLabel: demoMode ? 'Run Simulation' : 'Send Campaign',
    });
    if (!confirmed) return;

    if (attachmentFile) {
      formData.append('attachment', attachmentFile);
    }

    setIsSubmitting(true);
    try {
      const createRes = await api.post('/campaigns', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const created = createRes.data;
      const sendRes = await api.post(`/campaigns/${created.id}/send`);
      setActiveCampaign(sendRes.data);
      toast.success(
        demoMode
          ? `Campaign #${created.id} simulated in Demo Mode.`
          : `Campaign #${created.id} launched.`
      );
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to launch campaign.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelCampaign = async () => {
    if (!activeCampaign || cancelling) return;
    const confirmed = await confirm({
      title: 'Stop sending campaign?',
      message: 'Remaining pending recipients will be marked cancelled. Emails already sent cannot be recalled.',
      confirmLabel: 'Stop Campaign',
      tone: 'danger',
    });
    if (!confirmed) return;

    setCancelling(true);
    try {
      const res = await api.post(`/campaigns/${activeCampaign.id}/cancel`);
      setActiveCampaign(res.data);
      toast.info('Campaign cancelled.');
    } catch {
      toast.error('Failed to cancel campaign.');
    } finally {
      setCancelling(false);
    }
  };

  if (loadingPrereqs) {
    return <CardGridSkeleton count={2} />;
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="bg-white dark:bg-slate-950 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Email Campaigns</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Choose a template, pick your recipients, and track delivery status
        </p>
      </div>

      {/* Active Campaign Monitor */}
      {activeCampaign && (
        <div className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-500/40 rounded-2xl p-5 sm:p-6 space-y-5 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs text-sky-600 dark:text-sky-400 font-semibold uppercase tracking-wider">
                Campaign Monitor
              </span>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {activeCampaign.name} (#{activeCampaign.id})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge status={activeCampaign.status} />
              {(activeCampaign.status === 'SENDING' || activeCampaign.status === 'QUEUED') && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleCancelCampaign}
                  className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-600/20 dark:hover:bg-rose-600/30 dark:text-rose-300 dark:border-rose-500/30 text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
                >
                  <StopCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{cancelling ? 'Stopping...' : 'Cancel Campaign'}</span>
                </button>
              )}
            </div>
          </div>

          {progress && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 font-medium">
                <span>Progress: {progress.percentage}%</span>
                <span>
                  {progress.sent + progress.failed + progress.cancelled} / {progress.total} Processed
                </span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-950 h-3 rounded-full overflow-hidden border border-slate-300 dark:border-slate-800">
                <div
                  className="bg-gradient-to-r from-sky-500 to-emerald-500 h-full transition-all duration-500"
                  style={{ width: `${progress.percentage}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1 text-xs">
                <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Total</span>
                  <p className="text-lg font-bold text-slate-900 dark:text-slate-200">{progress.total}</p>
                </div>
                <div className="bg-emerald-50 dark:bg-emerald-500/10 p-3 rounded-xl border border-emerald-200 dark:border-emerald-500/20">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Successful</span>
                  <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{progress.sent}</p>
                </div>
                <div className="bg-rose-50 dark:bg-rose-500/10 p-3 rounded-xl border border-rose-200 dark:border-rose-500/20">
                  <span className="text-rose-700 dark:text-rose-400 font-semibold">Failed</span>
                  <p className="text-lg font-bold text-rose-700 dark:text-rose-400">{progress.failed}</p>
                </div>
                <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-semibold">Pending</span>
                  <p className="text-lg font-bold text-slate-800 dark:text-slate-300">{progress.pending}</p>
                </div>
                <div className="bg-amber-50 dark:bg-amber-500/10 p-3 rounded-xl border border-amber-200 dark:border-amber-500/20 col-span-2 sm:col-span-1">
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">Cancelled</span>
                  <p className="text-lg font-bold text-amber-700 dark:text-amber-400">{progress.cancelled}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Campaign Creation Form */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Send className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span>Launch New Campaign</span>
        </h2>

        {templates.length === 0 ? (
          <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-800 space-y-3">
            <FileText className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              You need at least one email template before sending a campaign.
            </p>
            <Link
              to="/templates"
              className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold"
            >
              Create Your First Template
            </Link>
          </div>
        ) : (
          <form onSubmit={handleCreateAndSend} className="space-y-6">
            <div>
              <label
                htmlFor="campaign-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                1. Campaign Name
              </label>
              <input
                id="campaign-name"
                type="text"
                required
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="e.g. Q3 Product Update & Announcement"
                className="min-h-[44px] w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="campaign-template"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
              >
                2. Select Email Template
              </label>
              <select
                id="campaign-template"
                required
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="min-h-[44px] w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
              >
                <option value="">-- Choose a Saved Template --</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (Subject: {t.subject})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                3. Recipient Source
              </span>

              <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <button
                  type="button"
                  onClick={() => setRecipientSource('database')}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    recipientSource === 'database'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-950 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Saved Contacts ({recipients.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientSource('group')}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    recipientSource === 'group'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-950 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Recipient Groups ({groups.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientSource('csv')}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    recipientSource === 'csv'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-950 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Direct CSV Upload
                </button>
              </div>

              {recipientSource === 'database' && (
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 max-h-56 overflow-y-auto space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                    <span>Choose recipients:</span>
                    <button
                      type="button"
                      onClick={() => setSelectedRecipientIds(recipients.map((r) => r.id))}
                      className="min-h-[44px] px-2 text-sky-600 dark:text-sky-400 hover:underline font-semibold"
                    >
                      Select All ({recipients.length})
                    </button>
                  </div>
                  {recipients.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      No saved recipients yet. Add contacts in the{' '}
                      <Link to="/recipients" className="text-sky-600 dark:text-sky-400 underline">
                        Recipients page
                      </Link>
                      .
                    </p>
                  ) : (
                    recipients.map((r) => (
                      <label
                        key={r.id}
                        className="min-h-[44px] flex items-center gap-3 text-xs text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 px-2.5 rounded-lg cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedRecipientIds.includes(r.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedRecipientIds([...selectedRecipientIds, r.id]);
                            } else {
                              setSelectedRecipientIds(selectedRecipientIds.filter((id) => id !== r.id));
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-sky-600"
                        />
                        <span className="font-semibold text-slate-900 dark:text-slate-200">{r.name}</span>
                        <span className="text-slate-500 font-mono truncate">{r.email}</span>
                      </label>
                    ))
                  )}
                </div>
              )}

              {recipientSource === 'group' && (
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <select
                    value={selectedGroupId}
                    onChange={(e) => setSelectedGroupId(e.target.value)}
                    aria-label="Select recipient group"
                    className="min-h-[44px] w-full px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
                  >
                    <option value="">-- Choose a Recipient Group --</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.recipient_count} contacts)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {recipientSource === 'csv' && (
                <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleCsvSelect}
                    className="min-h-[44px] w-full text-xs text-slate-700 dark:text-slate-300 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-sky-600 file:text-white hover:file:bg-sky-500 cursor-pointer"
                  />
                  {csvValidatedRows.length > 0 && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Validated {csvValidatedRows.length} recipient row(s) ready for campaign</span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <Paperclip className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>4. Optional File Attachment</span>
              </label>
              <input
                type="file"
                onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                className="min-h-[44px] w-full text-xs text-slate-700 dark:text-slate-300 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-200 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-200 hover:file:bg-slate-300 dark:hover:file:bg-slate-700 cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Note: Uploaded files on ephemeral serverless hosts are temporary and cleared on restart.</span>
              </p>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[44px] w-full py-3.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl transition-colors shadow-lg shadow-sky-600/25 flex items-center justify-center gap-2 disabled:opacity-50 text-base"
            >
              {isSubmitting ? (
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Play className="w-5 h-5" aria-hidden="true" />
                  <span>{demoMode ? 'Simulate Campaign Send' : 'Confirm & Start Campaign'}</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
