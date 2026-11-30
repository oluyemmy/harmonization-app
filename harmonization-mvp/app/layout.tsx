import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Harmonization Workspace",
  description: "CommTB field harmonization workspace",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
