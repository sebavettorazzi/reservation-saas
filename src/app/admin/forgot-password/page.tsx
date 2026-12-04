"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import styles from "../login/page.module.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/password/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = (await response.json()) as { error?: string; message?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? "No se pudo procesar el pedido.");
      }

      setMessage(payload.message ?? "Revisá tu email.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "No se pudo procesar el pedido.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <form className={styles.panel} onSubmit={handleSubmit}>
        <p>Administración</p>
        <h1>Recuperar contraseña</h1>
        {message ? (
          <div className={styles.success}>{message}</div>
        ) : (
          <>
            <p className={styles.hint}>
              Ingresá el email de tu cuenta y te enviamos un enlace para elegir una contraseña nueva.
            </p>
            <label>
              <span>Email</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </label>
            {error && <div className={styles.error}>{error}</div>}
            <button type="submit" disabled={loading}>
              {loading ? "Enviando..." : "Enviar enlace"}
            </button>
          </>
        )}
        <Link className={styles.link} href="/admin/login">
          Volver a ingresar
        </Link>
      </form>
    </main>
  );
}
