"use client";

import * as React from "react";
import Link from "next/link";
import { useActionState } from "react";
import { AlertTriangle, BadgeCheck, Loader2, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { formatVND } from "@/lib/money";
import { formatMinutes } from "@/lib/time";
import { createBookingAction, previewBookingAction, type BookingActionState } from "@/server/actions/booking";
import type { BookingPreview } from "@/server/services/booking";

export interface BookingFormProps {
  venue: { id: string; slug: string; name: string; bookingMode: "AUTO" | "MANUAL"; confirmDeadlineMinutes: number; paymentHoldMinutes: number; bank: { name: string | null; accountNo: string | null; accountName: string | null } };
  court: { id: string; name: string };
  date: string;
  start: string;
  dur: number;
  dateLabel: string;
  services: Array<{ id: string; name: string; price: number; unit: string }>;
  methods: Array<{ value: "CASH" | "BANK_TRANSFER" | "DEMO_GATEWAY"; label: string; hint: string }>;
  prepayNotice?: string;
  policyLines: string[];
  initialPreview: BookingPreview;
  defaults: { name: string; phone: string; email: string };
}

const LABEL: Record<string, string> = { PEAK: "Cao điểm", OFF_PEAK: "Thấp điểm", STANDARD: "Thường" };
const timeOf = (iso: string, tz = "Asia/Ho_Chi_Minh") => new Date(iso).toLocaleTimeString("vi-VN", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });

export function BookingForm(p: BookingFormProps) {
  const [state, action] = useActionState<BookingActionState, FormData>(createBookingAction, { ok: false });
  const [qty, setQty] = React.useState<Record<string, number>>({});
  const [promoInput, setPromoInput] = React.useState("");
  const [applied, setApplied] = React.useState("");
  const [preview, setPreview] = React.useState<BookingPreview>(p.initialPreview);
  const [busy, setBusy] = React.useState(false);
  const [method, setMethod] = React.useState(p.methods[0]?.value ?? "CASH");
  const err = state.fieldErrors ?? {};

  // Tính lại giá trên SERVER mỗi khi đổi dịch vụ/mã (giá cuối cùng luôn do server quyết định)
  const reqId = React.useRef(0);
  React.useEffect(() => {
    const id = ++reqId.current;
    setBusy(true);
    const services = Object.entries(qty).filter(([, n]) => n > 0).map(([serviceId, quantity]) => ({ serviceId, quantity }));
    previewBookingAction({ venueId: p.venue.id, courtId: p.court.id, date: p.date, start: p.start, dur: p.dur, services, promoCode: applied || undefined }).then((r) => { if (id === reqId.current) { setPreview(r); setBusy(false); } });
  }, [qty, applied, p.venue.id, p.court.id, p.date, p.start, p.dur]);

  const endLabel = formatMinutes(Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)) + p.dur);
  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_22rem]" noValidate>
      <input type="hidden" name="venueId" value={p.venue.id} /><input type="hidden" name="courtId" value={p.court.id} />
      <input type="hidden" name="date" value={p.date} /><input type="hidden" name="start" value={p.start} /><input type="hidden" name="dur" value={p.dur} />
      <input type="hidden" name="promoCode" value={applied} />
      {Object.entries(qty).filter(([, n]) => n > 0).map(([id, n]) => <input key={id} type="hidden" name={`svc_${id}`} value={n} />)}

      <div className="space-y-6">
        <FormMessage state={state} />
        {state.data?.alternatives && (
          <Alert tone="warning">
            <p className="mb-2 flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" />Rất tiếc, khung giờ này vừa có người khác đặt. Bạn có thể chọn:</p>
            {state.data.alternatives.length === 0 ? <p>Hiện chưa có lựa chọn thay thế gần đó. <Link className="font-semibold underline" href={`/venues/${p.venue.slug}?date=${p.date}`}>Xem lại lịch trống</Link>.</p> : (
              <ul className="space-y-1.5">{state.data.alternatives.map((a, i) => (
                <li key={i}><Link className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background/70 px-3 py-2 hover:bg-background" href={`/venues/${a.venueSlug}/book?court=${a.courtId ?? ""}&date=${a.date}&start=${formatMinutes(a.startMinute)}&dur=${a.durationMinutes}${a.courtId ? "" : ""}`}
                  >{a.type === "VENUE" ? <span>{a.label}{a.distanceKm !== undefined ? ` · ${a.distanceKm.toFixed(1)} km` : ""}</span> : <span>{a.label}</span>}<span className="font-semibold">{a.quotedTotal ? formatVND(a.quotedTotal) : "Xem giá"}</span></Link></li>
              ))}</ul>
            )}
          </Alert>
        )}

        <Card><CardHeader><CardTitle>1. Lượt chơi</CardTitle></CardHeader><CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-semibold">{p.venue.name}</p><p className="text-sm text-muted-foreground">{p.court.name} · {p.dateLabel} · {p.start}–{endLabel} ({p.dur} phút)</p></div>
          <Button asChild variant="outline" size="sm"><Link href={`/venues/${p.venue.slug}?date=${p.date}`}>Đổi giờ/sân</Link></Button>
        </CardContent></Card>

        {p.services.length > 0 && (
          <Card><CardHeader><CardTitle>2. Dịch vụ thêm (tùy chọn)</CardTitle></CardHeader><CardContent className="space-y-2">
            {p.services.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div><p className="font-medium">{s.name}</p><p className="text-sm text-muted-foreground">{formatVND(s.price)}/{s.unit}</p></div>
                <div className="flex items-center gap-2"><Button type="button" variant="outline" size="icon" aria-label={`Giảm ${s.name}`} onClick={() => setQty((q) => ({ ...q, [s.id]: Math.max(0, (q[s.id] ?? 0) - 1) }))}>−</Button><span className="w-6 text-center font-semibold" aria-live="polite">{qty[s.id] ?? 0}</span><Button type="button" variant="outline" size="icon" aria-label={`Tăng ${s.name}`} onClick={() => setQty((q) => ({ ...q, [s.id]: Math.min(20, (q[s.id] ?? 0) + 1) }))}>+</Button></div>
              </div>
            ))}
          </CardContent></Card>
        )}

        <Card><CardHeader><CardTitle>{p.services.length ? "3" : "2"}. Mã khuyến mãi</CardTitle></CardHeader><CardContent className="space-y-2">
          <div className="flex gap-2">
            <Input aria-label="Mã khuyến mãi" placeholder="Nhập mã (ví dụ WELCOME10)" value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setApplied(promoInput.trim()); } }} />
            <Button type="button" variant="secondary" onClick={() => setApplied(promoInput.trim())} disabled={busy}><Tag />Áp dụng</Button>
            {applied && <Button type="button" variant="ghost" onClick={() => { setApplied(""); setPromoInput(""); }}>Bỏ mã</Button>}
          </div>
          {preview.promo && <p className="flex items-center gap-1.5 text-sm font-medium text-success-fg" role="status"><BadgeCheck className="size-4" />Đã áp dụng “{preview.promo.name}”: giảm {formatVND(preview.discount ?? 0)}</p>}
          {preview.promoError && <p className="text-sm font-medium text-danger" role="alert">{preview.promoError}</p>}
        </CardContent></Card>

        <Card><CardHeader><CardTitle>Thông tin liên hệ</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Họ và tên" name="contactName" required error={err.contactName}><Input defaultValue={state.values?.contactName ?? p.defaults.name} autoComplete="name" /></Field>
          <Field label="Số điện thoại" name="contactPhone" required error={err.contactPhone} hint="Chủ sân dùng số này để liên hệ khi cần"><Input type="tel" defaultValue={state.values?.contactPhone ?? p.defaults.phone} autoComplete="tel" /></Field>
          <Field label="Email nhận xác nhận" name="contactEmail" error={err.contactEmail} className="sm:col-span-2"><Input type="email" defaultValue={state.values?.contactEmail ?? p.defaults.email} autoComplete="email" /></Field>
          <Field label="Ghi chú cho chủ sân" name="note" className="sm:col-span-2"><Textarea rows={2} defaultValue={state.values?.note} placeholder="Ví dụ: nhóm 8 người, cần thêm 2 vợt" /></Field>
        </CardContent></Card>

        <Card><CardHeader><CardTitle>Phương thức thanh toán</CardTitle></CardHeader><CardContent className="space-y-2">
          {p.prepayNotice && <Alert tone="info">{p.prepayNotice}</Alert>}
          {p.methods.map((m) => (
            <label key={m.value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3", method === m.value && "border-primary bg-surface")}>
              <input type="radio" name="paymentMethod" value={m.value} checked={method === m.value} onChange={() => setMethod(m.value)} className="mt-1 size-4 accent-[var(--primary)]" />
              <span><span className="font-medium">{m.label}</span><span className="block text-sm text-muted-foreground">{m.hint}</span></span>
            </label>
          ))}
          {err.paymentMethod && <p role="alert" className="text-xs font-medium text-danger">{err.paymentMethod[0]}</p>}
          {method === "BANK_TRANSFER" && p.venue.bank.accountNo && <p className="rounded-md bg-surface p-3 text-sm">Sau khi đặt, bạn sẽ thấy thông tin tài khoản của cơ sở ({p.venue.bank.name}) và nội dung chuyển khoản. Chủ sân xác nhận khi nhận được tiền.</p>}
          {method === "DEMO_GATEWAY" && <p className="rounded-md bg-warning-bg p-3 text-sm text-warning-fg"><strong>Cổng thanh toán GIẢ LẬP:</strong> không trừ tiền thật, chỉ để thử luồng thanh toán trực tuyến.</p>}
        </CardContent></Card>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <Card className="overflow-hidden">
          <CardHeader className="bg-surface"><CardTitle>Tóm tắt & tổng tiền</CardTitle></CardHeader>
          <CardContent className="space-y-3 pt-4 text-sm" aria-live="polite">
            {preview.error && <Alert tone="danger">{preview.error}</Alert>}
            {preview.segments && (
              <ul className="space-y-1.5">
                {preview.segments.map((s, i) => <li key={i} className="flex justify-between gap-2"><span>{timeOf(s.from)}–{timeOf(s.to)} <Badge tone={s.label === "PEAK" ? "danger" : s.label === "OFF_PEAK" ? "info" : "neutral"}>{LABEL[s.label]}</Badge><span className="block text-xs text-muted-foreground">{s.minutes} phút × {formatVND(s.ratePerHour)}/giờ</span></span><span className="font-medium">{formatVND(s.amount)}</span></li>)}
              </ul>
            )}
            {(preview.servicesAmount ?? 0) > 0 && <p className="flex justify-between"><span>Dịch vụ thêm</span><span className="font-medium">{formatVND(preview.servicesAmount!)}</span></p>}
            {(preview.discount ?? 0) > 0 && <p className="flex justify-between text-success-fg"><span>Giảm giá ({preview.promo?.code})</span><span className="font-medium">−{formatVND(preview.discount!)}</span></p>}
            <div className="flex items-end justify-between border-t pt-3"><span className="font-semibold">Tổng cộng</span><span className="flex items-center gap-2 text-2xl font-extrabold text-primary">{busy && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Đang tính" />}{preview.total !== undefined ? formatVND(preview.total) : "—"}</span></div>
            <p className="text-xs text-muted-foreground">{p.venue.bookingMode === "AUTO" ? (method === "CASH" ? "Đơn được xác nhận ngay; thanh toán tại sân." : `Giữ chỗ ${p.venue.paymentHoldMinutes} phút để bạn thanh toán.`) : `Chủ sân sẽ xác nhận trong ${p.venue.confirmDeadlineMinutes} phút; khung giờ được giữ cho bạn trong lúc chờ.`}</p>
            <details className="text-xs"><summary className="cursor-pointer font-semibold">Chính sách hủy</summary><ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">{p.policyLines.map((l) => <li key={l}>{l}</li>)}</ul></details>
            <SubmitButton size="lg" className="w-full" disabled={!!preview.error && !preview.taken}>Xác nhận đặt sân</SubmitButton>
            <p className="text-center text-xs text-muted-foreground">Bằng việc đặt sân, bạn đồng ý với <Link href="/page/terms" className="underline">điều khoản</Link> và nội quy của cơ sở.</p>
          </CardContent>
        </Card>
      </aside>
    </form>
  );
}
