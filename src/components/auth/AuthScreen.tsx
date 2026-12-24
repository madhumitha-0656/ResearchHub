import React, { useEffect, useState } from 'react';
import { BookOpen, AlertCircle, CheckCircle2, Compass, Users, Mail, Library } from 'lucide-react';
import {
  registerWithEmail,
  sendResetEmail,
  signInWithEmail,
  signInWithGoogle,
} from '../../lib/firebase.ts';
import type { InvitationPreview } from '../../types/research.ts';
import { inputClass, labelClass, primaryBtnClass, secondaryBtnClass } from '../ui/Primitives.tsx';

const HERO_IMAGE = '/src/assets/images/campus_library_editorial_1797946067242.jpg';

export function AuthScreen({
  invitePreview,
  onOpenPublicDiscovery,
  onOpenPublicLibrary,
  onOpenPublicResearchers,
}: {
  invitePreview?: InvitationPreview | null;
  onOpenPublicDiscovery?: () => void;
  onOpenPublicLibrary?: () => void;
  onOpenPublicResearchers?: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(invitePreview ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (invitePreview && invitePreview.status === 'Pending' && !invitePreview.expired) {
      setMode('register');
    }
  }, [invitePreview]);

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setError(formatAuthError(message));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Please enter your institutional email address.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendResetEmail(email.trim());
        setInfo('Password reset instructions have been sent if this account exists.');
      } else if (mode === 'register') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        await registerWithEmail(email.trim(), password);
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Authentication failed.';
      setError(formatAuthError(message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] grid grid-cols-1 lg:grid-cols-12">
      {/* Left: Clean institutional photography panel */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between bg-[#202A36] overflow-hidden">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE}
            alt="Modern university research library and reading hall"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-t from-[#161F2A]/90 via-[#161F2A]/50 to-[#161F2A]/35" />

        <div className="relative z-10 p-10 flex items-center gap-2.5 text-white">
          <div className="w-8 h-8 rounded-md bg-white/15 border border-white/25 flex items-center justify-center">
            <BookOpen className="w-4 h-4 text-white" />
          </div>
          <span className="text-[17px] font-semibold tracking-tight whitespace-nowrap">
            ResearchHub
          </span>
        </div>

        <div className="relative z-10 p-10 max-w-xl text-white">
          <p className="text-[12px] font-medium tracking-wide text-white/75 mb-3">
            Academic Research Management Portal
          </p>
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-white">
            Structured workflows for projects, peer review, and institutional publishing.
          </h1>
          <p className="mt-4 text-[14.5px] leading-relaxed text-white/80">
            Coordinate collaborative research teams, track manuscript revisions, archive versioned datasets, and maintain verifiable scholarly records from one calm workspace.
          </p>
          <div className="mt-8 pt-6 border-t border-white/20 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-white/75">
            <span>Researcher Workspace</span>
            <span aria-hidden="true">·</span>
            <span>PostgreSQL Record Persistence</span>
            <span aria-hidden="true">·</span>
            <span>Role-Enforced Submission Workflow</span>
          </div>
        </div>
      </div>

      {/* Right: Authentication panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-14 bg-white border-l border-[#E7E9ED]">
        <div className="w-full max-w-sm mx-auto">
          <div className="flex items-center gap-2.5 mb-8 lg:hidden">
            <div className="w-8 h-8 rounded-md bg-[#334E70] flex items-center justify-center">
              <BookOpen className="w-4 h-4 text-white" />
            </div>
            <span className="text-[17px] font-semibold text-[#202A36] tracking-tight">
              ResearchHub
            </span>
          </div>

          <h2 className="text-[22px] font-semibold text-[#202A36] tracking-tight">
            {mode === 'login'
              ? 'Sign in to ResearchHub'
              : mode === 'register'
              ? 'Create researcher account'
              : 'Reset your password'}
          </h2>
          <p className="mt-1.5 text-[13.5px] text-[#5B6472] leading-relaxed">
            {mode === 'login'
              ? 'Access your projects, manuscripts, reviewer feedback, and datasets.'
              : mode === 'register'
              ? 'Register with your academic email address to initialize your workspace.'
              : 'Enter your email address to receive a password recovery link.'}
          </p>

          {invitePreview ? (
            <div className="mt-5 p-3.5 rounded-md border border-[#CBD5E1] bg-[#EEF2F7] text-[12.5px] text-[#202A36] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#334E70]">
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span>Collaboration Invitation</span>
              </div>
              <p className="leading-relaxed text-[#334155]">
                <span className="font-medium">{invitePreview.senderName}</span>
                {invitePreview.senderInstitution ? ` (${invitePreview.senderInstitution})` : ''} invited{' '}
                {invitePreview.recipientName || 'you'} to join{' '}
                <span className="font-medium">{invitePreview.projectTitle}</span> as{' '}
                <span className="font-medium">{invitePreview.proposedRole}</span>.
              </p>
              {invitePreview.expired ? (
                <p className="text-[#993838]">This invitation link has expired. Request a new invitation from the project lead.</p>
              ) : invitePreview.status !== 'Pending' ? (
                <p className="text-[#5B6472]">This invitation has already been {invitePreview.status.toLowerCase()}.</p>
              ) : (
                <p className="text-[#5B6472]">
                  Sign in or register using your invited email ({invitePreview.recipientEmail}) to accept.
                </p>
              )}
            </div>
          ) : null}

          {error ? (
            <div className="mt-5 flex items-start gap-2.5 px-3.5 py-3 rounded-md border border-[#E6C7C7] bg-[#FAF0F0] text-[13px] text-[#993838]">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {info ? (
            <div className="mt-5 flex items-start gap-2.5 px-3.5 py-3 rounded-md border border-[#C6DFD2] bg-[#EEF6F2] text-[13px] text-[#2E6F52]">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{info}</span>
            </div>
          ) : null}

          {mode !== 'reset' ? (
            <div className="mt-6">
              <button
                type="button"
                onClick={handleGoogle}
                disabled={busy}
                className={`${secondaryBtnClass} w-full py-2.5 font-medium`}
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="my-5 flex items-center gap-3 text-[12px] text-[#737B87]">
                <div className="h-px flex-1 bg-[#E7E9ED]" />
                <span>or email credentials</span>
                <div className="h-px flex-1 bg-[#E7E9ED]" />
              </div>
            </div>
          ) : null}

          <form onSubmit={handleEmailSubmit} className="space-y-4 mt-4">
            <div>
              <label htmlFor="auth-email" className={labelClass}>
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="researcher@university.edu"
                className={inputClass}
              />
            </div>

            {mode !== 'reset' ? (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="text-[12.5px] font-medium text-[#202A36]">
                    Password
                  </label>
                  {mode === 'login' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError('');
                        setInfo('');
                      }}
                      className="text-[12px] text-[#334E70] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  ) : null}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className={inputClass}
                />
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className={`${primaryBtnClass} w-full py-2.5`}
            >
              {busy
                ? 'Please wait…'
                : mode === 'login'
                ? 'Sign in'
                : mode === 'register'
                ? 'Create account'
                : 'Send recovery email'}
            </button>
          </form>

          <div className="mt-6 text-[13px] text-[#5B6472] text-center">
            {mode === 'login' ? (
              <>
                New to ResearchHub?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                    setInfo('');
                  }}
                  className="text-[#334E70] font-medium hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfo('');
                }}
                className="text-[#334E70] font-medium hover:underline cursor-pointer"
              >
                Return to sign in
              </button>
            )}
          </div>
          {onOpenPublicDiscovery || onOpenPublicLibrary || onOpenPublicResearchers ? (
            <div className="mt-6 pt-5 border-t border-[#E7E9ED] text-center space-y-2.5">
              <p className="text-[12px] text-[#737B87]">
                Publicly discoverable without signing in
              </p>
              {onOpenPublicLibrary ? (
                <button
                  type="button"
                  onClick={onOpenPublicLibrary}
                  className={`${secondaryBtnClass} w-full`}
                >
                  <Library className="w-4 h-4 text-[#334E70]" />
                  <span>Explore External Research Library</span>
                </button>
              ) : null}
              {onOpenPublicDiscovery ? (
                <button
                  type="button"
                  onClick={onOpenPublicDiscovery}
                  className={`${secondaryBtnClass} w-full`}
                >
                  <Compass className="w-4 h-4 text-[#334E70]" />
                  <span>Explore Open Dataset Discovery</span>
                </button>
              ) : null}
              {onOpenPublicResearchers ? (
                <button
                  type="button"
                  onClick={onOpenPublicResearchers}
                  className={`${secondaryBtnClass} w-full`}
                >
                  <Users className="w-4 h-4 text-[#4B8B83]" />
                  <span>Browse Public Researchers</span>
                </button>
              ) : null}
            </div>
          ) : null}

          <p className="mt-6 text-[11.5px] text-[#737B87] text-center leading-relaxed">
            New accounts start clean with one clearly labeled demonstration project — no fake researcher profiles, papers, PDFs, or uploaded datasets. Private workspace sections always require authentication.
          </p>
        </div>
      </div>
    </div>
  );
}

function formatAuthError(raw: string): string {
  if (raw.includes('popup-closed-by-user')) return 'Sign-in window was closed before completing.';
  if (raw.includes('operation-not-allowed')) {
    return 'Email/password sign-in is not enabled for this project yet. Please use Continue with Google.';
  }
  if (raw.includes('invalid-credential') || raw.includes('wrong-password')) {
    return 'Invalid email or password. Please try again.';
  }
  if (raw.includes('email-already-in-use')) {
    return 'An account already exists with this email address.';
  }
  return raw;
}
