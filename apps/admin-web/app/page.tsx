'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { API_BASE, saveSession } from '@/lib/api';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (sessionStorage.getItem('gls_access_token')) router.replace('/dashboard');
  }, [router]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Unable to sign in.');
      if (!['super_admin', 'admin', 'headteacher', 'exams_officer'].includes(payload.user.role)) {
        throw new Error('This account does not have administration access.');
      }
      saveSession(payload.token, payload.user);
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to connect to the school server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand-panel" aria-label="Green Leaf School">
        <div className="login-brand">
          <img src="/logo.svg" alt="Green Leaf School crest" />
          <span>GREEN LEAF SCHOOL</span>
        </div>
        <div className="login-brand-title">
          <p className="eyebrow light">ADMINISTRATION</p>
          <h1>School<br /><em>Management</em></h1>
        </div>
        <div className="login-brand-bottom"><span>GREEN LEAF SCHOOL</span></div>
        <div className="brand-orb orb-one" />
        <div className="brand-orb orb-two" />
      </section>

      <section className="login-form-panel">
        <div className="mobile-login-brand">
          <img src="/logo.svg" alt="Green Leaf School crest" />
          <span>GREEN LEAF SCHOOL</span>
        </div>
        <div className="login-form-wrap">
          <div className="form-welcome">
            <p className="eyebrow">SCHOOL ADMINISTRATION</p>
            <h2>Sign in</h2>
          </div>
          <form onSubmit={signIn} className="login-form">
            <label htmlFor="admin-email">Email address</label>
            <div className="input-with-icon">
              <Mail size={18} aria-hidden="true" />
              <input id="admin-email" type="email" autoComplete="username" value={email}
                onChange={e => setEmail(e.target.value)} placeholder="Email address" required />
            </div>
            <label htmlFor="admin-password">Password</label>
            <div className="input-with-icon">
              <LockKeyhole size={18} aria-hidden="true" />
              <input id="admin-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                value={password} onChange={e => setPassword(e.target.value)} placeholder="Password" required />
              <button type="button" className="icon-button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(v => !v)}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {error && <div className="notice error" role="alert">{error}</div>}
            <button className="btn btn-primary btn-wide" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
        <footer className="login-footer"><span>© {new Date().getFullYear()} Green Leaf School</span></footer>
      </section>
    </main>
  );
}
