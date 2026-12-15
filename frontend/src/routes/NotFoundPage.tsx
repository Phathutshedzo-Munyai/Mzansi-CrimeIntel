import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="login-page">
      <main className="login-card">
        <h1>There is no page at this address</h1>
        <p className="muted">It may have moved, or the link may be incomplete.</p>
        <Link className="btn btn-primary" to="/dashboard">Go to the overview</Link>
      </main>
    </div>
  );
}
