import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "社内ヘルプチャット | サンプル商事",
  description: "サンプル商事の社員向け社内ヘルプチャット",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // ノッチ端末でも全面に描画し、safe-area は CSS 側で避ける
  viewportFit: "cover",
  // ソフトウェアキーボードが出たら画面の高さを縮め、入力欄を隠さない
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1f29" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="h-full font-sans">{children}</body>
    </html>
  );
}
