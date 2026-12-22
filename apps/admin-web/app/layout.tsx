import type { Metadata } from 'next';
import './globals.css';

// Per-response CSP nonces require dynamic rendering of the admin HTML.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Green Leaf School | Administration',
  description: 'Green Leaf School student administration and academic records.',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
