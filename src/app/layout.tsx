import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "API Key Tester | Provider & Capability Directory",
    template: "%s | API Key Tester",
  },
  description:
    "Check AI provider endpoints, free-tier API vs subscription differences, and verified capabilities backed by Supabase.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
      </head>
      <body className="flex min-h-dvh flex-col bg-background text-foreground">
        <a
          href="#main-content"
          className="visually-hidden fixed top-3 left-3 z-50 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-md"
        >
          Skip to main content
        </a>

        <header className="border-b border-border bg-card/80 backdrop-blur-sm">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 max-[360px]:gap-1 max-[360px]:px-2 sm:px-6 sm:py-4">
            <div className="flex min-w-0 items-center gap-2 sm:gap-4">
              <Link
                href="/"
                className="inline-flex shrink-0 items-center gap-2 rounded-md font-semibold tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                  AK
                </span>
                <span className="hidden xs:inline sm:inline">API Key Tester</span>
              </Link>

              <nav aria-label="Main navigation" className="flex items-center gap-0.5 sm:gap-1">
                <Link
                  href="/"
                  className="whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-2.5 sm:text-sm"
                >
                  Providers
                </Link>
                <Link
                  href="/custom"
                  className="whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-2.5 sm:text-sm"
                >
                  Custom API
                </Link>
                <Link
                  href="/privacy"
                  className="whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-2.5 sm:text-sm"
                >
                  Privacy
                </Link>
              </nav>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs text-muted-foreground md:inline-flex">
                <ShieldCheck aria-hidden="true" className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>No saved key history</span>
              </div>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-10"
        >
          {children}
        </main>

        <footer className="border-t border-border bg-muted/30">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>
              Provider offers and limits are verified as of each record&apos;s
              date and may change without notice.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/privacy"
                className="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Privacy &amp; Key Handling
              </Link>
              <span>Read-only catalog &middot; Supabase RLS enforced</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
