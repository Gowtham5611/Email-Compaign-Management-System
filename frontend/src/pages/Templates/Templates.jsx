import React, { useState, useEffect } from 'react';
import { FileText, Plus, Copy, Trash2, Eye, Edit, Sparkles, X, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import { useUi } from '../../context/UiContext';
import { CardGridSkeleton } from '../../components/Skeletons';

export default function Templates() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);

  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [description, setDescription] = useState('');

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const { toast, confirm } = useUi();

  const fetchTemplates = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/templates');
      setTemplates(res.data);
    } catch {
      setError('Failed to load email templates.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const handleOpenCreate = () => {
    setEditingTemplate(null);
    setName('');
    setSubject('Project Update - {subject}');
    setBody('Hello {name},\n\nThis is an automated notification regarding {subject}.\n\nRegards,\nEmail Campaign Management System');
    setDescription('');
    setIsEditModalOpen(true);
  };

  const handleOpenEdit = (t) => {
    setEditingTemplate(t);
    setName(t.name);
    setSubject(t.subject);
    setBody(t.body);
    setDescription(t.description || '');
    setIsEditModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      if (editingTemplate) {
        await api.put(`/templates/${editingTemplate.id}`, { name, subject, body, description });
        toast.success('Template updated.');
      } else {
        await api.post('/templates', { name, subject, body, description });
        toast.success('Template created.');
      }
      setIsEditModalOpen(false);
      fetchTemplates();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await api.post(`/templates/${id}/duplicate`);
      toast.success('Template duplicated.');
      fetchTemplates();
    } catch {
      toast.error('Failed to duplicate template.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (t) => {
    const ok = await confirm({
      title: 'Delete template?',
      message: `Remove "${t.name}"? Existing campaign history will remain intact.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    setBusyId(t.id);
    try {
      await api.delete(`/templates/${t.id}`);
      toast.success('Template deleted.');
      fetchTemplates();
    } catch {
      toast.error('Failed to delete template.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = async (t) => {
    try {
      const res = await api.post('/templates/preview', {
        subject: t.subject,
        body: t.body,
        sample_data: {
          name: 'John Doe',
          email: 'john.doe@example.com',
          subject: 'Quarterly Project Milestone',
          position: 'Senior Developer',
          company: 'TechCorp',
        },
      });
      setPreviewData(res.data);
      setIsPreviewModalOpen(true);
    } catch {
      toast.error('Failed to generate template preview.');
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-950 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Email Templates</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Create reusable templates with dynamic CSV placeholders
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-medium text-sm rounded-xl transition-colors shadow-md shadow-sky-600/20"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Create Template</span>
        </button>
      </div>

      {/* Supported Variables Tip Banner */}
      <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 dark:bg-sky-600/10 dark:border-sky-600/20 flex items-start gap-3">
        <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-xs text-sky-900 dark:text-sky-300 space-y-1">
          <p className="font-semibold">Supported Template Variables</p>
          <p className="leading-relaxed">
            Use <code className="bg-sky-100 dark:bg-sky-950 px-1.5 py-0.5 rounded">{'{name}'}</code>,{' '}
            <code className="bg-sky-100 dark:bg-sky-950 px-1.5 py-0.5 rounded">{'{subject}'}</code>,{' '}
            <code className="bg-sky-100 dark:bg-sky-950 px-1.5 py-0.5 rounded">{'{email}'}</code>, or any custom CSV column like{' '}
            <code className="bg-sky-100 dark:bg-sky-950 px-1.5 py-0.5 rounded">{'{company}'}</code>.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-300 flex items-center gap-2.5 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Templates Grid */}
      {loading ? (
        <CardGridSkeleton count={3} />
      ) : templates.length === 0 ? (
        <div className="text-center py-14 px-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm">
          <FileText className="w-12 h-12 text-slate-400 dark:text-slate-600 mx-auto mb-3" aria-hidden="true" />
          <h3 className="text-slate-900 dark:text-slate-200 font-semibold">No templates yet</h3>
          <p className="text-slate-600 dark:text-slate-400 text-sm mt-1 mb-5">
            Create your first reusable email subject and body template.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="min-h-[44px] px-5 py-2.5 bg-sky-600 text-white text-sm font-medium rounded-xl hover:bg-sky-500 transition-colors"
          >
            + Create Template
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {templates.map((t) => (
            <div
              key={t.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-colors shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base truncate">{t.name}</h3>
                  <span className="text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded-full font-mono shrink-0">
                    #{t.id}
                  </span>
                </div>
                <p className="text-xs font-medium text-sky-600 dark:text-sky-400 mb-3 truncate">
                  Subject: {t.subject}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-3 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800 font-mono whitespace-pre-wrap">
                  {t.body}
                </p>
              </div>

              <div className="flex items-center justify-between mt-5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handlePreview(t)}
                    aria-label={`Preview ${t.name}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:text-slate-400 dark:hover:text-sky-400 dark:hover:bg-sky-500/10 rounded-xl transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(t)}
                    aria-label={`Edit ${t.name}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:text-slate-400 dark:hover:text-amber-400 dark:hover:bg-amber-500/10 rounded-xl transition-colors"
                  >
                    <Edit className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => handleDuplicate(t.id)}
                    aria-label={`Duplicate ${t.name}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:text-slate-400 dark:hover:text-indigo-400 dark:hover:bg-indigo-500/10 rounded-xl transition-colors disabled:opacity-50"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busyId === t.id}
                  onClick={() => handleDelete(t)}
                  aria-label={`Delete ${t.name}`}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 rounded-xl transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit / Create Modal */}
      {isEditModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-modal-title"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <h3 id="template-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingTemplate ? 'Edit Template' : 'New Template'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Template Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Project Update Template"
                  className="min-h-[44px] w-full px-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Email Subject (Supports Variables)
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Notification: {subject}"
                  className="min-h-[44px] w-full px-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                  Email Body Template
                </label>
                <textarea
                  required
                  rows={8}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full p-4 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm font-mono"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium rounded-xl shadow-md shadow-sky-600/20 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {isPreviewModalOpen && previewData && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-preview-title"
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <h3 id="template-preview-title" className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Eye className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>Template Render Preview</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                aria-label="Close preview"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 font-semibold uppercase">Subject:</span>
                <p className="font-semibold text-slate-900 dark:text-slate-200 mt-1">{previewData.rendered_subject}</p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <span className="text-xs text-slate-500 font-semibold uppercase">Body:</span>
                <p className="font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap mt-2 leading-relaxed">
                  {previewData.rendered_body}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600 dark:text-slate-400">
                <span>Detected Placeholders:</span>
                {previewData.detected_variables.map((v) => (
                  <span key={v} className="bg-sky-100 text-sky-800 dark:bg-sky-600/20 dark:text-sky-300 px-2 py-0.5 rounded font-mono">
                    {`{${v}}`}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="min-h-[44px] px-5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium rounded-xl"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
