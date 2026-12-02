import type { Metadata, Viewport } from 'next';
import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import type { ReactNode } from 'react';
import { SITE_URL } from '@/lib/site';
import './globals.css';

const title = 'Nahizu Sensei · Tu coach de LoL en el segundo monitor';
const description =
  'Runas, hechizos e ítems que se adaptan a tu partida de League of Legends (LAS), en español y sin Overwolf. Gratis, liviana y que no toca el juego.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: '%s · Nahizu Sensei' },
  description,
  keywords: ['League of Legends', 'LoL', 'runas', 'ítems', 'build', 'LAS', 'coach', 'español'],
  openGraph: {
    type: 'website',
    locale: 'es_MX',
    siteName: 'Nahizu Sensei',
    title,
    description,
    url: '/',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Nahizu Sensei en partida' }],
  },
  twitter: { card: 'summary_large_image', title, description, images: ['/og.png'] },
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#090c12',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
