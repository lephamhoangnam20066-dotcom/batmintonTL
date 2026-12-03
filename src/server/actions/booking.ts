"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertUser } from "../auth/guards";
import { getCurrentUser } from "../auth/session";
import { AppError, SlotTakenError } from "../errors";
import { failFrom, idString, parseForm, runAction, runParsed, type ActionState } from "./helpers";
import { cancelBooking, cancelBookingByVenue, checkInBooking, collectPayment, completeBooking, confirmBooking, createBooking, createOwnerBooking, markNoShow, previewBooking, rejectBooking, type BookingPreview } from "../services/booking";
import { parseHHmm } from "@/lib/time";
import type { Alternative } from "../services/alternatives";

const bookingSchema = z.object({
  venueId: idString, courtId: idString,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ"),
  start: z.string().regex(/^\d{2}:\d{2}$/, "Giờ không hợp lệ"),
  dur: z.coerce.number().int().min(15).max(720),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "DEMO_GATEWAY"], { error: "Vui lòng chọn phương thức thanh toán" }),
  promoCode: z.string().trim().max(40).optional(),
  contactName: z.string().trim().min(2, "Vui lòng nhập họ tên").max(80),
  contactPhone: z.string().trim().min(8, "Vui lòng nhập số điện thoại").max(20),
  contactEmail: z.preprocess((v) => (v === "" ? undefined : v), z.email("Email không hợp lệ").optional()),
  note: z.string().trim().max(300).optional(),
});

/** Đọc các trường dịch vụ dạng `svc_<id>` = số lượng. */
function readServices(fd: FormData): Array<{ serviceId: string; quantity: number }> {
  const out: Array<{ serviceId: string; quantity: number }> = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("svc_") || typeof v !== "string") continue;
    const qty = Math.floor(Number(v));
    if (qty > 0 && /^[0-9a-f-]{36}$/.test(k.slice(4))) out.push({ serviceId: k.slice(4), quantity: Math.min(qty, 20) });
  }
  return out;
}

export interface BookingActionState extends ActionState<{ alternatives?: Alternative[] }> {}

export async function createBookingAction(_p: BookingActionState, fd: FormData): Promise<BookingActionState> {
  const parsed = parseForm(bookingSchema, fd);
  if (!parsed.ok) return parsed.state;
  const d = parsed.data;
  let code: string;
  try {
    const user = await assertUser();
    const created = await createBooking(user, {
      venueId: d.venueId, courtId: d.courtId, date: d.date, startMinute: parseHHmm(d.start), durationMinutes: d.dur, services: readServices(fd), paymentMethod: d.paymentMethod,
      promoCode: d.promoCode || undefined, contactName: d.contactName, contactPhone: d.contactPhone, contactEmail: d.contactEmail, note: d.note,
    });
    code = created.code;
  } catch (e) {
    if (e instanceof SlotTakenError) return { ...failFrom(e, fd), data: { alternatives: (e.details?.alternatives as Alternative[]) ?? [] } };
    return failFrom(e, fd);
  }
  revalidatePath("/account/bookings");
  redirect(`/account/bookings/${code}?new=1`);
}

/** Xem trước tổng tiền + áp mã (không ghi gì). */
export async function previewBookingAction(input: { venueId: string; courtId: string; date: string; start: string; dur: number; services: Array<{ serviceId: string; quantity: number }>; promoCode?: string }): Promise<BookingPreview> {
  const user = await getCurrentUser();
  const parsed = z.object({ venueId: idString, courtId: idString, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: z.string().regex(/^\d{2}:\d{2}$/), dur: z.number().int().min(15).max(720), promoCode: z.string().max(40).optional(), services: z.array(z.object({ serviceId: idString, quantity: z.number().int().min(0).max(20) })).max(10) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dữ liệu không hợp lệ." };
  try {
    return await previewBooking(user?.id ?? null, { ...parsed.data, startMinute: parseHHmm(parsed.data.start), durationMinutes: parsed.data.dur });
  } catch (e) {
    return { ok: false, error: e instanceof AppError ? e.message : "Không tính được giá. Vui lòng thử lại." };
  }
}

/* ------------------------------ khách hàng ------------------------------ */
export async function cancelBookingAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(fd, async () => {
    const r = await cancelBooking(await assertUser(), idString.parse(fd.get("id")), String(fd.get("reason") ?? "").slice(0, 200));
    revalidatePath("/account/bookings");
    return r.refunded > 0 ? `Đã hủy đơn. Hoàn ${r.refunded.toLocaleString("vi-VN")}₫ (${r.percent}%).` : "Đã hủy đơn.";
  });
}

/* ------------------------------ chủ sân / nhân viên ------------------------------ */
const refresh = () => { revalidatePath("/owner", "layout"); };
const withReason = (fd: FormData) => String(fd.get("reason") ?? "");
export async function confirmBookingAction(_p: ActionState, fd: FormData): Promise<ActionState> { return runAction(fd, async () => { await confirmBooking(await assertUser(), idString.parse(fd.get("id"))); refresh(); return "Đã xác nhận đơn."; }); }
export async function rejectBookingAction(_p: ActionState, fd: FormData): Promise<ActionState> { return runAction(fd, async () => { await rejectBooking(await assertUser(), idString.parse(fd.get("id")), withReason(fd)); refresh(); return "Đã từ chối đơn và báo cho khách."; }); }
export async function cancelByVenueAction(_p: ActionState, fd: FormData): Promise<ActionState> { return runAction(fd, async () => { await cancelBookingByVenue(await assertUser(), idString.parse(fd.get("id")), withReason(fd)); refresh(); return "Đã hủy đơn và hoàn tiền cho khách."; }); }
export async function checkInAction(_p: ActionState, fd: FormData): Promise<ActionState> { return runAction(fd, async () => { await checkInBooking(await assertUser(), idString.parse(fd.get("id"))); refresh(); return "Đã check-in."; }); }
export async function completeAction(_p: ActionState, fd: FormData): Promise<ActionState> { return runAction(fd, async () => { await completeBooking(await assertUser(), idString.parse(fd.get("id"))); refresh(); return "Đã hoàn thành lượt chơi."; }); }
export async function noShowAction(_p: ActionState, fd: FormData): Promise<ActionState> { return runAction(fd, async () => { await markNoShow(await assertUser(), idString.parse(fd.get("id"))); refresh(); return "Đã ghi nhận khách không đến."; }); }
export async function collectPaymentAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(fd, async () => { const m = fd.get("method") === "BANK_TRANSFER" ? "BANK_TRANSFER" : "CASH"; await collectPayment(await assertUser(), idString.parse(fd.get("id")), m); refresh(); return "Đã ghi nhận thanh toán."; });
}

const ownerBookingSchema = z.object({
  venueId: idString, courtId: idString, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Chọn ngày"), start: z.string().regex(/^\d{2}:\d{2}$/), dur: z.coerce.number().int().min(15).max(720),
  contactName: z.string().trim().min(2, "Nhập tên khách"), contactPhone: z.string().trim().min(8, "Nhập số điện thoại khách"), note: z.string().trim().max(300).optional(), collectNow: z.preprocess((v) => v === "on", z.boolean()),
});
export async function createOwnerBookingAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  return runParsed(ownerBookingSchema, fd, async (d) => {
    const b = await createOwnerBooking(await assertUser(), { venueId: d.venueId, courtId: d.courtId, date: d.date, startMinute: parseHHmm(d.start), durationMinutes: d.dur, paymentMethod: "CASH", contactName: d.contactName, contactPhone: d.contactPhone, note: d.note, collectNow: d.collectNow });
    refresh();
    return `Đã tạo đơn ${b.code} (${b.totalAmount.toLocaleString("vi-VN")}₫).`;
  });
}
