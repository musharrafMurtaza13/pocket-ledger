import type { Metadata } from 'next';
import { Public_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public-sans' });

export const metadata: Metadata = {
  title: 'Pocket Ledger',
  description: 'Personal expenses and accounts',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={publicSans.variable}>
      <body>{children}</body>
    </html>
  );
}
