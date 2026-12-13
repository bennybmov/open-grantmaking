import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Grantmaking", robots: { index: false, follow: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="govuk-template">
      <head>
        {/* The shared design system (GOV.UK Frontend based), the same pinned copy the portal and architecture app use. */}
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/design-system/design-system.css" />
      </head>
      <body className="govuk-template__body">{children}</body>
    </html>
  );
}
