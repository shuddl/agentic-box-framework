import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ClerkProvider, SignInButton, SignUpButton, SignedIn, SignedOut, UserButton } from '@clerk/nextjs';
import './globals.css';

const geistSans = localFont({
  src: './fonts/GeistVF.woff',
  variable: '--font-geist-sans',
  weight: '100 900',
});

const geistMono = localFont({
  src: './fonts/GeistMonoVF.woff',
  variable: '--font-geist-mono',
  weight: '100 900',
});

export const metadata: Metadata = {
  title: 'AgentBox',
  description: 'Ship outcomes, not prompts.',
};
export const runtime = 'edge';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

  const appShell = (
    <html lang="en" className="dark">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        {clerkEnabled ? (
          <header className="border-b border-[var(--border)] px-3 py-2 md:px-4 flex items-center justify-end gap-2">
            <SignedOut>
              <SignInButton mode="modal">
                <button className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs">Sign in</button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs text-black">Sign up</button>
              </SignUpButton>
            </SignedOut>
            <SignedIn>
              <UserButton afterSignOutUrl="/" />
            </SignedIn>
          </header>
        ) : null}
        {children}
      </body>
    </html>
  );

  if (!clerkEnabled) {
    return appShell;
  }

  return (
    <ClerkProvider>{appShell}</ClerkProvider>
  );
}
