// frontend/src/app/(dashboard)/layout.tsx

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-screen bg-gray-100 dark:bg-gray-900">
      <div className="flex-shrink-0 w-64 bg-white dark:bg-gray-800 border-r dark:border-gray-700">
        {/* Sidebar content goes here */}
        <div className="p-4">
          <h1 className="text-2xl font-bold">AgentBox</h1>
          <nav className="mt-8">
            <ul>
              <li>
                <a href="/dashboard/tasks" className="block py-2 px-4 rounded hover:bg-gray-200 dark:hover:bg-gray-700">Tasks</a>
              </li>
              <li>
                <a href="/dashboard/templates" className="block py-2 px-4 rounded bg-gray-200 dark:bg-gray-700">Templates</a>
              </li>
            </ul>
          </nav>
        </div>
      </div>
      <main className="flex-1 overflow-y-auto">
        {children}
      </main>
    </div>
  );
}
