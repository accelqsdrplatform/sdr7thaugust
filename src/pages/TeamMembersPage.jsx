import { useEffect, useState } from 'react';
import UsersAdmin from './UsersAdmin';
import { TerritoriesAdmin } from './Teams';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

// Team Members page. Admins also get the Territories assignment here
// (state/country -> SDR), so they don't have to go to a separate menu item.
export default function TeamMembersPage() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [hierarchy, setHierarchy] = useState([]);

  useEffect(() => {
    if (!isAdmin) return;
    supabase.from('org_hierarchy').select('*')
      .then(({ data }) => setHierarchy(data || []));
  }, [isAdmin]);

  return (
    <div>
      <UsersAdmin />
      {isAdmin && (
        <div style={{ padding: '0 32px 40px', maxWidth: 900 }}>
          <div style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111', margin: 0 }}>Territories</h2>
            <p style={{ fontSize: 13, color: '#888', margin: '3px 0 0' }}>
              Assign US states and countries to each SDR.
            </p>
          </div>
          <TerritoriesAdmin hierarchy={hierarchy} />
        </div>
      )}
    </div>
  );
}
