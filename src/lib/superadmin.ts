import { timingSafeEqual } from "node:crypto";
import { hashPassword } from "./password";
import { prisma } from "./prisma";

/**
 * Super admin: quien maneja todos los negocios desde /superadmin.
 *
 * El acceso NO depende de nada versionado (el repo es público). Se decide por
 * la variable de entorno SUPERADMIN_EMAILS (uno o varios emails separados por
 * coma): un usuario logueado con uno de esos emails es super admin. Sacar el
 * email de la variable le quita el acceso en el próximo pedido.
 */
export function getSuperAdminEmails() {
  return (process.env.SUPERADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isSuperAdminEmail(email: string | null | undefined) {
  const normalized = email?.trim().toLowerCase();
  return Boolean(normalized) && getSuperAdminEmails().includes(normalized as string);
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Primer ingreso del super admin cuando todavía no tiene cuenta: si el email
 * está en SUPERADMIN_EMAILS, no existe ningún usuario con ese email y la
 * contraseña coincide con SUPERADMIN_INITIAL_PASSWORD, crea el usuario (con la
 * contraseña hasheada) y lo devuelve. Después de ese primer ingreso la variable
 * ya no se usa y conviene borrarla.
 */
export async function bootstrapSuperAdmin(email: string, password: string) {
  const initialPassword = process.env.SUPERADMIN_INITIAL_PASSWORD ?? "";

  if (!isSuperAdminEmail(email) || initialPassword.length < 8 || !safeEqual(password, initialPassword)) {
    return null;
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });

  if (existing) {
    return null;
  }

  return prisma.user.create({
    data: { name: "Super admin", email, passwordHash: hashPassword(password) },
  });
}
