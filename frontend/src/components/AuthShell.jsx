import React from 'react';
import { Mail, CheckCircle2, ShieldCheck, FileSpreadsheet, BarChart3, Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { DemoBanner, ServerWakingBanner } from './DemoBanner';
import Footer from './Footer';

const BENEFITS = [
  {
    icon: FileSpreadsheet,
    title: 'Smart CSV Validation',
    text: 'Check addresses, spot duplicates, and map custom columns before sending.',
  },
  {
    icon: Mail,
    title: 'Personalized Templates',
    text: 'Insert {name}, {subject}, and custom fields with live preview rendering.',
  },
  {
    icon: ShieldCheck,
    title: 'Encrypted Credentials & Demo Mode',
    text: 'SMTP secrets stay encrypted on the server, or test everything safely in Demo Mode.',
  },
  {
    icon: BarChart3,
    title: 'Delivery Logs & Recovery',
    text: 'Track sent, failed, and cancelled recipients with per-message error reasons.',
  },
];

export default function AuthShell({ children }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <DemoBanner />
      <ServerWakingBanner />

      <div className="flex items-center justify-between px-4 sm:px-8 pt-4 max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-600 flex items-center justify-center text-white shadow-md shadow-sky-600/25">
            <Mail className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="font-bold text-sm sm:text-base tracking-tight">Campaign Manager Pro</span>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 text-xs font-semibold transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-600" />}
          <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'} Mode</span>
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:px-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          {/* Left: Product Benefits */}
          <section className="space-y-6 order-2 lg:order-1">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-sky-100 text-sky-800 dark:bg-sky-500/10 dark:text-sky-300 border border-sky-200 dark:border-sky-500/20">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                3-Step Guided Workflow
              </span>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Send personalized campaigns in minutes.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Create reusable templates, validate CSV recipient lists, and monitor every delivery without spreadsheets or guesswork.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              {BENEFITS.map((b) => (
                <div
                  key={b.title}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 flex items-start gap-3.5 shadow-sm"
                >
                  <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <b.icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{b.title}</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">{b.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Right: Auth Card */}
          <section className="order-1 lg:order-2">{children}</section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
