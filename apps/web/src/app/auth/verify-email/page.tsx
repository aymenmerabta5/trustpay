import { RequestLocalizedMetadataBoundary } from "@/lib/request-localized-metadata";
import { VerifyEmailScreen } from "@/features/auth/verify-email-screen";

type SearchProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function Page({ searchParams }: SearchProps) {
  const query = await searchParams;
  return (
    <>
      <RequestLocalizedMetadataBoundary />
      <VerifyEmailScreen email={first(query.email)} />
    </>
  );
}
