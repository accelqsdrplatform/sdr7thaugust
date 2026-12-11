import { Outlet, Navigate, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar'; import GlobalSearch from './GlobalSearch';
import { useAuth } from '../../context/AuthContext';
import { TeamScopeProvider, useTeamScope } from '../../context/TeamScopeContext';

function ViewAsBanner() {
const { viewingAs, exitViewAs } = useAuth();
if (!viewingAs) return null;
const name = viewingAs.profile?.full_name || viewingAs.email || 'this user';
const roleLabel = { owner: 'Owner', 'sub-admin': 'Sub-admin', admin: 'Admin' }[viewingAs.profile?.role] || '';

return (
<div style={{
display: 'flex', alignItems: 'center', justifyContent: 'space-between',
background: '#111', color: '#fff', padding: '8px 16px', fontSize: 13,
flexShrink: 0,
}}>
<span>
👁 Viewing as <strong>{name}</strong>{roleLabel ? ` (${roleLabel})` : ''} — you're seeing exactly what they see
</span>
<button
onClick={exitViewAs}
style={{ background: '#fff', color: '#111', border: 'none', borderRadius: 6,
padding: '5px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
>
Exit to my view
</button>
</div>
);
}

// Admin-only team dropdown. Hidden for everyone else.
function TeamScopeSwitcher() {
const { teamScope, setTeamScope, teams, isAdmin } = useTeamScope();
if (!isAdmin || teams.length === 0) return null;
return (
<div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 16px',
background: '#fff', borderBottom: '1px solid #e5e7eb', fontSize: 12, flexShrink: 0 }}>
<span style={{ color: '#6b7280' }}>Team:</span>
<select value={teamScope || ''} onChange={e => setTeamScope(e.target.value || null)}
style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #e0e0e0', fontSize: 12 }}>
<option value="">All teams</option>
{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
</select>
</div>
);
}

// Pages that belong to a team capability rather than to everyone. The nav
// already hides them, but the route has to be shut too — otherwise typing the
// URL lands on a page that isn't meant for that team. Admins keep access,
// since they manage every team.
const CAPABILITY_ROUTES = [
  { path: '/events', feature: 'events' },
];

export default function AppShell() {
  const { profile } = useAuth();
  const { pathname } = useLocation();

  const matches = (p) => p && p !== '/' && (pathname === p || pathname.startsWith(p + '/'));

  const hiddenNav = profile?.teamConfig?.nav?.hidden || [];
  if (hiddenNav.some(matches)) return <Navigate to="/" replace />;

  const features = profile?.teamConfig?.features || {};
  const blocked = profile?.role !== 'admin'
    && CAPABILITY_ROUTES.some(r => matches(r.path) && features[r.feature] !== true);
  if (blocked) return <Navigate to="/" replace />;

return (
<TeamScopeProvider>
<div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: '#f5f5f3' }}>
<Sidebar />
<main style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
<GlobalSearch /> <ViewAsBanner /> <TeamScopeSwitcher />
<div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
<Outlet />
</div>
</main>
</div>
</TeamScopeProvider>
);
}
