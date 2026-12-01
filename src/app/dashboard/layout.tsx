import { requireUser } from "@/lib/session";
import { getDb } from "@/db";
import { countUnreadOffers } from "@/db/queries";
import { DashboardNav } from "@/components/layout/DashboardNav";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser("/dashboard");
  const db = await getDb();
  const unreadOffers = await countUnreadOffers(db, user.id);

  return (
    <div className="container-page py-10">
      <div className="grid gap-8 lg:grid-cols-[200px_1fr]">
        <aside>
          <DashboardNav unreadOffers={unreadOffers} />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
