"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "../login/page.module.css";

const CATEGORY_OPTIONS = [
  { value: "GENERAL", label: "General" },
  { value: "SPORTS", label: "Complejo deportivo" },
  { value: "SALON", label: "Peluquería / barbería" },
  { value: "BEAUTY", label: "Estética" },
  { value: "DENTAL", label: "Consultorio" },
] as const;

type SignupResponse = {
  error?: string;
  details?: { fieldErrors?: Record<string, string[] | undefined> };
  redirectTo?: string;
};

export default function BusinessSignupPage() {
  const router = useRouter();
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORY_OPTIONS)[number]["value"]>("GENERAL");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: { name: ownerName, email, password },
          business: { name: businessName, category },
        }),
      });
      const payload = (await response.json()) as SignupResponse;

      if (!response.ok) {
        throw new Error(payload.error ?? "No se pudo crear la cuenta.");
      }

      router.replace(payload.redirectTo ?? "/");
      router.refresh();
    } catch (signupError) {
      setError(signupError instanceof Error ? signupError.message : "No se pudo crear la cuenta.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <form className={styles.panel} onSubmit={handleSubmit}>
        <p>Nuevo negocio</p>
        <h1>Crear tu cuenta</h1>
        <label>
          <span>Nombre del negocio</span>
          <input
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
            minLength={2}
            maxLength={80}
            required
          />
        </label>
        <label>
          <span>Rubro</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as typeof category)}
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Tu nombre</span>
          <input
            value={ownerName}
            onChange={(event) => setOwnerName(event.target.value)}
            autoComplete="name"
            minLength={2}
            maxLength={80}
            required
          />
        </label>
        <label>
          <span>Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          <span>Contraseña</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
          <small className={styles.hint}>Mínimo 8 caracteres.</small>
        </label>
        {error && <div className={styles.error}>{error}</div>}
        <button type="submit" disabled={loading}>
          {loading ? "Creando cuenta..." : "Crear negocio"}
        </button>
        <p className={styles.switch}>
          ¿Ya tenés cuenta? <Link href="/admin/login">Ingresar</Link>
        </p>
      </form>
    </main>
  );
}
