import React, { useState, useEffect } from 'react';
import {
  Users,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Trash2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import api from '../../services/api';
import { useUi } from '../../context/UiContext';
import { TableSkeleton } from '../../components/Skeletons';

export default function Recipients() {
  const [recipients, setRecipients] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [csvFile, setCsvFile] = useState(null);
  const [validationResult, setValidationResult] = useState(null);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [groupName, setGroupName] = useState('');

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  const { toast, confirm } = useUi();

  const fetchRecipients = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/recipients?search=${encodeURIComponent(search)}`);
      setRecipients(res.data.items);
      setTotalCount(res.data.total);
    } catch {
      toast.error('Failed to load recipients.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecipients();
  }, [search]);

  const handleCsvSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFile(file);
    setValidating(true);
    setValidationResult(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.post('/recipients/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setValidationResult(res.data);
      toast.info(`Validated ${res.data.valid_count} valid row(s).`);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'CSV validation failed.');
    } finally {
      setValidating(false);
    }
  };

  const handleImportValid = async () => {
    if (!validationResult || validationResult.valid_rows.length === 0 || importing) return;
    setImporting(true);
    try {
      const res = await api.post('/recipients/import', {
        valid_rows: validationResult.valid_rows,
        group_name: groupName || null,
      });
      toast.success(res.data.message);
      setValidationResult(null);
      setCsvFile(null);
      setGroupName('');
      fetchRecipients();
    } catch {
      toast.error('Failed to import recipients.');
    } finally {
      setImporting(false);
    }
  };

  const handleAddManual = async (e) => {
    e.preventDefault();
    if (savingManual) return;
    setSavingManual(true);
    try {
      await api.post('/recipients', { name: manualName.trim(), email: manualEmail.trim() });
      setIsManualModalOpen(false);
      setManualName('');
      setManualEmail('');
      toast.success('Recipient saved.');
      fetchRecipients();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to add recipient.');
    } finally {
      setSavingManual(false);
    }
  };

  const handleDelete = async (r) => {
    const ok = await confirm({
      title: 'Delete recipient?',
      message: `Remove ${r.name} (${r.email}) from your saved contacts?`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.delete(`/recipients/${r.id}`);
      toast.success('Recipient deleted.');
      fetchRecipients();
    } catch {
      toast.error('Failed to delete recipient.');
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-950 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Recipient Management</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Upload a CSV file, inspect validation counts, and manage saved contacts
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsManualModalOpen(true)}
          className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-medium text-sm rounded-xl transition-colors shadow-md shadow-sky-600/20"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Recipient</span>
        </button>
      </div>

      {/* CSV Upload & Validation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span>Upload & Validate CSV File</span>
        </h2>

        <div className="border-2 border-dashed border-slate-300 dark:border-slate-800 hover:border-sky-500/50 rounded-2xl p-6 sm:p-8 text-center bg-slate-50 dark:bg-slate-950/50 transition-colors">
          <input
            type="file"
            accept=".csv"
            onChange={handleCsvSelect}
            className="hidden"
            id="csv-upload-input"
          />
          <label htmlFor="csv-upload-input" className="cursor-pointer flex flex-col items-center min-h-[44px] justify-center">
            <Upload className="w-9 h-9 text-sky-600 dark:text-sky-400 mb-3" aria-hidden="true" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-200">
              {csvFile ? csvFile.name : 'Tap or click to choose a .csv file'}
            </span>
            <span className="text-xs text-slate-500 mt-1">
              Supports columns: name, email, subject, and custom fields
            </span>
          </label>
        </div>

        {validating && (
          <div className="text-center py-4 text-sky-600 dark:text-sky-400 flex items-center justify-center gap-2 text-sm">
            <div className="w-4 h-4 border-2 border-sky-500 border-t-transparent rounded-full animate-spin" />
            <span>Validating CSV rows...</span>
          </div>
        )}

        {validationResult && (
          <div className="space-y-5 border-t border-slate-200 dark:border-slate-800 pt-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold uppercase">Total Rows</span>
                <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{validationResult.total_rows}</p>
              </div>
              <div className="bg-emerald-50 dark:bg-emerald-500/10 p-4 rounded-xl border border-emerald-200 dark:border-emerald-500/20">
                <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold uppercase">Valid</span>
                <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">{validationResult.valid_count}</p>
              </div>
              <div className="bg-rose-50 dark:bg-rose-500/10 p-4 rounded-xl border border-rose-200 dark:border-rose-500/20">
                <span className="text-xs text-rose-700 dark:text-rose-400 font-semibold uppercase">Invalid</span>
                <p className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1">{validationResult.invalid_count}</p>
              </div>
              <div className="bg-amber-50 dark:bg-amber-500/10 p-4 rounded-xl border border-amber-200 dark:border-amber-500/20">
                <span className="text-xs text-amber-700 dark:text-amber-400 font-semibold uppercase">Duplicates</span>
                <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1">{validationResult.duplicate_count}</p>
              </div>
            </div>

            {validationResult.invalid_rows.length > 0 && (
              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-rose-200 dark:border-rose-500/30">
                <h3 className="text-xs font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  <span>Invalid Rows ({validationResult.invalid_rows.length})</span>
                </h3>
                <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
                  {validationResult.invalid_rows.map((inv, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800"
                    >
                      <span className="font-mono text-slate-600 dark:text-slate-400">Row #{inv.row}</span>
                      <span className="text-rose-600 dark:text-rose-400 font-medium">{inv.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {validationResult.valid_count > 0 && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 justify-between">
                <input
                  type="text"
                  placeholder="Optional Group Name (e.g. Q3 Leads)"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="min-h-[44px] px-4 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm w-full sm:w-80"
                />
                <button
                  type="button"
                  onClick={handleImportValid}
                  disabled={importing}
                  className="min-h-[44px] w-full sm:w-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-xl transition-colors shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>{importing ? 'Importing...' : `Import ${validationResult.valid_count} Valid`}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Saved Recipients */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Saved Recipients ({totalCount})</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">Contacts ready for campaign selection</p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              aria-label="Search recipients"
              className="min-h-[44px] w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={4} />
        ) : recipients.length === 0 ? (
          <div className="text-center py-12 px-4 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl">
            <Users className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto mb-3" aria-hidden="true" />
            <p className="text-slate-600 dark:text-slate-400 text-sm">No saved recipients match your filter.</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {recipients.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm truncate">{r.name}</p>
                    <p className="font-mono text-xs text-sky-600 dark:text-sky-400 break-all">{r.email}</p>
                    {r.custom_fields && Object.keys(r.custom_fields).length > 0 && (
                      <div className="flex gap-1.5 flex-wrap pt-1">
                        {Object.entries(r.custom_fields).map(([k, v]) => (
                          <span
                            key={k}
                            className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-600 dark:text-slate-400"
                          >
                            {k}: {String(v)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(r)}
                    aria-label={`Delete ${r.name}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 rounded-xl shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider">
                    <th className="pb-3 font-semibold">Name</th>
                    <th className="pb-3 font-semibold">Email</th>
                    <th className="pb-3 font-semibold">Custom Attributes</th>
                    <th className="pb-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
                  {recipients.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 font-medium text-slate-900 dark:text-slate-200">{r.name}</td>
                      <td className="py-3.5 font-mono text-xs text-sky-600 dark:text-sky-400">{r.email}</td>
                      <td className="py-3.5 text-xs text-slate-600 dark:text-slate-400">
                        {r.custom_fields && Object.keys(r.custom_fields).length > 0 ? (
                          <div className="flex gap-1.5 flex-wrap">
                            {Object.entries(r.custom_fields).map(([k, v]) => (
                              <span
                                key={k}
                                className="bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 font-mono"
                              >
                                {k}: {String(v)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">None</span>
                        )}
                      </td>
                      <td className="py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(r)}
                          aria-label={`Delete ${r.name}`}
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 rounded-xl transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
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

      {/* Add Manual Recipient Modal */}
      {isManualModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recipient-modal-title"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <h3 id="recipient-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Add Single Recipient
              </h3>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddManual} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Jane Smith"
                  className="min-h-[44px] w-full px-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  placeholder="jane@company.com"
                  className="min-h-[44px] w-full px-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="min-h-[44px] px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium rounded-xl shadow-md shadow-sky-600/20 disabled:opacity-50"
                >
                  {savingManual ? 'Saving...' : 'Save Recipient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
