import { Manrope } from "next/font/google";
import "./globals.css";

// Tipografía de todo el sistema (marca Femori). globals.css la toma por --font-manrope.
const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-manrope",
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={manrope.variable}>
      <body>{children}</body>
    </html>
  );
}
