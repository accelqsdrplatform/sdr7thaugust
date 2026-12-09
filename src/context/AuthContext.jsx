import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { getUserRole } from '../lib/auth';
import { TEAM_CODE } from '../lib/team';

const AuthContext = createContext(null);
const VIEW_AS_KEY = 'accelq_view_as';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null); // { role, full_name, region, id, reports_to }
  const [loading, setLoading] = useState(true);
  // Set when a user signs in to a team app that isn't their team.
  const [teamBlocked, setTeamBlocked] = useState(null);

  // Team lock: on a team build (VITE_TEAM_CODE set), owners and sub-admins
  // from other teams are signed out. Admins pass through.
  const applyProfile = useCallback(async (p) => {
    if (TEAM_CODE && p && p.role !== 'admin' && p.teamCode !== TEAM_CODE) {
      setTeamBlocked(`This app is for the ${TEAM_CODE} team. Sign in with your team's app instead.`);
      setProfile(null);
      await supabase.auth.signOut();
      return;
    }
    setTeamBlocked(null);
    setProfile(p);
  }, []);

  // Multi-factor auth assurance level, from Supabase Auth's own MFA API.
  // nextLevel === 'aal1' means this user has no verified TOTP factor yet
  // (must enroll). currentLevel !== nextLevel means a factor exists but
  // this particular session hasn't passed the TOTP challenge yet (must
  // verify). Both are recomputed after getSession(), after every auth
  // state change, and manually via refreshAal() once enrollment/challenge
  // succeeds.
  const [aal, setAal] = useState(null);
  const [aalLoading, setAalLoading] = useState(true);

  // viewingAs: { id, email, profile } for the user an admin is currently
  // "viewing as". Only ever set when the real, logged-in user is an admin.
  const [viewingAs, setViewingAs] = useState(() => {
    try {
      const raw = sessionStorage.getItem(VIEW_AS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });

  // Returns the freshly-computed { currentLevel, nextLevel } (or null on
  // error) in addition to updating state — callers that need to act on the
  // result immediately after an enroll/verify (rather than waiting for a
  // re-render to pick up the new context value) can await this directly.
  const refreshAal = useCallback(async () => {
    setAalLoading(true);
    try {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!error && data) {
        const next = { currentLevel: data.currentLevel, nextLevel: data.nextLevel };
        setAal(next);
        return next;
      }
      setAal(null);
      return null;
    } catch {
      setAal(null);
      return null;
    } finally {
      setAalLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data }) => {
        const session = data?.session ?? null;
        if (session?.user) {
          setUser(session.user);
          getUserRole(session.user.id).then(applyProfile).catch(() => {});
          refreshAal();
        } else {
          setAalLoading(false);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        setUser(session.user);
        try {
          const p = await getUserRole(session.user.id);
          await applyProfile(p);
        } catch {}
        refreshAal();
      } else {
        setUser(null);
        setProfile(null);
        setAal(null);
        setViewingAs(null);
        try { sessionStorage.removeItem(VIEW_AS_KEY); } catch {}
      }
    });

    return () => subscription.unsubscribe();
  }, [refreshAal, applyProfile]);

  // Once we know the real profile, drop any stale "view as" state that
  // shouldn't exist (e.g. the real user is no longer an admin).
  useEffect(() => {
    if (!loading && profile && profile.role !== 'admin' && viewingAs) {
      setViewingAs(null);
      try { sessionStorage.removeItem(VIEW_AS_KEY); } catch {}
    }
  }, [loading, profile]); // eslint-disable-line react-hooks/exhaustive-deps

  // Admin-only: start viewing the platform as another user. Fetches that
  // user's real profile (role, region, reports_to, subAdminTier) so every
  // page — Dashboard, Sidebar, Contacts, FollowUps, Activity, etc. — renders
  // exactly as it would for them, since they all key off useAuth()'s user/profile.
  async function viewAsUser(targetId, targetEmail) {
    if (!profile || profile.role !== 'admin') return { error: 'Only admins can do this' };
    const targetProfile = await getUserRole(targetId);
    if (!targetProfile) return { error: 'Could not load that user\u2019s profile' };
    const next = { id: targetId, email: targetEmail, profile: targetProfile };
    setViewingAs(next);
    try { sessionStorage.setItem(VIEW_AS_KEY, JSON.stringify(next)); } catch {}
    return { ok: true };
  }

  function exitViewAs() {
    setViewingAs(null);
    try { sessionStorage.removeItem(VIEW_AS_KEY); } catch {}
  }

  // Everything the rest of the app reads (user, profile) reflects whoever is
  // being "viewed as", if anyone — so existing pages that filter data by
  // user.id / profile.role need no changes to support view-as. realUser /
  // realProfile always stay the actual logged-in admin's identity.
  const effectiveUser = viewingAs ? { ...user, id: viewingAs.id, email: viewingAs.email } : user;
  const effectiveProfile = viewingAs ? viewingAs.profile : profile;

  // MFA is enforced against the real logged-in session, never the "view as"
  // target — view-as is a read-only admin preview, not a session swap.
  const mfaEnrolled = !!aal && aal.nextLevel === 'aal2';
  const mfaVerified = !!aal && aal.currentLevel === aal.nextLevel;

  return (
    <AuthContext.Provider value={{
      user: effectiveUser,
      profile: effectiveProfile,
      loading,
      teamBlocked,
      realUser: user,
      realProfile: profile,
      viewingAs,
      viewAsUser,
      exitViewAs,
      aal,
      aalLoading,
      mfaEnrolled,
      mfaVerified,
      refreshAal,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
