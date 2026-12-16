import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { reportClientError } from '../errorReporting';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
    reportClientError('react', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-950 p-4 font-sans text-slate-100">
        <div
          role="alert"
          className="flex w-full max-w-xs flex-col items-center gap-4 rounded-3xl border border-white/15 bg-slate-900/90 p-6 text-center shadow-2xl shadow-black/60 backdrop-blur-xl"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <h1 className="text-base font-extrabold text-white">Something went wrong</h1>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Reload
          </button>
        </div>
      </div>
    );
  }
}
