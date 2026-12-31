import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Auto Parts Management System",
  description: "Manage auto-parts inventory and warehouse locations.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
