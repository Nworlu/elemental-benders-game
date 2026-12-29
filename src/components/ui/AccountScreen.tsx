"use client";

import { useState } from "react";
import { accountActions, authMessage, useAccount } from "@/game/account/account";
import { matchActions } from "@/game/match/matchStore";
import { useMyFighters } from "@/game/custom/customRegistry";

type Mode = "signIn" | "signUp" | "reset";

/** Sign in, create an account, or see who is signed in. */
export function AccountScreen() {
  const account = useAccount();
  const fighters = useMyFighters();
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#0b0d12] text-white">
      <div className="mx-auto flex min-h-full max-w-md flex-col gap-8 px-6 py-6">
        <header className="flex items-center justify-between">
          <button type="button" data-pad="back" onClick={() => matchActions.leaveAccount()} className="text-xs tracking-[0.3em] text-white/55 uppercase hover:text-white">
            ← Back
          </button>
          <h1 className="font-display text-2xl tracking-wide">Account</h1>
          <span className="w-16" />
        </header>

        {account.status === "off" && (
          <p className="text-sm leading-relaxed text-white/65">
            Accounts are not switched on in this build yet. Your fighters are kept in this browser until they are.
          </p>
        )}
        {account.status === "loading" && <p className="text-sm text-white/60">Checking…</p>}
        {account.status === "guest" && <SignInForm />}
        {account.status === "signed-in" && account.player && (
          <section className="flex flex-col gap-5">
            <div>
              <p className="text-[10px] tracking-[0.3em] text-[#e3c27a] uppercase">Signed in</p>
              <p className="mt-2 font-display text-3xl">{account.player.name}</p>
              {account.player.email && <p className="mt-1 text-sm text-white/55">{account.player.email}</p>}
            </div>
            <p className="text-sm text-white/65">
              {fighters.length} fighter{fighters.length === 1 ? "" : "s"} saved to your account. They follow you to any device you sign in on.
            </p>
            <button
              type="button"
              onClick={() => void accountActions.signOut()}
              className="self-start border border-white/20 px-5 py-2.5 text-xs tracking-[0.25em] uppercase hover:border-white/60"
            >
              Sign out
            </button>
          </section>
        )}
      </div>
    </div>
  );
}

function SignInForm() {
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>, done?: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (done) setNotice(done);
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "signIn") void run(() => accountActions.signIn(email, password));
    else if (mode === "signUp") void run(() => accountActions.signUp(email, password, name));
    else void run(() => accountActions.resetPassword(email), "If there is an account with that email, a link to reset the password is on its way.");
  };

  const field = "w-full rounded-sm border border-white/15 bg-white/5 px-3 py-2.5 text-sm outline-none placeholder:text-white/30 focus:border-[#e3c27a]";
  return (
    <section className="flex flex-col gap-5">
      <p className="text-sm leading-relaxed text-white/65">
        Sign in to keep your fighters (and, soon, your story progress) in your account and play them anywhere.
        Fighters you made as a guest come with you.
      </p>

      <div className="flex gap-1 border-b border-white/10">
        {(["signIn", "signUp"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => { setMode(m); setError(null); setNotice(null); }}
            className={`-mb-px border-b-2 px-3 py-2 text-xs tracking-[0.2em] uppercase ${mode === m ? "border-[#e3c27a] text-white" : "border-transparent text-white/50 hover:text-white"}`}
          >
            {m === "signIn" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => void run(() => accountActions.signInWithGoogle())}
        className="flex items-center justify-center gap-3 rounded-sm bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] transition hover:bg-white/90 disabled:opacity-60"
      >
        <GoogleG />
        Continue with Google
      </button>

      <div className="flex items-center gap-3 text-[10px] tracking-[0.3em] text-white/35 uppercase">
        <span className="h-px flex-1 bg-white/10" /> or with email <span className="h-px flex-1 bg-white/10" />
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        {mode === "signUp" && (
          <input className={field} placeholder="Name players will see" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="nickname" />
        )}
        <input className={field} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        {mode !== "reset" && (
          <input
            className={field}
            type="password"
            placeholder={mode === "signUp" ? "Password (6 characters or more)" : "Password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete={mode === "signUp" ? "new-password" : "current-password"}
          />
        )}
        {error && <p className="rounded-sm border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</p>}
        {notice && <p className="rounded-sm border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">{notice}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-1 border border-[#e3c27a] bg-[#e3c27a] px-6 py-3 font-display text-base tracking-widest text-[#14110a] transition hover:bg-[#f1d89a] disabled:opacity-60"
        >
          {busy ? "…" : mode === "signIn" ? "Sign in" : mode === "signUp" ? "Create account" : "Send reset link"}
        </button>
        <button
          type="button"
          onClick={() => { setMode(mode === "reset" ? "signIn" : "reset"); setError(null); setNotice(null); }}
          className="self-start text-xs text-white/50 hover:text-white"
        >
          {mode === "reset" ? "← Back to signing in" : "Forgot your password?"}
        </button>
      </form>
    </section>
  );
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.8 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
