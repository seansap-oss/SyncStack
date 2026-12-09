import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'NexaCloud IT — All-in-One Cloud, Hosting, Domains, Software & SEO',
  description:
    'All-in-One Cloud & IT Solutions Provider: Domains, NVMe Hosting, DNS, Web Design, Custom Software/ERP, SEO & Digital Marketing.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#080a12] text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
