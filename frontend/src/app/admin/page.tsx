'use client';
// M7 Admin page — renders the AdminDashboard component.
// Access is enforced server-side by the backend (ADMIN_USER_IDS env var).
// The dashboard itself shows an "Access Denied" state if the API returns 403.
import { AdminDashboard } from '@features/admin/frontend/AdminDashboard';

export default function AdminPage() {
  return (
    <main className="min-h-screen bg-[#0a0a0a] p-8">
      <h1 className="text-white font-mono text-lg mb-6">Admin</h1>
      <AdminDashboard />
    </main>
  );
}
