import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

// Admin-only team filter. teamScope = null means "All teams".
// Non-admins always get null (their data is already scoped by RLS).
const TeamScopeContext = createContext({ teamScope: null, setTeamScope: () => {}, teams: [], isAdmin: false });

export function TeamScopeProvider({ children }) {
const { profile } = useAuth();
const isAdmin = profile?.role === 'admin';
const [teamScope, setTeamScope] = useState(null);
const [teams, setTeams] = useState([]);

useEffect(() => {
if (!isAdmin) { setTeamScope(null); setTeams([]); return; }
supabase.from('teams').select('id, code, name').order('name')
.then(({ data }) => setTeams(data || []));
}, [isAdmin]);

return (
<TeamScopeContext.Provider value={{ teamScope: isAdmin ? teamScope : null, setTeamScope, teams, isAdmin }}>
{children}
</TeamScopeContext.Provider>
);
}

export const useTeamScope = () => useContext(TeamScopeContext);
