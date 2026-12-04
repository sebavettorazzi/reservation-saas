import type { Metadata } from "next";

// The reset token travels in the URL: keep it out of Referer headers and search indexes.
export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
