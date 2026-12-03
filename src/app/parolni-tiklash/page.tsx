import { PasswordResetCard } from "@/components/auth/PasswordResetCard";

export const dynamic = "force-dynamic";

interface ParolniTiklashPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function ParolniTiklashPage({
  searchParams,
}: ParolniTiklashPageProps) {
  const params = await searchParams;
  const token = params.token?.trim() || undefined;
  return <PasswordResetCard token={token} />;
}
