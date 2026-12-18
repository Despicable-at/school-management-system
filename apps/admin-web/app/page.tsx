'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Leaf, LockKeyhole, Mail } from 'lucide-react';
import { API_BASE, saveSession } from '@/lib/api';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [showPassword,setShowPassword] = useState(false);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');

  useEffect(()=>{
    if (sessionStorage.getItem('gls_access_token')) router.replace('/dashboard');
  },[router]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError('');
    try {
      const response = await fetch(`${API_BASE}/auth/login`,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password}),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Unable to sign in.');
      if (!['super_admin','admin','headteacher','exams_officer'].includes(payload.user.role)) throw new Error('This account does not have administration access.');
      saveSession(payload.token,payload.user); router.replace('/dashboard');
    } catch(e) { setError(e instanceof Error ? e.message : 'Unable to connect to the school server.'); }
    finally { setLoading(false); }
  }

  return <main className="login-page">
    <section className="login-brand-panel">
      <div className="login-brand"><img src="/logo.svg" alt="Green Leaf School crest"/><span>GREEN LEAF SCHOOL</span></div>
      <div className="brand-message"><p className="eyebrow light">FAITH AND DETERMINATION</p><h1>Every learner.<br/><em>Every possibility.</em></h1><p>A connected school office for student records, academic progress and the people who help every child grow.</p></div>
      <div className="brand-bottom"><span>ATIMATIM · EDWENASE</span><span>EST. 2006</span></div>
      <div className="brand-orb orb-one"/><div className="brand-orb orb-two"/>
    </section>
    <section className="login-form-panel">
      <div className="mobile-login-brand"><img src="/logo.svg" alt=""/><span>GREEN LEAF SCHOOL</span></div>
      <div className="login-form-wrap">
        <div className="form-welcome"><span className="welcome-icon"><Leaf size={18}/></span><p className="eyebrow">SCHOOL ADMINISTRATION</p><h2>Welcome back.</h2><p>Sign in with your school account to continue.</p></div>
        <form onSubmit={signIn} className="login-form">
          <label>Email address</label><div className="input-with-icon"><Mail size={18}/><input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@greenleafschool.edu.gh" required/></div>
          <label>Password</label><div className="input-with-icon"><LockKeyhole size={18}/><input type={showPassword?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" required/><button type="button" className="icon-button" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
          {error && <div className="notice error" role="alert">{error}</div>}
          <button className="btn btn-primary btn-wide" disabled={loading}>{loading?'Signing in…':'Sign in to portal'} <ArrowRight size={17}/></button>
        </form>
        <p className="login-support">Having trouble accessing your account? Contact the school administrator.</p>
      </div>
      <footer className="login-footer"><span>© {new Date().getFullYear()} Green Leaf School</span><span>Secure school access</span></footer>
    </section>
  </main>;
}
