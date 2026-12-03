import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { StudioConfigProvider } from "@/hooks/use-studio-config";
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
  title: "媒体创作工作台",
  description:
    "视频、图片与素材分层创作台，支持参考素材、TOS 上传与作品管理。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-CN"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground antialiased">
        <StudioConfigProvider>
          {children}
          <Toaster position="top-center" theme="light" closeButton />
        </StudioConfigProvider>
      </body>
    </html>
  );
}
