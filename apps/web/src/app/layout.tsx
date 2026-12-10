import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Stackwire — Calm, AI-Native Cloud Backend, Hosting & Software',
  description:
    'Stackwire: Built for VibeCoders and AI-native teams. Postgres BaaS, Auth, Storage, MCP, plus Domains, Hosting, DNS & Custom Software.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#F6F4EF] text-[#1C1B18] antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
