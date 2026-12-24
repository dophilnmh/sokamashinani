import "./globals.css";
import { SessionProvider } from "next-auth/react";
import PublicSiteChrome from "@/components/public/PublicSiteChrome";
import WebsiteSessionTracker from "@/components/public/WebsiteSessionTracker";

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
          <WebsiteSessionTracker />
          <PublicSiteChrome>{children}</PublicSiteChrome>
        </SessionProvider>
      </body>
    </html>
  );
}
