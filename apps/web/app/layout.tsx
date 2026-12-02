import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Nahizu Sensei',
  description: 'Asistente de runas e ítems para League of Legends (LAS)',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
