import type { Metadata } from "next";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { NewMatchForm } from "@/components/domain/match-actions";
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requireUser } from "@/server/auth/guards";
import { bookingsForMatch, listMyMatches } from "@/server/services/matches";
import { formatDateVi, formatMinutes, todayInTz, utcToLocal } from "@/lib/time";
import { localRangeLabel } from "@/lib/booking-rules";

export const metadata: Metadata = { title: "Trận đấu của tôi" };
export const dynamic = "force-dynamic";

type M = Awaited<ReturnType<typeof listMyMatches>>["upcoming"][number];
function MatchRow({ m, uid }: { m: M; uid: string }) {
  const s = utcToLocal(m.startAt), e = utcToLocal(m.endAt);
  return (
    <li><Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0"><Link href={`/matches/${m.code}`} className="font-semibold text-primary hover:underline">{m.title}</Link><p className="text-sm text-muted-foreground">{formatDateVi(m.startAt)} · {formatMinutes(s.minuteOfDay)}–{formatMinutes(e.minuteOfDay)} · {m.venue?.name ?? m.locationText}</p></div>
      <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground">{m._count.participants}/{m.maxPlayers}</span>{m.hostId === uid && <Badge tone="success">Chủ trận</Badge>}{m.status === "CANCELLED" && <Badge tone="neutral">Đã hủy</Badge>}{m.status === "FULL" && <Badge tone="warning">Đủ người</Badge>}</div>
    </Card></li>
  );
}

export default async function MyMatches() {
  const user = await requireUser();
  const [{ upcoming, past }, bookings] = await Promise.all([listMyMatches(user.id), bookingsForMatch(user.id)]);
  return (
    <>
      <PageHeader title="Trận đấu của tôi" description="Tổ chức trận để tìm thêm bạn chơi, hoặc xem các trận bạn đã tham gia." />
      <div className="grid gap-6 lg:grid-cols-[1fr_26rem]">
        <div className="space-y-8">
          <section aria-labelledby="up-m"><h2 id="up-m" className="mb-3 text-lg font-bold">Sắp tới</h2>
            {upcoming.length === 0 ? <EmptyState icon={<Trophy className="size-6" />} title="Bạn chưa có trận nào sắp tới" description="Tạo trận bên cạnh hoặc xem các trận đang mở." action={<Link href="/matches" className="font-semibold text-primary hover:underline">Xem trận đang mở</Link>} /> : <ul className="space-y-2">{upcoming.map((m) => <MatchRow key={m.id} m={m} uid={user.id} />)}</ul>}
          </section>
          {past.length > 0 && <section aria-labelledby="past-m"><h2 id="past-m" className="mb-3 text-lg font-bold">Đã qua / đã hủy</h2><ul className="space-y-2">{past.map((m) => <MatchRow key={m.id} m={m} uid={user.id} />)}</ul></section>}
        </div>
        <Card className="self-start"><CardHeader><CardTitle>Tổ chức trận mới</CardTitle></CardHeader><CardContent>
          <NewMatchForm minDate={todayInTz()} bookings={bookings.map((b) => ({ code: b.code, label: `${b.venue.name} · ${formatDateVi(b.startAt, b.venue.timezone)} ${localRangeLabel(b.startAt, b.endAt, b.venue.timezone)}` }))} />
        </CardContent></Card>
      </div>
    </>
  );
}
