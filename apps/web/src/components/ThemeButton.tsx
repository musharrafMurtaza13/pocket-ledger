'use client';
import { THEME_KEY } from '@/lib/theme';

function flip() {
  const root = document.documentElement;
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage is blocked: the theme still changes, it is just not remembered.
  }
}

/** CSS picks which label shows, so the static page needs no knowledge of the saved theme. */
export function ThemeButton({ className = '' }: { className?: string }) {
  return (
    <button type="button" onClick={flip} className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium ${className}`}>
      <svg viewBox="0 0 20 20" className="size-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path className="dark:hidden" d="M16.5 12A7 7 0 0 1 8 3.5a7 7 0 1 0 8.5 8.5Z" />
        <g className="hidden dark:block">
          <circle cx="10" cy="10" r="3.2" />
          <path d="M10 2v1.5M10 16.5V18M2 10h1.5M16.5 10H18M4.3 4.3l1.1 1.1M14.6 14.6l1.1 1.1M4.3 15.7l1.1-1.1M14.6 5.4l1.1-1.1" />
        </g>
      </svg>
      <span className="dark:hidden">Dark theme</span>
      <span className="hidden dark:inline">Light theme</span>
    </button>
  );
}
