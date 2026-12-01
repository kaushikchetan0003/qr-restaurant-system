import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'QR Restaurant Management System',
  description:
    'Real-time QR Ordering, Kitchen Display System (KDS), Waiter Portal, and Admin Dashboard',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
