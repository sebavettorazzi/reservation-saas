import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Manrope } from "next/font/google";
import { FemoriMark } from "./_femori/FemoriLogo";
import styles from "./page.module.css";

/**
 * Web de ventas de Femori Studio (femori.ar). Los negocios se ven en su
 * subdominio (src/proxy.ts) y el panel en app.femori.ar.
 */

const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

const WHATSAPP_URL =
  "https://wa.me/5493582409234?text=" + encodeURIComponent("Hola! Quiero saber más sobre el sistema de reservas de Femori.");

const QUOTE_URL =
  "https://wa.me/5493582409234?text=" + encodeURIComponent("Hola! Quiero pedir un presupuesto para el sistema de Femori.");

export const metadata: Metadata = {
  title: "Femori Studio · Sistemas de reservas de turnos",
  description:
    "Sistemas de reservas de turnos: reservas online, agenda, confirmación por WhatsApp, estadísticas y finanzas para complejos deportivos, peluquerías, consultorios y más.",
  icons: { icon: "/studio/favicon.svg" },
};

const BENEFITS = [
  {
    title: "Reservas las 24 horas",
    text: "Tus clientes eligen fecha, servicio y horario desde el celular. Sin llamadas ni mensajes a cualquier hora.",
  },
  {
    title: "Menos turnos perdidos",
    text: "Cada reserva se confirma por WhatsApp 3 horas antes. Si alguien cancela, el turno vuelve a quedar libre.",
  },
  {
    title: "Todo en un solo panel",
    text: "Agenda del día, turnos libres, precios y horarios por cancha o profesional, días especiales y reservas manuales.",
  },
  {
    title: "Números claros",
    text: "Ingresos, gastos y neto por período, qué servicio rinde más y cuánto deja cada turno.",
  },
  {
    title: "Torneos en vivo",
    text: "Para complejos deportivos: inscripción online, fixture automático, canchas bloqueadas y resultados en vivo.",
  },
  {
    title: "Tu propia dirección",
    text: "Cada negocio tiene su página, como tunegocio.femori.ar. Anda en cualquier celular, sin instalar nada.",
  },
];

const SHOWCASE = [
  {
    eyebrow: "Reserva online",
    title: "Reservar es cuestión de segundos",
    text: "Fecha, cancha, horario, nombre y teléfono. Nada de registrarse ni de dar un mail. El cliente recibe la confirmación por WhatsApp.",
    images: [
      { src: "/studio/reserva-celular.webp", alt: "Elegir cancha desde el celular", width: 700, height: 1140 },
      { src: "/studio/turno-reservado.webp", alt: "Turno reservado, con aviso de confirmación por WhatsApp", width: 700, height: 1209 },
    ],
  },
  {
    eyebrow: "Agenda",
    title: "El día completo de un vistazo",
    text: "Reservas activas, pendientes de confirmar y turnos libres de cada cancha. Cargás una reserva telefónica en dos toques.",
    images: [{ src: "/studio/agenda.webp", alt: "Agenda del panel con turnos libres por cancha", width: 1400, height: 853 }],
  },
  {
    eyebrow: "Estadísticas",
    title: "Sabé cuánto factura tu negocio",
    text: "Ingresos del período, ticket promedio, uso por cancha y el servicio que más se vende, entre las fechas que elijas.",
    images: [{ src: "/studio/estadisticas.webp", alt: "Estadísticas de ingresos y uso de canchas", width: 1400, height: 853 }],
  },
  {
    eyebrow: "Finanzas",
    title: "Gastos y neto, sin planillas",
    text: "Registrás los egresos por categoría y el sistema te muestra el neto del período al lado de lo que entró por reservas.",
    images: [{ src: "/studio/finanzas.webp", alt: "Finanzas con gastos por categoría y neto del período", width: 1400, height: 853 }],
  },
  {
    eyebrow: "Torneos de pádel y fútbol",
    title: "Del sorteo a la final, en vivo",
    text: "Zonas y cuadros armados solos, horarios según la disponibilidad de cada pareja y marcador en vivo desde el celular del organizador.",
    images: [
      { src: "/studio/torneo-zonas.webp", alt: "Zonas, cuartos, semifinales y final de un torneo de pádel", width: 750, height: 775 },
      { src: "/studio/partido-en-vivo.webp", alt: "Partido de fútbol cargado en vivo desde el celular", width: 700, height: 1188 },
    ],
  },
];

const CLIENTS = [
  { name: "2 de Abril", detail: "Complejo de fútbol", href: "https://2deabril.femori.ar" },
  { name: "Tres de Tres", detail: "Pádel y fútbol", href: "https://tresdetres.femori.ar" },
];

const PLANS = [
  {
    name: "Base",
    tagline: "Para empezar a recibir reservas online.",
    example:
      "Los jugadores reservan la cancha desde el celular, vos ves la agenda del día con los turnos libres de cada cancha y cargás un precio distinto por cancha y horario.",
    features: [
      "Página de reservas con tu marca",
      "Agenda con turnos libres",
      "Precios y horarios por cancha o profesional",
      "Días especiales y feriados",
      "Reservas manuales desde el panel",
    ],
  },
  {
    name: "Premium",
    tagline: "Para tener el negocio entero bajo control.",
    example:
      "Además, cada jugador confirma su turno por WhatsApp 3 horas antes, te llega un aviso con cada reserva, ves cuánto facturó cada cancha en el mes y armás torneos de pádel o fútbol con resultados en vivo.",
    highlight: true,
    features: [
      "Todo lo del plan Base",
      "Confirmación de turnos por WhatsApp",
      "Avisos al dueño por WhatsApp",
      "Estadísticas y finanzas",
      "Torneos en vivo (complejos deportivos)",
    ],
  },
];

function WhatsAppIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2Zm5.8 14.13c-.24.68-1.42 1.3-1.95 1.34-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.93-4.66-4.11-.13-.18-1.11-1.48-1.11-2.82 0-1.34.7-2 .95-2.28.25-.27.55-.34.73-.34h.52c.17 0 .4-.06.62.48.24.56.8 1.94.87 2.08.07.14.11.3.02.48-.09.18-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.11.59-.07.16-.18.68-.79.86-1.07.18-.27.36-.23.61-.14.25.09 1.59.75 1.86.89.27.14.45.2.52.32.07.11.07.66-.17 1.34Z" />
    </svg>
  );
}

export default function Home() {
  return (
    <main className={`${styles.page} ${manrope.className}`}>
      <header className={styles.nav}>
        <a href="#inicio" className={styles.brand} aria-label="Femori Studio">
          <FemoriMark size={30} />
          <span className={styles.brandText}>
            <strong>Femori</strong>
            <span>Studio</span>
          </span>
        </a>
        <nav className={styles.navLinks}>
          <a href="#sistemas">Sistemas</a>
          <a href="#planes">Planes</a>
          <a href={WHATSAPP_URL} className={styles.navCta} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon /> Contacto
          </a>
        </nav>
      </header>

      <section className={styles.hero} id="inicio">
        <p className={styles.eyebrow}>Sistemas de reservas de turnos</p>
        <h1>Tu negocio, ordenado y reservando solo.</h1>
        <p className={styles.lead}>
          Reservas online, agenda, confirmación por WhatsApp, estadísticas y finanzas para cualquier negocio que
          trabaje con turnos: complejos deportivos, peluquerías, consultorios y más.
        </p>
        <div className={styles.ctaRow}>
          <a href={WHATSAPP_URL} className={styles.primary} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon /> Pedí una demo por WhatsApp
          </a>
          <a href="#sistemas" className={styles.secondary}>
            Ver el sistema
          </a>
        </div>
        <div className={styles.heroShot}>
          <Image
            src="/studio/estadisticas.webp"
            alt="Panel de estadísticas del sistema de reservas"
            width={1400}
            height={853}
            priority
            sizes="(max-width: 1100px) 100vw, 1100px"
          />
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.eyebrow}>Por qué sumarlo</p>
        <h2>Menos tiempo en el teléfono, más turnos ocupados.</h2>
        <div className={styles.benefits}>
          {BENEFITS.map((benefit, index) => (
            <article key={benefit.title} className={styles.benefit}>
              <span className={styles.benefitIndex}>{String(index + 1).padStart(2, "0")}</span>
              <h3>{benefit.title}</h3>
              <p>{benefit.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section} id="sistemas">
        <p className={styles.eyebrow}>El sistema por dentro</p>
        <h2>Así se ve, por ejemplo, en un complejo deportivo.</h2>
        <div className={styles.showcase}>
          {SHOWCASE.map((item, index) => (
            <article key={item.title} className={`${styles.feature} ${index % 2 ? styles.featureReverse : ""}`}>
              <div className={styles.featureText}>
                <p className={styles.eyebrow}>{item.eyebrow}</p>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
              <div className={`${styles.featureShots} ${item.images.length > 1 ? styles.featureShotsPair : ""}`}>
                {item.images.map((image) => (
                  <Image
                    key={image.src}
                    src={image.src}
                    alt={image.alt}
                    width={image.width}
                    height={image.height}
                    sizes="(max-width: 900px) 100vw, 640px"
                  />
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.eyebrow}>Ya lo usan</p>
        <h2>Negocios que reservan con Femori.</h2>
        <div className={styles.clients}>
          {CLIENTS.map((client) => (
            <a key={client.name} href={client.href} className={styles.client} target="_blank" rel="noopener noreferrer">
              <strong>{client.name}</strong>
              <span>{client.detail}</span>
              <em>Ver su página de reservas →</em>
            </a>
          ))}
        </div>
      </section>

      <section className={styles.section} id="planes">
        <p className={styles.eyebrow}>Planes</p>
        <h2>Un precio a la medida de tu negocio.</h2>
        <div className={styles.plans}>
          {PLANS.map((plan) => (
            <article key={plan.name} className={`${styles.plan} ${plan.highlight ? styles.planHighlight : ""}`}>
              <h3>{plan.name}</h3>
              <p className={styles.tagline}>{plan.tagline}</p>
              <p className={styles.example}>
                <strong>Ejemplo en un complejo deportivo:</strong> {plan.example}
              </p>
              <ul>
                {plan.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
        <div className={styles.quote}>
          <p>
            El abono mensual se arma según el tamaño de tu negocio y los módulos que uses. Contame cuántas canchas
            o puestos tenés y qué necesitás, y te paso un presupuesto. Podés cambiar de plan cuando quieras.
          </p>
          <a href={QUOTE_URL} className={styles.primary} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon /> Pedí tu presupuesto
          </a>
        </div>
      </section>

      <section className={styles.contact} id="contacto">
        <h2>¿Lo querés ver funcionando en tu negocio?</h2>
        <p>Escribime y te muestro una demo con tus servicios y tus horarios.</p>
        <a href={WHATSAPP_URL} className={styles.primary} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon /> Escribir por WhatsApp
        </a>
      </section>

      <footer className={styles.footer}>
        <span className={styles.brand}>
          <FemoriMark size={20} />
          <span className={styles.brandText}>
            <strong>Femori</strong>
            <span>Studio</span>
          </span>
        </span>
        <span>© {new Date().getFullYear()} Femori Studio · Argentina</span>
        <Link href="/admin/login">Ingreso clientes</Link>
      </footer>
    </main>
  );
}
