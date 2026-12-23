import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Auto Parts Management",
  description: "A simple demo interface for managing auto parts.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
