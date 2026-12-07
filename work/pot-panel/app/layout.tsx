import type { Metadata } from "next";
export const metadata: Metadata = { title: "Капля · Пульт полива", description: "Демостанция для одного растения" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ru"><body>{children}</body></html>;
}
