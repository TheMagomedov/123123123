import type { Metadata } from "next";
export const metadata: Metadata = { title:"Капля · Пульт полива",description:"Демонстрационные системы полива дома и в теплице." };
export default function RootLayout({children}: Readonly<{children:React.ReactNode}>) {
  return <html lang="ru"><body>{children}</body></html>;
}
