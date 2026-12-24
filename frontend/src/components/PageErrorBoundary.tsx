import { Component, type ErrorInfo, type ReactNode } from 'react';

export class PageErrorBoundary extends Component<
  { children: ReactNode; isAr: boolean },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page could not be displayed', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { isAr } = this.props;
    return (
      <main className="page-status" role="alert">
        <span className="page-status__mark" aria-hidden="true">
          M
        </span>
        <p className="eyebrow">MIRA INVITATIONS</p>
        <h1>{isAr ? 'لنحاول مرة أخرى' : 'Let’s try that again'}</h1>
        <p>
          {isAr
            ? 'تعذر عرض هذه الصفحة. أعد تحميلها للمتابعة.'
            : 'This page could not load. Refresh it to continue.'}
        </p>
        <button
          type="button"
          className="brand-btn brand-btn--primary brand-btn--md"
          onClick={() => window.location.reload()}
        >
          {isAr ? 'إعادة تحميل الصفحة' : 'Reload page'}
        </button>
        <a href="/">{isAr ? 'العودة للرئيسية' : 'Back to home'}</a>
      </main>
    );
  }
}
