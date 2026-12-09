import type { Metadata, Viewport } from 'next';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import type { ReactNode } from 'react';
import { RegisterSW } from '@/components/ui/RegisterSW';
import { Providers } from '@/components/ui/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nahizu Sensei',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Nahizu', statusBarStyle: 'black-translucent' },
  description: 'Asistente de runas e ítems para League of Legends (LAS)',
};

export const viewport: Viewport = {
  themeColor: '#0e0f1c',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
        <RegisterSW />
      </body>
    </html>
  );
}
