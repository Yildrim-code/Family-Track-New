import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendly = this.state.message;
    if (friendly.startsWith('{') && friendly.includes('operationType')) {
      try {
        const parsed = JSON.parse(friendly) as { error?: string; path?: string };
        friendly = parsed.error || 'A database permission error occurred.';
      } catch {
        // Keep raw message fallback
      }
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] dark:bg-[#0B1220] p-6">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131D31] border border-slate-200 dark:border-slate-800 p-6 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
            Something went wrong
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 break-words">
            {friendly}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F1F3D] dark:bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-[#16294F] dark:hover:bg-blue-700 transition-colors"
          >
            <RotateCcw className="h-4 w-4" />
            Reload App
          </button>
        </div>
      </div>
    );
  }
}
