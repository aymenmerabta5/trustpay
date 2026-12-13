export interface ProfileUser {
  readonly id: string;
  readonly name: string | null;
  readonly email: string;
  readonly role: string | null;
}

export function profileInitials(name: string | null, email: string): string {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (parts.length >= 2 && first && last) return (first.charAt(0) + last.charAt(0)).toUpperCase();
  if (first) return first.slice(0, 2).toUpperCase();
  return email.slice(0, 2).toUpperCase() || "GI";
}

export function isAdminRole(role: string | null): boolean {
  return role === "admin" || role === "superAdmin";
}
