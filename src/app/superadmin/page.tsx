import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isSuperAdminEmail } from "@/lib/superadmin";
import { listBusinessesForSuperAdmin } from "@/services/super-admin";
import SuperAdminClient from "./SuperAdminClient";

export const metadata: Metadata = {
  title: "Super admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect(`/admin/login?next=${encodeURIComponent("/superadmin")}`);
  }

  // Un usuario común no ve ni que esta página existe.
  if (!isSuperAdminEmail(user.email)) {
    notFound();
  }

  const businesses = await listBusinessesForSuperAdmin();

  return <SuperAdminClient businesses={businesses} currentUserEmail={user.email} />;
}
