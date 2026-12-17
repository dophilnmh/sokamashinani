import "./globals.css";
import { SessionProvider } from "next-auth/react";
import PublicSiteChrome from "@/components/public/PublicSiteChrome";

export const metadata = {
  title: "Sokamashinani",
  description: "Follow local football live scores, fixtures and results.",
  icons: { icon: "/assets/logo.png" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <SessionProvider>
          <PublicSiteChrome>{children}</PublicSiteChrome>
        </SessionProvider>
      </body>
    </html>
  );
}
