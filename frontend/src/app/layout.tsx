import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ClerkProvider } from '@clerk/nextjs';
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
  title: 'AgentBox — Build, Grow, Operate',
  description: 'Describe your idea. AgentBox will plan, build, and deploy it — powered by AI.',
  metadataBase: new URL('https://box.j--a.net'),
  openGraph: {
    title: 'AgentBox — Build, Grow, Operate',
    description: 'Describe your idea. AgentBox will plan, build, and deploy it — powered by AI.',
    url: 'https://box.j--a.net',
    siteName: 'AgentBox',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AgentBox — Build, Grow, Operate',
    description: 'Describe your idea. AgentBox will plan, build, and deploy it — powered by AI.',
  },
};
// NOTE: Do NOT set `export const runtime = 'edge'` here — Clerk requires Node.js
// runtime for server-side initialization (fs access). Edge runtime is set
// per-route where needed, not at the root layout level.

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

  const themeScript = `(function(){try{var t=localStorage.getItem('agentbox-theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

  const inner = (
    <html lang="en">
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );

  if (!clerkEnabled) return inner;

  return (
    <ClerkProvider
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
    >
      {inner}
    </ClerkProvider>
  );
}
