import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  role: string | null;
  active: boolean;
}

interface AuthCtx {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  isLabAdmin: boolean;
  loading: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  user: null, session: null, profile: null, isLabAdmin: false, loading: true, signOut: async () => {},
});

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLabAdmin, setIsLabAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const authRevision = useRef(0);
  const activeUserId = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const initialRevision = authRevision.current;

    const fetchProfile = async (userId: string, revision: number) => {
      try {
        const { data: profileData } = await supabase
          .from("profiles")
          .select("*")
          .eq("user_id", userId)
          .single();
        const { data: roles } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", userId);

        if (!active || authRevision.current !== revision) return;
        setProfile(profileData as Profile | null);
        setIsLabAdmin((roles ?? []).some((role: { role: string }) => role.role === "lab_admin"));
      } catch {
        if (!active || authRevision.current !== revision) return;
        setProfile(null);
        setIsLabAdmin(false);
      } finally {
        if (active && authRevision.current === revision) setLoading(false);
      }
    };

    const applySession = (nextSession: Session | null, revision: number) => {
      const nextUserId = nextSession?.user.id ?? null;
      const identityChanged = activeUserId.current !== nextUserId;
      activeUserId.current = nextUserId;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      if (nextSession?.user) {
        if (identityChanged) setLoading(true);
        setTimeout(() => {
          if (active && authRevision.current === revision) {
            void fetchProfile(nextSession.user.id, revision);
          }
        }, 0);
      } else {
        setProfile(null);
        setIsLabAdmin(false);
        setLoading(false);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      const revision = ++authRevision.current;
      applySession(nextSession, revision);
    });

    void supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!active || authRevision.current !== initialRevision) return;
      const revision = ++authRevision.current;
      applySession(initialSession, revision);
    }).catch(() => {
      if (!active || authRevision.current !== initialRevision) return;
      activeUserId.current = null;
      setSession(null);
      setUser(null);
      setProfile(null);
      setIsLabAdmin(false);
      setLoading(false);
    });

    return () => {
      active = false;
      authRevision.current += 1;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  return (
    <Ctx.Provider value={{ user, session, profile, isLabAdmin, loading, signOut }}>
      {children}
    </Ctx.Provider>
  );
};

export const useAuth = () => useContext(Ctx);
