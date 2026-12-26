import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan saat memuat tampilan aplikasi.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught error:', error);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetAndReload = (): void => {
    try {
      window.localStorage.removeItem('csc_auth_token_v1');
    } catch {
      // Ignore storage access errors
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#021836] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-center">
          <h1 className="text-base font-bold text-[#04244F]">
            Tampilan Sedang Disegarkan
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Browser memuat versi lama aplikasi atau terjadi kendala sementara. Silakan klik muat ulang di bawah ini.
          </p>
          {this.state.message && (
            <div className="text-[11px] font-mono text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-left break-words">
              {this.state.message}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 rounded-xl bg-[#04244F] hover:bg-[#0B3B73] text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Muat Ulang Halaman
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
            >
              Login Ulang
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
