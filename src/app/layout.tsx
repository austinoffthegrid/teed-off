import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Teed Off',
  description: 'Multiplayer T-Shirt Voting Game',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Syne+Mono&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
