import React from 'react';
import { Calendar, CheckCircle2, LogOut, RefreshCw } from 'lucide-react';
import type { User } from 'firebase/auth';

interface GoogleAuthBannerProps {
  user: User | null;
  hasCalendarToken: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onRefreshCalendar?: () => void;
  authError?: string | null;
  compact?: boolean;
}

export function GoogleAuthBanner({
  user,
  hasCalendarToken,
  onSignIn,
  onSignOut,
  onRefreshCalendar,
  authError,
  compact = false,
}: GoogleAuthBannerProps) {
  if (user) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="font-semibold truncate max-w-[160px]" title={user.email || ''}>
            {user.displayName || user.email}
          </span>
          <span className="text-emerald-600">·</span>
          <span className="text-[11px] font-medium">
            {hasCalendarToken ? 'יומן + Firestore מחוברים' : 'Firestore מחובר'}
          </span>
        </div>

        {!hasCalendarToken && (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Calendar className="w-3.5 h-3.5" />
            אשר הרשאת יומן Google
          </button>
        )}

        {hasCalendarToken && onRefreshCalendar && (
          <button
            type="button"
            onClick={onRefreshCalendar}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            רענן יומן
          </button>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-xs font-medium whitespace-nowrap shrink-0"
          title="התנתק מ-Google"
        >
          <LogOut className="w-3.5 h-3.5" />
          {compact ? '' : 'התנתק'}
        </button>

        {authError && (
          <span className="text-[11px] text-rose-600 font-medium">{authError}</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button
        type="button"
        onClick={onSignIn}
        className="inline-flex items-center gap-2.5 h-9 px-3.5 rounded-md border border-[#747775] bg-white hover:bg-[#F8FAFC] text-[#1F1F1F] text-[13px] font-medium shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        style={{ fontFamily: 'Roboto, Heebo, sans-serif' }}
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
        <span>Sign in with Google</span>
      </button>
      {authError && (
        <span className="text-[11px] text-rose-600 font-medium">{authError}</span>
      )}
    </div>
  );
}
