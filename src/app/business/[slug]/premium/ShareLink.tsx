"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./ShareLink.module.css";

/**
 * Link para compartir: caja de texto, "Copiar" (pasa a "Copiado" aunque el
 * navegador no deje usar el portapapeles moderno) y "WhatsApp", que abre el
 * chat con el mensaje armado. Opcionalmente, un botón "Ver".
 */
export default function ShareLink({
  url,
  message,
  showOpen = false,
}: {
  url: string;
  /** Texto que va antes del link en WhatsApp. */
  message: string;
  showOpen?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<"ok" | "manual" | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), copied === "ok" ? 2000 : 4000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("sin portapapeles");
      await navigator.clipboard.writeText(url);
      setCopied("ok");
      return;
    } catch {
      // Sigue con el método viejo (algunos celulares o navegadores embebidos).
    }
    const input = inputRef.current;
    if (input) {
      input.focus();
      input.select();
      input.setSelectionRange(0, url.length);
      try {
        setCopied(document.execCommand("copy") ? "ok" : "manual");
        return;
      } catch {
        // Queda seleccionado para copiarlo a mano.
      }
    }
    setCopied("manual");
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`;

  return (
    <div className={styles.wrap}>
      <input ref={inputRef} readOnly value={url} onFocus={(event) => event.target.select()} aria-label="Link" />
      <div className={styles.actions}>
        <button type="button" className={copied === "ok" ? styles.done : styles.button} onClick={() => void copy()}>
          {copied === "ok" ? "✓ Copiado" : "Copiar"}
        </button>
        <a className={styles.whatsapp} href={whatsapp} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
        {showOpen && (
          <a className={styles.button} href={url} target="_blank" rel="noreferrer">
            Ver
          </a>
        )}
      </div>
      {copied === "manual" && (
        <p className={styles.note}>Tu navegador no dejó copiar solo: el link quedó seleccionado, copialo a mano.</p>
      )}
    </div>
  );
}
