import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Suspense, lazy, Component, useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { supabase } from './lib/supabase';
import { TEAM_CODE, MAIN_APP_URL } from './lib/team';
import AppShell from './components/layout/AppShell';
import { Toaster } from 'sonner';
const SKIP_MFA = import.meta.env.VITE_APP_ENV === 'staging'; // staging only: test users have no TOTP factor

// Lazy-load every page — only downloaded when first visited
const Login        = lazy(() => import('./pages/Login'));
const Signup        = lazy(() => import('./pages/Signup'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword  = lazy(() => import('./pages/ResetPassword'));
const PendingApproval = lazy(() => import('./pages/PendingApproval'));
const MfaSetup      = lazy(() => import('./pages/MfaSetup'));
const MfaChallenge  = lazy(() => import('./pages/MfaChallenge'));
const Dashboard    = lazy(() => import('./pages/Dashboard'));
const Contacts     = lazy(() => import('./pages/Contacts'));
const FollowUps    = lazy(() => import('./pages/FollowUps'));
const Activity     = lazy(() => import('./pages/Activity'));
const Teams        = lazy(() => import('./pages/Teams'));
const Analytics    = lazy(() => import('./pages/Analytics'));
const Leaderboard  = lazy(() => import('./pages/Leaderboard'));
const Settings     = lazy(() => import('./pages/Settings'));
const TeamMembersPage = lazy(() => import('./pages/TeamMembersPage'));
const Templates    = lazy(() => import('./pages/Templates'));
const Reports      = lazy(() => import('./pages/Reports'));
const ContactDetail= lazy(() => import('./pages/ContactDetail'));
const Accounts     = lazy(() => import('./pages/Accounts'));
const AccountDetail= lazy(() => import('./pages/AccountDetail'));
const Lists        = lazy(() => import('./pages/Lists'));
const ApolloImport  = lazy(() => import('./pages/ApolloImport'));
const Responses    = lazy(() => import('./pages/Responses'));
const ProspectDiscovery = lazy(() => import('./pages/ProspectDiscovery'));
const Scorecard     = lazy(() => import('./pages/Scorecard'));
const ScorecardPicker = lazy(() => import('./pages/ScorecardPicker'));
const Mailboxes     = lazy(() => import('./pages/Mailboxes'));
const PortfolioOverview = lazy(() => import('./pages/PortfolioOverview'));
const KPI          = lazy(() => import('./pages/KPI'));
const DashboardAnalytics = lazy(() => import('./pages/DashboardAnalytics'));
const OwnerLeaderboard = lazy(() => import('./pages/OwnerLeaderboard'));
const AuthHandoff = lazy(() => import('./pages/AuthHandoff')); const Events = lazy(() => import('./pages/Events')); const AccountDevelopment = lazy(() => import('./pages/AccountDevelopment')); const EventDetail = lazy(() => import('./pages/EventDetail'));

const PageLoader = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh', color: '#aaa', fontSize: 14 }}>
    Loading…
  </div>
);

// Belt-and-braces alongside the vite:preloadError handler in main.jsx --
// catches any error thrown while rendering a lazy-loaded page (not just a
// failed chunk fetch) so navigation never goes silently blank. Offers a
// manual reload rather than looping, since this also catches real render
// errors that a reload wouldn't fix.
class RouteErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error) { console.error('Route render error:', error); }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', color: '#888', fontSize: 14, gap: 12 }}>
          <div>Something went wrong loading this page.</div>
          <button onClick={() => window.location.reload()} style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #ddd', background: '#fff', cursor: 'pointer', fontSize: 13 }}>
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function FullLoader() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#aaa', fontSize: 14 }}>
      Loading…
    </div>
  );
}

// Main build only: non-admin team members with their own team app are sent
// there after sign-in. The team app receives a single-use magic-link token.
function TeamHandoffGate({ children }) {
  const [state, setState] = useState('checking');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const { data, error } = await supabase.functions.invoke('team-handoff', {
          headers: { Authorization: `Bearer ${session?.access_token || ''}` },
        });
        if (cancelled) return;
        if (!error && data?.redirect) {
          setState('redirecting');
          window.location.replace(data.redirect);
        } else {
          setState('none');
        }
      } catch {
        if (!cancelled) setState('none');
      }
    })();
    return () => { cancelled = true; };
  }, []);
  if (state === 'none') return children;
  return <FullLoader />;
}

// Team builds: sign-in happens on the main site only.
function LoginRoute({ children }) {
  if (TEAM_CODE && MAIN_APP_URL) {
    window.location.replace(`${MAIN_APP_URL}/login`);
    return <FullLoader />;
  }
  return <PublicRoute>{children}</PublicRoute>;
}

// Main build: sign out of the main site, then show the login form. A full
// page load (not a client-side navigate) so no stale session state is left.
// Team apps send users here after they sign out of their own app, because
// the main site keeps its own session.
function LogoutRoute() {
  useEffect(() => {
    (async () => {
      try { await supabase.auth.signOut(); } catch {}
      window.location.replace('/login');
    })();
  }, []);
  return <FullLoader />;
}

function ProtectedRoute({ children }) {
  const { user, profile, loading, aalLoading, mfaEnrolled, mfaVerified } = useAuth();
  if (loading || (!SKIP_MFA && aalLoading)) return <FullLoader />;
  if (!user) {
    // Team app with no session (e.g. just signed out): also sign out of the
    // main site, which keeps its own session. One redirect, so nothing
    // overrides it and the user lands on the main login form.
    if (TEAM_CODE && MAIN_APP_URL) {
      window.location.replace(`${MAIN_APP_URL}/logout`);
      return <FullLoader />;
    }
    return <Navigate to="/login" replace />;
  }
  // A signed-up-but-not-yet-approved user has an org_hierarchy row with
  // approved: false — block them from the app until an admin approves.
  if (profile && profile.approved === false) return <Navigate to="/pending-approval" replace />;
  // MFA is mandatory for every user. No verified TOTP factor yet — force
  // enrollment. A verified factor exists but this session hasn't passed the
  // challenge yet — force verification. Only then can the app shell render.
  // Staging only (VITE_APP_ENV=staging): skip the MFA gate so test users can log in.
  // Production builds leave VITE_APP_ENV unset, so MFA stays mandatory there.
  if (import.meta.env.VITE_APP_ENV !== 'staging') {
    if (!SKIP_MFA && !mfaEnrolled) return <Navigate to="/mfa-setup" replace />;
    if (!SKIP_MFA && !mfaVerified) return <Navigate to="/mfa-challenge" replace />;
  }
  if (!TEAM_CODE && profile && profile.role !== 'admin' && profile.teamAppUrl) {
    return <TeamHandoffGate>{children}</TeamHandoffGate>;
  }
  return children;
}

// Used for the MFA setup/challenge pages themselves: requires a logged-in,
// approved user, but deliberately does NOT run the MFA checks above —
// otherwise an unenrolled/unverified user could never reach those pages.
function AuthOnlyRoute({ children }) {
  const { user, profile, loading } = useAuth();
  if (loading) return <FullLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (profile && profile.approved === false) return <Navigate to="/pending-approval" replace />;
  return children;
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  // Signed-in users land on Portfolio Overview first.
  if (user) return <Navigate to="/portfolio" replace />;
  return children;
}

export default function App() {
  return (
    <>
      <Toaster richColors position="top-right" />
      <AuthProvider>
      <BrowserRouter>
        <RouteErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/login" element={<LoginRoute><Login /></LoginRoute>} />
            <Route path="/logout" element={<LogoutRoute />} />
            <Route path="/auth/handoff" element={<AuthHandoff />} />
            <Route path="/signup" element={<PublicRoute><Signup /></PublicRoute>} />
            <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/pending-approval" element={<PendingApproval />} />
            <Route path="/mfa-setup" element={<AuthOnlyRoute><MfaSetup /></AuthOnlyRoute>} />
            <Route path="/mfa-challenge" element={<AuthOnlyRoute><MfaChallenge /></AuthOnlyRoute>} />
            <Route path="/" element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
              <Route index element={<Dashboard />} />
              <Route path="contacts" element={<Contacts />} />
              <Route path="contacts/:id" element={<ContactDetail />} />
              <Route path="accounts" element={<Accounts />} />
              <Route path="accounts/:id" element={<AccountDetail />} />
              <Route path="followups" element={<FollowUps />} />
              <Route path="activity" element={<Activity />} />
              <Route path="teams" element={<Teams />} />
              <Route path="analytics" element={<Analytics />} />
              <Route path="leaderboard" element={<Leaderboard />} />
              <Route path="settings" element={<Settings />} />
              <Route path="users" element={<TeamMembersPage />} />
              <Route path="templates" element={<Templates />} />
              <Route path="reports" element={<Reports />} />
              <Route path="lists" element={<Lists />} />
              <Route path="apollo-import" element={<ApolloImport />} />
              <Route path="responses" element={<Responses />} />
              <Route path="prospect-discovery" element={<ProspectDiscovery />} />
              <Route path="scorecard" element={<ScorecardPicker />} />
              <Route path="scorecard/:userId" element={<Scorecard />} />
              <Route path="mailboxes" element={<Mailboxes />} />
              <Route path="portfolio" element={<PortfolioOverview />} />
              <Route path="kpi" element={<KPI />} />
              <Route path="dashboard-analytics" element={<DashboardAnalytics />} />
              <Route path="owner-leaderboard" element={<OwnerLeaderboard />} /> <Route path="account-development" element={<AccountDevelopment />} /> <Route path="events" element={<Events />} /> <Route path="events/:id" element={<EventDetail />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </RouteErrorBoundary>
      </BrowserRouter>
      </AuthProvider>
    </>
  );
}
