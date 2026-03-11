import type { Metadata } from 'next';
import localFont from 'next/font/local';
import ClerkProviderWrapper from '@/components/ClerkProviderWrapper';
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const themeScript = `(function(){try{var t=localStorage.getItem('agentbox-theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <ClerkProviderWrapper>{children}</ClerkProviderWrapper>
      </body>
    </html>
  );
}
