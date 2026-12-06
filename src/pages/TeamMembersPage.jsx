import UsersAdmin from './UsersAdmin';

// /users route. Territories now sits in the List / Org Chart / Territories
// switcher inside UsersAdmin, so this page just renders it.
export default function TeamMembersPage() {
  return <UsersAdmin />;
}
