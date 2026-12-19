import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  listPublicTournaments,
  type PublicTournamentListItem,
} from "@/services/tournaments";
import styles from "./page.module.css";

type PageProps = { params: Promise<{ slug: string }> };

// Los partidos en vivo cambian todo el tiempo: nada de caché.
export const dynamic = "force-dynamic";

async function load(params: PageProps["params"]) {
  const { slug } = await params;
  return listPublicTournaments(slug).catch(() => null);
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const data = await load(params);
  return data ? { title: `Torneos · ${data.business.name}` } : {};
}

function formatDay(date: string) {
  return new Date(`${date}T12:00:00-03:00`).toLocaleDateString("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "America/Argentina/Cordoba",
  });
}

function dates(item: PublicTournamentListItem) {
  return item.startDate === item.endDate
    ? formatDay(item.startDate)
    : `${formatDay(item.startDate)} al ${formatDay(item.endDate)}`;
}

const SECTIONS: { when: PublicTournamentListItem["when"]; title: string }[] = [
  { when: "live", title: "En juego" },
  { when: "upcoming", title: "Próximos" },
  { when: "finished", title: "Terminados" },
];

/** Página pública con todos los torneos del complejo: se elige uno y se ven zonas, cuadro y resultados en vivo. */
export default async function TournamentListPage({ params }: PageProps) {
  const data = await load(params);
  if (!data) notFound();
  const { slug } = await params;

  return (
    <main className={styles.page}>
      {data.business.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- logo propio de cada negocio (ruta o URL)
        <img
          className={styles.logo}
          src={data.business.logoUrl}
          alt={data.business.name}
        />
      )}

      <section className={styles.card}>
        <p className={styles.eyebrow}>{data.business.name}</p>
        <h1>Torneos</h1>
        <p className={styles.lead}>
          Elegí un torneo para ver las zonas, el cuadro y los resultados en
          vivo.
        </p>
      </section>

      {data.tournaments.length === 0 && (
        <section className={styles.card}>
          <p className={styles.lead}>Todavía no hay torneos.</p>
        </section>
      )}

      {SECTIONS.map(({ when, title }) => {
        const items = data.tournaments.filter((item) => item.when === when);
        if (items.length === 0) return null;
        return (
          <section key={when} className={styles.card}>
            <p className={styles.eyebrow}>{title}</p>
            <ul className={styles.list}>
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    className={styles.item}
                    href={`/business/${slug}/torneos/${item.id}`}
                  >
                    <span className={styles.itemMain}>
                      <strong>{item.name}</strong>
                      <small>
                        {dates(item)}
                        {item.sport === "FOOTBALL"
                          ? " · Fútbol"
                          : item.categories.length
                            ? ` · ${item.categories.join(", ")}`
                            : ""}
                      </small>
                      <span className={styles.badges}>
                        {item.liveMatches > 0 && (
                          <span className={styles.live}>
                            ●{" "}
                            {item.liveMatches === 1
                              ? "1 partido en vivo"
                              : `${item.liveMatches} partidos en vivo`}
                          </span>
                        )}
                        {item.registrationOpen && (
                          <span className={styles.open}>
                            Inscripción abierta
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={styles.arrow} aria-hidden>
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
