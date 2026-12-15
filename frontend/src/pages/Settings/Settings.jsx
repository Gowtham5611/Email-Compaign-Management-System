import React, { useState, useEffect } from 'react';
import {
  Save,
  Key,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Server,
  Eye,
  EyeOff,
  FlaskConical,
} from 'lucide-react';
import api from '../../services/api';
import { useUi } from '../../context/UiContext';
import { CardGridSkeleton } from '../../components/Skeletons';

export default function Settings() {
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpUsername, setSmtpUsername] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [senderName, setSenderName] = useState('Email Campaign Management System');
  const [useTls, setUseTls] = useState(true);
  const [isPasswordSet, setIsPasswordSet] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState(null);

  const { toast, demoMode } = useUi();

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await api.get('/settings');
      setSmtpHost(res.data.smtp_host);
      setSmtpPort(res.data.smtp_port);
      setSmtpUsername(res.data.smtp_username || '');
      setSenderName(res.data.sender_name || 'Email Campaign Management System');
      setUseTls(res.data.use_tls);
      setIsPasswordSet(res.data.is_password_set);
    } catch {
      toast.error('Failed to load SMTP settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.post('/settings', {
        smtp_host: smtpHost.trim(),
        smtp_port: parseInt(smtpPort, 10),
        smtp_username: smtpUsername.trim(),
        smtp_password: smtpPassword || undefined,
        sender_name: senderName.trim(),
        use_tls: useTls,
      });
      setIsPasswordSet(res.data.is_password_set);
      setSmtpPassword('');
      const okMsg = 'SMTP settings saved and encrypted on the server.';
      setMessage({ type: 'success', text: okMsg });
      toast.success(okMsg);
    } catch (err) {
      const errMsg = err.response?.data?.detail || 'Failed to save settings.';
      setMessage({ type: 'error', text: errMsg });
      toast.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (testing) return;
    setTesting(true);
    setMessage(null);
    try {
      const res = await api.post('/settings/test-smtp', {
        smtp_host: smtpHost.trim(),
        smtp_port: parseInt(smtpPort, 10),
        smtp_username: smtpUsername.trim(),
        smtp_password: smtpPassword || undefined,
        sender_name: senderName.trim(),
        use_tls: useTls,
      });
      setMessage({ type: 'success', text: res.data.message });
      toast.success(res.data.message);
    } catch (err) {
      const errMsg = err.response?.data?.detail || 'SMTP test connection failed.';
      setMessage({ type: 'error', text: errMsg });
      toast.error(errMsg);
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return <CardGridSkeleton count={1} />;
  }

  return (
    <div className="max-w-4xl space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="bg-white dark:bg-slate-950 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">SMTP & Application Settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Configure outbound mail servers, encrypted credentials, and TLS defaults
        </p>
      </div>

      {message && (
        <div
          role={message.type === 'error' ? 'alert' : 'status'}
          className={`p-4 rounded-xl border flex items-start gap-3 text-sm ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400'
              : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-400'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {demoMode && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/20 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <FlaskConical className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">
              Demo Mode Enabled (<code className="font-mono">DEMO_MODE=true</code>)
            </p>
            <p className="leading-relaxed">
              SMTP checks and campaign sends are simulated without connecting to Gmail or any SMTP server. For real delivery from cloud/serverless hosts, switch to an HTTPS email API (Resend, SendGrid, Postmark, or Mailgun) or set <code className="font-mono">DEMO_MODE=false</code> on an environment allowing outbound ports 465/587.
            </p>
          </div>
        </div>
      )}

      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300 shadow-sm">
        <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-semibold text-slate-900 dark:text-slate-200">Fernet Credential Encryption</p>
          <p className="text-slate-600 dark:text-slate-400 mt-0.5">
            SMTP app passwords are encrypted on the backend with Fernet before saving to the database and are never sent back to the browser.
          </p>
        </div>
      </div>

      {/* SMTP Configuration Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm"
      >
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
          <Server className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          <span>SMTP Server Configuration</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              SMTP Server Host
            </label>
            <input
              type="text"
              required
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              placeholder="smtp.gmail.com"
              className="min-h-[44px] w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              SMTP Port
            </label>
            <input
              type="number"
              required
              value={smtpPort}
              onChange={(e) => setSmtpPort(e.target.value)}
              placeholder="465"
              className="min-h-[44px] w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              SMTP Username (Sender Email)
            </label>
            <input
              type="email"
              required
              value={smtpUsername}
              onChange={(e) => setSmtpUsername(e.target.value)}
              placeholder="your-email@gmail.com"
              className="min-h-[44px] w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between gap-2">
              <span>App Password / Key</span>
              {isPasswordSet && (
                <span className="text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/20">
                  Password Configured
                </span>
              )}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
                placeholder={isPasswordSet ? '•••••••• (Leave blank to keep existing)' : 'Enter 16-char App Password'}
                className="min-h-[44px] w-full pl-4 pr-12 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide SMTP password' : 'Show SMTP password'}
                className="min-w-[44px] min-h-[44px] absolute right-0 top-0 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 rounded-r-xl"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Sender Display Name
            </label>
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Email Campaign Management System"
              className="min-h-[44px] w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>

          <div className="flex items-center md:pt-5">
            <label className="min-h-[44px] flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={useTls}
                onChange={(e) => setUseTls(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-sky-600"
              />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Enable SSL/TLS Security</span>
            </label>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-5">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="min-h-[44px] px-5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-sm font-semibold rounded-xl transition-colors border border-slate-300 dark:border-slate-700 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {testing ? (
              <span className="w-4 h-4 border-2 border-slate-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Key className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            )}
            <span>Test Connection</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 py-2.5 bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold rounded-xl transition-colors shadow-md shadow-sky-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <Save className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Save Configuration</span>
          </button>
        </div>
      </form>
    </div>
  );
}
