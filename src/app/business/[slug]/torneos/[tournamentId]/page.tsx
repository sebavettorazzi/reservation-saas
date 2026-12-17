import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasFeature } from "@/lib/plans";
import { getPublicTournament } from "@/services/tournaments";
import TournamentPublicClient from "./TournamentPublicClient";

type PageProps = { params: Promise<{ slug: string; tournamentId: string }> };

async function load(params: PageProps["params"]) {
  const { slug, tournamentId } = await params;
  const data = await getPublicTournament(slug, tournamentId).catch(() => null);
  return data && hasFeature(data.business.plan, "tournaments") ? data : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const data = await load(params);
  return data ? { title: `${data.tournament.name} · ${data.business.name}` } : {};
}

/** Página pública del torneo: inscripción (pareja o equipo con lista de buena fe), inscriptos, zonas, cuadro y goleadores. */
export default async function TournamentPage({ params }: PageProps) {
  const data = await load(params);
  if (!data) notFound();

  const { slug, tournamentId } = await params;
  return (
    <TournamentPublicClient
      slug={slug}
      business={{ name: data.business.name, logoUrl: data.business.logoUrl }}
      tournament={data.tournament}
      tournamentId={tournamentId}
    />
  );
}
