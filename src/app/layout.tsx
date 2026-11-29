import type { Metadata, Viewport } from "next";
import { Figtree, Source_Code_Pro } from "next/font/google";
import "./globals.css";

// Figtree: geométrica gratuita, próxima da Euclid Circular A do guia de design.
const texto = Figtree({ variable: "--font-texto", subsets: ["latin"] });
const codigo = Source_Code_Pro({ variable: "--font-codigo", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "JURUÁ LOG · Agendamento de Entregas",
  description: "Reserve horários de entrega no armazém da JURUÁ LOG.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#001e2b" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${texto.variable} ${codigo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
