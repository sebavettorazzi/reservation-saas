"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "../login/page.module.css";

const MIN_PASSWORD_LENGTH = 8;

function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [tokenState, setTokenState] = useState<"checking" | "valid" | "invalid">(token ? "checking" : "invalid");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;

    fetch(`/api/auth/password/reset?token=${encodeURIComponent(token)}`)
      .then((response) => response.json() as Promise<{ valid?: boolean }>)
      .then((payload) => {
        if (!cancelled) setTokenState(payload.valid ? "valid" : "invalid");
      })
      .catch(() => {
        // Let the submit report the real error instead of blocking the form.
        if (!cancelled) setTokenState("valid");
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }

    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const payload = (await response.json()) as { error?: string; redirectTo?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? "No se pudo restablecer la contraseña.");
      }

      router.replace(payload.redirectTo ?? "/");
      router.refresh();
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "No se pudo restablecer la contraseña.");
      setLoading(false);
    }
  }

  if (tokenState === "invalid") {
    return (
      <div className={styles.panel}>
        <p>Administración</p>
        <h1>Enlace vencido</h1>
        <div className={styles.error}>El enlace no es válido o ya venció. Pedí uno nuevo.</div>
        <Link className={styles.link} href="/admin/forgot-password">
          Pedir un enlace nuevo
        </Link>
      </div>
    );
  }

  return (
    <form className={styles.panel} onSubmit={handleSubmit}>
      <p>Administración</p>
      <h1>Nueva contraseña</h1>
      <label>
        <span>Contraseña nueva</span>
        <input
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      <label>
        <span>Repetir contraseña</span>
        <input
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          required
        />
      </label>
      {error && <div className={styles.error}>{error}</div>}
      <button type="submit" disabled={loading || tokenState === "checking"}>
        {loading ? "Guardando..." : "Guardar e ingresar"}
      </button>
      <Link className={styles.link} href="/admin/login">
        Volver a ingresar
      </Link>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className={styles.page}>
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
