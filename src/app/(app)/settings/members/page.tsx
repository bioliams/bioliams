import { eq } from "drizzle-orm";
import { db } from "@/db";
import { member, user, invitation } from "@/db/schema";
import { requireOrg } from "@/lib/tenant";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/initials";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { InviteForm } from "./invite-form";
import { CopyLinkButton } from "./copy-link-button";
import { PageHeader } from "@/components/page-header";
import { RoleSelect } from "./role-select";
import { can } from "@/lib/permissions";
import { roleLabel, roleOptions } from "@/lib/services/roles";
import Link from "next/link";
import { getT } from "@/i18n/server";
import { managedAccounts } from "@/lib/auth";
import { CreateUserForm, MemberActions } from "./user-admin";

export default async function MembersPage() {
  const ctx = await requireOrg();
  const t = await getT();
  const roles = await roleOptions(ctx.orgId, t as never);
  const roleName = (r: string) => roleLabel(roles, r);
  const choices = roles.map(({ value, label, description }) => ({ value, label, description }));

  const [members, invites] = await Promise.all([
    db
      .select({ member, user })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.organizationId, ctx.orgId)),
    db.select().from(invitation).where(eq(invitation.organizationId, ctx.orgId)),
  ]);

  const canManage = can(ctx, "members:manage");
  // On a managed install the admin creates accounts; nobody is emailed.
  const managed = managedAccounts();

  return (
    <div className="space-y-6">
      <PageHeader title={t("settings.members.title")} description={t("settings.members.description")} />

      <dl className="grid gap-1 rounded-md border bg-muted/30 p-3 text-xs sm:grid-cols-2">
        {roles.map((r) => (
          <div key={r.value} className="flex gap-2">
            <dt className="w-28 shrink-0 font-medium">{r.label}</dt>
            <dd className="text-muted-foreground">{r.description}</dd>
          </div>
        ))}
        {canManage && (
          <div className="sm:col-span-2">
            <Link href="/settings/roles" className="text-primary hover:underline">
              {t("settings.roles.manage")}
            </Link>
          </div>
        )}
      </dl>

      {canManage && (managed ? <CreateUserForm roles={choices} /> : <InviteForm />)}

      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-[var(--shadow-soft)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("common.name")}</TableHead>
              <TableHead>{managed ? t("auth.username") : t("settings.members.email")}</TableHead>
              <TableHead>{t("settings.members.role")}</TableHead>
              {canManage && managed && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map(({ member: m, user: u }) => (
              <TableRow key={m.id}>
                <TableCell>
                  <span className="flex items-center gap-2.5">
                    <Avatar className="size-7">
                      {u.image && <AvatarImage src={u.image} alt="" />}
                      <AvatarFallback className="bg-accent text-[10px] font-semibold text-accent-foreground">
                        {initials(u.name)}
                      </AvatarFallback>
                    </Avatar>
                    {u.name}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground" dir="ltr">
                  {u.username ?? u.email}
                </TableCell>
                <TableCell>
                  {canManage ? (
                    <RoleSelect memberId={m.id} role={m.role} options={choices} disabled={m.userId === ctx.userId} />
                  ) : (
                    <Badge variant="secondary">{roleName(m.role)}</Badge>
                  )}
                </TableCell>
                {canManage && managed && (
                  <TableCell>
                    {m.userId !== ctx.userId && <MemberActions memberId={m.id} name={u.name} />}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {!managed && invites.filter((i) => i.status === "pending").length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-medium">{t("settings.members.pending")}</h2>
          {!process.env.RESEND_API_KEY && (
            <p className="text-xs text-muted-foreground">
              {t("settings.members.noEmail")}
            </p>
          )}
          <ul className="space-y-1 text-sm text-muted-foreground">
            {invites
              .filter((i) => i.status === "pending")
              .map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2">
                  <span>{i.email}</span>
                  <CopyLinkButton path={`/accept-invite/${i.id}`} />
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
