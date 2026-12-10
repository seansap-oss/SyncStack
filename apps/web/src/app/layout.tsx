import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Stackwire — All-in-One Cloud Backend, Hosting, Domains & Software',
  description:
    'Stackwire Cloud: Never-pausing Postgres BaaS, Auth, Storage, AI Copilot, plus Domains, NVMe Hosting, DNS, Web Design & ERP.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#080a12] text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
