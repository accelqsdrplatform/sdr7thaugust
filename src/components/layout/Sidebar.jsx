import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { signOut } from '../../lib/auth';
import { TEAM_CODE, MAIN_APP_URL } from '../../lib/team';

// Nav sets re-keyed onto the current org_hierarchy roles (owner/sub-admin/admin).
// A sub-admin's set depends on their computed tier: 'team' (manages other
// sub-admins, like the old "manager") vs 'direct' (manages owners directly,
// like the old "poc"). Routes here must match the actual paths registered in
// App.jsx — there is no /discover or /hqs route (that's /prospect-discovery,
// and HQ Management was removed from the platform entirely).
const navByRole = {
  owner: [
    { to: '/', icon: '⊞', label: 'Dashboard', end: true },
    { to: '/portfolio', icon: '🌍', label: 'Portfolio' },
    { to: '/accounts', icon: '🏢', label: 'Accounts' },
    { to: '/contacts', icon: '👥', label: 'Contacts' },
    { to: '/followups', icon: '🕐', label: 'Follow-ups' },
    { to: '/prospect-discovery', icon: '🔍', label: 'Account Discovery' },
    { to: '/lists', icon: '📋', label: 'Lists' },
    { to: '/apollo-import', icon: '🚀', label: 'Apollo Import' },
    { to: '/templates', icon: '🧩', label: 'Templates' },
        { to: '/mailboxes', icon: '📬', label: 'Mailboxes' },
{ to: '/settings', icon: '⚙️', label: 'Settings' },
  ],
  'sub-admin-direct': [
    { to: '/', icon: '⊞', label: 'Dashboard', end: true },
    { to: '/portfolio', icon: '🌍', label: 'Portfolio' },
    { to: '/accounts', icon: '🏢', label: 'Accounts' },
    { to: '/contacts', icon: '👥', label: 'Contacts' },
    { to: '/followups', icon: '🕐', label: 'Follow-ups' },
    { to: '/scorecard', icon: '📊', label: 'Scorecards' },
    { to: '/teams', icon: '👥', label: 'My team' },
    { to: '/users', icon: '🧑‍💼', label: 'Team Members' },
    { to: '/prospect-discovery', icon: '🔍', label: 'Account Discovery' },
    { to: '/lists', icon: '📋', label: 'Lists' },
    { to: '/apollo-import', icon: '🚀', label: 'Apollo Import' },
    { to: '/templates', icon: '🧩', label: 'Templates' },
    { to: '/activity', icon: '📡', label: 'Activity feed' },
    { to: '/reports', icon: '📈', label: 'Reports' },
        { to: '/mailboxes', icon: '📬', label: 'Mailboxes' },
{ to: '/settings', icon: '⚙️', label: 'Settings' },
  ],
  'sub-admin-team': [
    { to: '/', icon: '⊞', label: 'Dashboard', end: true },
    { to: '/portfolio', icon: '🌍', label: 'Portfolio' },
    { to: '/accounts', icon: '🏢', label: 'Accounts' },
    { to: '/contacts', icon: '👥', label: 'Contacts' },
    { to: '/followups', icon: '🕐', label: 'Follow-ups' },
    { to: '/scorecard', icon: '📊', label: 'Scorecards' },
    { to: '/prospect-discovery', icon: '🔍', label: 'Account Discovery' },
    { to: '/apollo-import', icon: '🚀', label: 'Apollo Import' },
    { to: '/templates', icon: '🧩', label: 'Templates' },
    { to: '/users', icon: '🧑‍💼', label: 'Team Members' },
    { to: '/analytics', icon: '📈', label: 'Analytics' },
        { to: '/mailboxes', icon: '📬', label: 'Mailboxes' },
{ to: '/settings', icon: '⚙️', label: 'Settings' },
  ],
  admin: [
    { to: '/', icon: '⊞', label: 'Dashboard', end: true },
    { to: '/portfolio', icon: '🌍', label: 'Portfolio' },
    { to: '/accounts', icon: '🏢', label: 'Accounts' },
    { to: '/contacts', icon: '👥', label: 'Contacts' },
    { to: '/followups', icon: '🕐', label: 'Follow-ups' },
    { to: '/prospect-discovery', icon: '🔍', label: 'Account Discovery' },
    { to: '/apollo-import', icon: '🚀', label: 'Apollo Import' },
    { to: '/scorecard', icon: '📊', label: 'Scorecards' },
    { to: '/users', icon: '🧑‍💼', label: 'Team Members' },
    { to: '/reports', icon: '📄', label: 'Reports' },
    { to: '/analytics', icon: '📈', label: 'Analytics' },
    { to: '/leaderboard', icon: '🏆', label: 'Leaderboard' },
    { to: '/owner-leaderboard', icon: '🏅', label: 'Owner leaderboard' },
    { to: '/templates', icon: '🧩', label: 'Templates' },
        { to: '/mailboxes', icon: '📬', label: 'Mailboxes' },
{ to: '/settings', icon: '⚙️', label: 'Settings' },
  ],
};

const roleMeta = {
  owner:      { color: '#059669', label: 'Owner' },
  'sub-admin':{ color: '#d97706', label: 'Sub-admin' },
  admin:      { color: '#7c3aed', label: 'Admin' },
};

const EXTRA_NAV = {
  '/events': { to: '/events', icon: '🎪', label: 'Events' },
  '/account-development': { to: '/account-development', icon: '🏢', label: 'Account Development' },
}; function navKeyFor(profile) {
  const role = profile?.role || 'owner';
  if (role === 'sub-admin') {
    return profile?.subAdminTier === 'team' ? 'sub-admin-team' : 'sub-admin-direct';
  }
  if (role === 'admin') return 'admin';
  return 'owner';
}

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar_collapsed') === 'true');
  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  };

  // Sign-out: one click. Disable the button while the request runs. On a team
  // app, also sign out of the main site (separate session) via its /logout
  // page; otherwise go straight to /login.
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      if (TEAM_CODE && MAIN_APP_URL) {
        window.location.replace(`${MAIN_APP_URL}/logout`);
      } else {
        navigate('/login', { replace: true });
      }
    }
  }

  const { profile, user } = useAuth();
  const displayName = profile?.full_name || user?.email?.split('@')[0] || '—';
  const role = profile?.role || 'owner';
  const baseNav = (navByRole[navKeyFor(profile)] || navByRole.owner).concat((profile?.teamConfig?.nav?.extra || []).map(p => EXTRA_NAV[p]).filter(Boolean));
  // Portfolio is pinned to the top; Campaigns sits right after Dashboard.
  const portfolioItems = baseNav.filter(item => item.to === '/portfolio');
  const otherItems = baseNav.filter(item => item.to !== '/portfolio');
  const campaignsItem = { to: '/dashboard-analytics', icon: '📊', label: 'Campaigns' };
  const nav = [...portfolioItems, otherItems[0], campaignsItem, ...otherItems.slice(1)];
  const navCfg = profile?.teamConfig?.nav || {}; const hiddenNav = new Set(navCfg.hidden || []); const navOrder = Array.isArray(navCfg.order) ? navCfg.order : null; const rank = (p) => { const i = navOrder.indexOf(p); return i < 0 ? 999 : i; }; let visibleNav = nav.filter(item => item && !hiddenNav.has(item.to)); if (navOrder) visibleNav = [...visibleNav].sort((a, b) => rank(a.to) - rank(b.to)); const meta = roleMeta[role] || roleMeta.owner;

  const linkStyle = (isActive) => ({
    display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
    borderRadius: 8, textDecoration: 'none', fontSize: 13,
    color: isActive ? '#111' : '#555',
    background: isActive ? '#f0f0ee' : 'transparent',
    fontWeight: isActive ? 500 : 400,
    transition: 'background 0.1s',
  });

  return (
    <div style={{ width: collapsed ? 64 : 200, transition: 'width 0.15s', background: '#fafaf8', borderRight: '0.5px solid #e8e8e4', display: 'flex', flexDirection: 'column', height: '100vh', flexShrink: 0 }}>
      {/* Logo */}
      <div style={{ padding: '16px 16px 14px', borderBottom: '0.5px solid #e8e8e4' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <div style={{ width: 30, height: 30, background: '#e8f0fe', borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            </div>
            {!collapsed && (
              <div style={{ overflow: 'hidden' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#111', lineHeight: 1.2, whiteSpace: 'nowrap' }}>ACCELQ</div>
                <div style={{ fontSize: 10, color: '#999', whiteSpace: 'nowrap' }}>Outreach Platform</div>
              </div>
            )}
          </div>
          <button onClick={toggleCollapsed} title={collapsed ? 'Expand sidebar (pinned open)' : 'Collapse sidebar'}
            style={{ width: 22, height: 22, flexShrink: 0, border: '1px solid #e0e0e0', background: '#fff', borderRadius: 6, cursor: 'pointer', fontSize: 11, color: '#888', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
            {collapsed ? '»' : '«'}
          </button>
        </div>
      </div>

      {/* Role badge */}
      {collapsed ? (
        <div style={{ padding: '10px 0', borderBottom: '0.5px solid #e8e8e4', display: 'flex', justifyContent: 'center' }} title={displayName + ' — ' + meta.label}>
          <div style={{ width: 26, height: 26, borderRadius: '50%', background: meta.color + '20', color: meta.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>
            {displayName.charAt(0).toUpperCase()}
          </div>
        </div>
      ) : (
        <div style={{ padding: '10px 16px', borderBottom: '0.5px solid #e8e8e4' }}>
          <div style={{ fontSize: 11, color: '#999', marginBottom: 4 }}>Signed in as</div>
          <div style={{ fontSize: 13, fontWeight: 500, color: '#111' }}>{displayName}</div>
          <span style={{ display: 'inline-block', marginTop: 4, fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 20, background: meta.color + '20', color: meta.color }}>
            {meta.label}
          </span>
        </div>
      )}

      {/* Nav */}
      <nav style={{ flex: 1, padding: '10px 8px', overflowY: 'auto' }}>
        {!collapsed && <div style={{ fontSize: 10, color: '#bbb', padding: '6px 8px 4px', letterSpacing: '0.5px' }}>MENU</div>}
        {visibleNav.map(item => (
          <NavLink key={item.to} to={item.to} end={item.end} title={collapsed ? item.label : undefined}
            style={({ isActive }) => ({ ...linkStyle(isActive), justifyContent: collapsed ? 'center' : 'flex-start' })}>
            <span style={{ fontSize: 14 }}>{item.icon}</span>
            {!collapsed && item.label}
          </NavLink>
        ))}
      </nav>

      {/* Sign out */}
      <div style={{ padding: '12px 8px', borderTop: '0.5px solid #e8e8e4' }}>
        <button
          onClick={handleSignOut}
          disabled={signingOut}
          title={collapsed ? 'Sign out' : undefined}
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'flex-start', gap: 10, padding: '8px 12px', borderRadius: 8, border: 'none', background: 'transparent', color: '#888', fontSize: 13, cursor: signingOut ? 'default' : 'pointer', opacity: signingOut ? 0.6 : 1 }}
        >
          <span>↩</span> {!collapsed && (signingOut ? 'Signing out…' : 'Sign out')}
        </button>
      </div>
    </div>
  );
}
