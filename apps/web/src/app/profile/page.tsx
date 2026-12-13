import type * as React from "react";
import { cache, Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getRequestUser } from "@repo/auth";
import { ProfilePage } from "@/features/profile/page";
import { ProfileRouteSkeleton } from "@/features/system/route-skeletons";

const getCachedSession = cache(async () => {
  const user = await getRequestUser(await headers());
  return user ? { user } : null;
});

async function ProfileContent(): Promise<React.JSX.Element> {
  const session = await getCachedSession();
  if (!session?.user) redirect("/auth/sign-in");
  return (
    <ProfilePage
      user={{
        id: session.user.id,
        name: session.user.name ?? null,
        email: session.user.email,
        role: session.user.role ?? null,
      }}
    />
  );
}

export default function ProfileRoutePage(): React.JSX.Element {
  return (
    <Suspense fallback={<ProfileRouteSkeleton />}>
      <ProfileContent />
    </Suspense>
  );
}
