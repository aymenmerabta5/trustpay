import type * as React from "react";
import { cache, Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getRequestUser } from "@repo/auth";
import { ProfilePage } from "@/features/profile/page";
import { TrustPayProfileIdentityCard } from "@/features/profiles/profile-identity-card";
import { TrustPayKycCard } from "@/features/profiles/kyc-card";
import { TrustPaySecurityCard } from "@/features/profiles/security-card";
import { ProfileRouteSkeleton } from "@/features/system/profile-route-skeleton";

const getCachedSession = cache(async () => {
  const user = await getRequestUser(await headers());
  return user ? { user } : null;
});

async function ProfileContent(): Promise<React.JSX.Element> {
  const session = await getCachedSession();
  if (!session?.user) redirect("/auth/sign-in");
  return (
    <>
      <ProfilePage
        user={{
          id: session.user.id,
          name: session.user.name ?? null,
          email: session.user.email,
          role: session.user.role ?? null,
        }}
      />
      {/* A02 TrustPay sections (additive; route stays a thin delegation). */}
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 pb-10">
        <TrustPayProfileIdentityCard />
        <TrustPayKycCard />
        <TrustPaySecurityCard />
      </div>
    </>
  );
}

export default function ProfileRoutePage(): React.JSX.Element {
  return (
    <Suspense fallback={<ProfileRouteSkeleton />}>
      <ProfileContent />
    </Suspense>
  );
}
