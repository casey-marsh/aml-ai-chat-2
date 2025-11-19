import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AskAML",
  description: "AskAML - AML/CFT Compliance Assistant",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
