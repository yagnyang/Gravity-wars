import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "COMET // Orbital Gravity & Physics Puzzle",
  description: "Slingshot your comet through multi-body gravitational fields, avoid atmospheric drag and neutron stars, and complete orbital goals.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-black text-zinc-100 antialiased min-h-screen select-none overflow-hidden font-sans">
        {children}
      </body>
    </html>
  );
}
