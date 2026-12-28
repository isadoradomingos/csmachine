import type { Metadata } from "next";
import { DM_Sans, Raleway } from "next/font/google";
import "./globals.css";
import ThemeProvider from "@/components/ThemeProvider";
import { EstruturaMenu } from "@/components/MenuLateral";

// As mesmas fontes do site da Gaudium: Raleway nos títulos, DM Sans no resto.
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const raleway = Raleway({ subsets: ["latin"], variable: "--font-raleway" });

export const metadata: Metadata = {
  title: "CRM Gaudium",
  description: "CRM interno Gaudium",
  icons: {
    icon: "/gaudium-logo.png",
    apple: "/gaudium-logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* Aplica o tema e a barra lateral (aberta ou recolhida) salvos antes da página renderizar, evitando flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('tema');if(t==='light'){document.documentElement.classList.remove('dark');}else{document.documentElement.classList.add('dark');}}catch(e){document.documentElement.classList.add('dark');}try{if(localStorage.getItem('menu_recolhido')==='1'){document.documentElement.classList.add('menu-recolhido');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${dmSans.variable} ${raleway.variable} font-sans antialiased`}>
        <ThemeProvider>
          <EstruturaMenu>{children}</EstruturaMenu>
        </ThemeProvider>
      </body>
    </html>
  );
}
