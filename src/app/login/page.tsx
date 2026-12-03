import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { AuthFormCard } from "@/components/auth/AuthFormCard";

interface LoginPageProps {
  searchParams: Promise<{ next?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextHref =
    params.next && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : "/dars";

  const user = await getCurrentUser();
  if (user) {
    redirect(nextHref);
  }
  return <AuthFormCard mode="login" nextHref={nextHref} />;
}
