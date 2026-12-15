import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getRequestUser } from "@repo/auth";
import { RequestLocalizedMetadataBoundary } from "@/lib/request-localized-metadata";
import { SignInScreen } from "@/features/auth/sign-in-screen";
export default async function Page() {
  const user = await getRequestUser(await headers());
  if (user) redirect("/dashboard");
  return (
    <>
      <RequestLocalizedMetadataBoundary />
      <SignInScreen />
    </>
  );
}
