/**
 * Normaliza un teléfono cargado por el cliente al formato que usa WhatsApp
 * (solo dígitos, con código de país). Pensado para Argentina:
 *
 * - "11 15 2345-6789", "011 15 2345 6789", "+54 9 11 2345 6789" → "5491123456789"
 * - "351 15 123-4567" → "5493511234567"
 *
 * Los celulares argentinos en WhatsApp llevan el 9 después del 54 y no llevan
 * el 0 de larga distancia ni el 15. Un número con "+" y otro código de país se
 * devuelve tal cual (solo dígitos). Devuelve null si no se puede interpretar.
 */
export function toWhatsAppNumber(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) {
    return null;
  }

  const trimmed = rawPhone.trim();
  let digits = trimmed.replace(/\D/g, "");

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  const hasInternationalPrefix = trimmed.startsWith("+") || trimmed.startsWith("00");

  if (hasInternationalPrefix && !digits.startsWith("54")) {
    return digits.length >= 8 && digits.length <= 15 ? digits : null;
  }

  let national: string;

  if (digits.startsWith("54") && (hasInternationalPrefix || digits.length >= 12)) {
    national = digits.slice(2);

    if (national.startsWith("9")) {
      national = national.slice(1);
    }
  } else {
    national = digits;
  }

  if (national.startsWith("0")) {
    national = national.slice(1);
  }

  // Código de área (2 a 4 dígitos) + "15" + número local: sacar el 15.
  if (national.length === 12) {
    for (const areaLength of [2, 3, 4]) {
      if (national.slice(areaLength, areaLength + 2) === "15") {
        national = national.slice(0, areaLength) + national.slice(areaLength + 2);
        break;
      }
    }
  }

  if (national.length !== 10) {
    return null;
  }

  return `549${national}`;
}
