// Last-resort error screen so a rendering bug never leaves a blank window.

import { Component, type ReactNode } from 'react';
import { reportError } from '../shell/bridge';

interface State { error: Error | null }

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    console.error('[GroundUML] UI error', error, info.componentStack);
    reportError('UI error', error, info.componentStack ?? undefined);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal">
        <h1>GroundUML hit an unexpected error</h1>
        <p>The interface could not be drawn. Reloading the window usually recovers.</p>
        <pre>{this.state.error.message}</pre>
        <button className="btn primary" onClick={() => window.location.reload()}>Reload Window</button>
      </div>
    );
  }
}
