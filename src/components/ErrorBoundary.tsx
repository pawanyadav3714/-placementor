import React, { Component, ReactNode } from 'react';
import { FIREBASE_CONSOLE_URL } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error?.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message);
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error.includes('Missing or insufficient permissions')
          ? `Firestore permission denied on "${parsed.path || 'database'}". Ensure your Firestore rules are published in Firebase Console.`
          : parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0B0F1A] text-white p-6">
          <div className="max-w-md w-full bg-[#151921] border border-red-500/30 rounded-2xl p-8 text-center">
            <h2 className="text-xl font-bold mb-3">Something went wrong</h2>
            <p className="text-sm text-gray-400 mb-6 break-words">{this.state.errorMessage}</p>
            <div className="space-y-3">
              <a
                href={FIREBASE_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-500 rounded-xl font-medium transition-colors"
              >
                Open Firebase Console
              </a>
              <button
                onClick={() => window.location.reload()}
                className="block w-full py-3 px-4 bg-[#1A1F26] hover:bg-[#252A33] rounded-xl font-medium transition-colors border border-white/5 cursor-pointer"
              >
                Reload Application
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
