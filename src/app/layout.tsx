import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono, Dancing_Script } from 'next/font/google';
import { MotionRoot } from '@/components/ui/motion-primitives';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  variable: '--font-jakarta',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

const jetbrains = JetBrains_Mono({
  variable: '--font-jetbrains',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const dancingScript = Dancing_Script({
  variable: '--font-cursive',
  subsets: ['latin'],
  weight: ['600', '700'],
});

export const metadata: Metadata = {
  title: 'Material Calculator & Employee Ledger',
  description:
    'Precision material weight-to-length calculator, calibration management, and employee issue/return ledger.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${jetbrains.variable} ${dancingScript.variable} h-full`}
    >
      <body className="min-h-full bg-[#FAF8F5] text-slate-900 antialiased">
        <MotionRoot>
          {children}
        </MotionRoot>
      </body>
    </html>
  );
}
