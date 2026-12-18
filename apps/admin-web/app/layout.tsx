import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Green Leaf School | Administration',
  description: 'Green Leaf School student administration and academic records.',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
