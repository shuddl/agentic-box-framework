export const runtime = 'edge';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="text-center">
        <h1 className="display-face text-3xl">404</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-2">This page could not be found.</p>
      </div>
    </main>
  );
}
