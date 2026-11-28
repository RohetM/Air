import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AirAware Home — Personalized Indoor Air Action Assistant',
  description:
    'Context-aware indoor air quality assistant that turns outdoor AQI and household conditions into clear, safe actions.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-sky-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
