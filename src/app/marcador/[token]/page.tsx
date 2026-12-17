import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getScorerMatch } from "@/services/tournaments";
import ScorerClient from "./ScorerClient";

export const metadata: Metadata = {
  title: "Marcador",
  robots: { index: false, follow: false },
};

type PageProps = { params: Promise<{ token: string }> };

/** Link de un partido para cargar el marcador sin entrar al panel. */
export default async function ScorerPage({ params }: PageProps) {
  const { token } = await params;
  const data = await getScorerMatch(token);
  if (!data) notFound();

  return <ScorerClient token={token} initial={JSON.parse(JSON.stringify(data))} />;
}
