import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "ClaimCheck AI — Smart Product Warranty & Claim Verification",
  description:
    "An intelligent platform that analyzes product invoices, validates warranty information and simplifies claim verification. Smarter Verification. Confident Decisions.",
  keywords: [
    "ClaimCheck AI",
    "warranty verification",
    "invoice OCR",
    "claim checking",
    "AI verification",
  ],
  applicationName: "ClaimCheck AI",
  icons: {
    icon: "/logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased bg-background text-foreground">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          themes={["light", "dark", "system"]}
        >
          {children}
          <Toaster richColors position="top-right" closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
