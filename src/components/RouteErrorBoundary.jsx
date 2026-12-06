import { Component } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

export class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('RouteErrorBoundary caught an error:', error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-4 text-white font-body">
          <div className="max-w-md w-full bg-[#111111] border border-red-500/40 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center mx-auto text-red-400">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-heading font-bold uppercase tracking-wider text-white">
              {this.props.title || 'Something Went Wrong'}
            </h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              We ran into a display error while loading this view. Please reload the page to try again.
            </p>
            {this.state.errorMessage && (
              <div className="bg-[#0A0A0A] border border-white/10 rounded-lg p-3 text-left">
                <p className="text-xs font-mono text-red-300 break-words m-0">
                  {this.state.errorMessage}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[44px] bg-brand-gold hover:opacity-90 text-[#0A0A0A] font-heading font-bold uppercase tracking-wider text-xs px-5 py-3 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Reload</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default RouteErrorBoundary;
