import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseConfigured } from '@/lib/supabase';

interface AuthState {
  /** False when no Supabase project is configured: nobody can sign in. */
  configured: boolean;
  session: Session | null;
  user: User | null;
  role: 'user' | 'admin' | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<'user' | 'admin' | null>(null);
  const [sessionLoading, setSessionLoading] = useState(supabaseConfigured);
  const [roleLoading, setRoleLoading] = useState(false);

  useEffect(() => {
    if (!supabaseConfigured) return;
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .finally(() => setSessionLoading(false));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setRole(null);
      return;
    }
    let cancelled = false;
    setRoleLoading(true);
    supabase
      .from('profiles')
      .select('role')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        // Anything but an explicit admin row is an ordinary user.
        setRole((data?.role as 'user' | 'admin') ?? 'user');
        setRoleLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  const value: AuthState = {
    configured: supabaseConfigured,
    session,
    user: session?.user ?? null,
    role,
    loading: sessionLoading || roleLoading,
    signIn: async (email, password) => {
      if (!supabaseConfigured) return { error: 'Sign-in is not configured for this deployment.' };
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: error?.message ?? null };
    },
    signOut: async () => {
      if (supabaseConfigured) await supabase.auth.signOut();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider.');
  return ctx;
}
