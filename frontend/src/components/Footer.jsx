import React from 'react';
import { Github, Linkedin, Globe, Mail } from 'lucide-react';

const LINKS = [
  { label: 'GitHub', href: 'https://github.com/Gowtham5611', icon: Github },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/gowtham-r-837a762a8/', icon: Linkedin },
  { label: 'Portfolio', href: 'https://portfolio-beige-psi-e8yfm0scgi.vercel.app/', icon: Globe },
  { label: 'Email', href: 'mailto:gowthammysonrgr@gmail.com', icon: Mail },
];

export default function Footer({ className = '' }) {
  return (
    <footer
      className={`border-t border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-950/70 px-4 sm:px-8 py-4 ${className}`}
    >
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <p className="font-medium text-slate-700 dark:text-slate-300">Built by Gowtham R</p>
        <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-2">
          {LINKS.map((item) => {
            const isMail = item.href.startsWith('mailto:');
            return (
              <a
                key={item.label}
                href={item.href}
                target={isMail ? undefined : '_blank'}
                rel={isMail ? undefined : 'noopener noreferrer'}
                className="min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-lg text-slate-600 hover:text-sky-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-sky-400 dark:hover:bg-slate-900 transition-colors font-medium"
              >
                <item.icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </a>
            );
          })}
        </div>
      </div>
    </footer>
  );
}
