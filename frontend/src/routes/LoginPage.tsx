import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Logo } from '@/components/layout/Logo';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';

export function LoginPage() {
  const { configured, session, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (session) {
    const redirectTo = (location.state as { from?: string } | null)?.from ?? '/dashboard';
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const { error } = await signIn(email.trim(), password);
    setSubmitting(false);
    if (error) setError(error);
  }

  return (
    <div className="login-page">
      <main className="login-card">
        <Link to="/" className="login-brand"><Logo /> Mzansi CrimeIntel</Link>
        <h1>Sign in</h1>
        <p className="muted">For authorised administrators. The analytical pages are open without an account.</p>
        {!configured ? (
          <Alert kind="info">Sign-in is not configured for this deployment.</Alert>
        ) : (
          <form onSubmit={handleSubmit} className="login-form">
            {error && <Alert kind="error">{error}</Alert>}
            <label className="field-label">
              Email
              <input className="field" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field-label">
              Password
              <input className="field" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <Button type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</Button>
          </form>
        )}
        <p className="small"><Link to="/dashboard">Continue to the overview</Link></p>
      </main>
    </div>
  );
}
