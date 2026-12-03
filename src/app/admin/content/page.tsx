import type { Metadata } from "next";
import Link from "next/link";
import { DeleteFaqButton, FaqDialog, PageDialog } from "@/components/admin/content-forms";
import { FAQ_CATEGORIES } from "@/lib/faq";
import { Alert, Badge, Card, PageHeader, Table, Td, Th } from "@/components/ui/primitives";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { hasRole } from "@/lib/session-types";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Quản lý nội dung" };
export const dynamic = "force-dynamic";

export default async function AdminContent({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [sp, user] = await Promise.all([searchParams, requireAdmin()]);
  if (!hasRole(user, "ADMIN", "SUPER_ADMIN", "SUPPORT")) return <Alert tone="danger">Bạn không có quyền xem nội dung.</Alert>;
  const canEdit = hasRole(user, "ADMIN", "SUPER_ADMIN");
  const tab = sp.tab === "faq" ? "faq" : "pages";
  const [pages, faqs] = await Promise.all([db.staticPage.findMany({ orderBy: { slug: "asc" } }), db.faqItem.findMany({ orderBy: [{ category: "asc" }, { sortOrder: "asc" }] })]);
  const chip = (active: boolean) => cn("rounded-full border px-4 py-1.5 text-sm font-semibold", active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-surface");
  return (
    <>
      <PageHeader title="Quản lý nội dung" description="Trang tĩnh (điều khoản, chính sách…) và câu hỏi thường gặp hiển thị cho khách." actions={canEdit ? (tab === "faq" ? <FaqDialog /> : <PageDialog />) : undefined} />
      {!canEdit && <Alert tone="info" className="mb-4">Tài khoản hỗ trợ chỉ xem; chỉnh sửa do quản trị viên thực hiện.</Alert>}
      <nav aria-label="Loại nội dung" className="mb-4 flex gap-2"><Link href="/admin/content" className={chip(tab === "pages")} aria-current={tab === "pages" ? "true" : undefined}>Trang tĩnh ({pages.length})</Link><Link href="/admin/content?tab=faq" className={chip(tab === "faq")} aria-current={tab === "faq" ? "true" : undefined}>Câu hỏi thường gặp ({faqs.length})</Link></nav>
      {tab === "pages" ? (
        <Card className="overflow-hidden"><Table><thead><tr><Th>Đường dẫn</Th><Th>Tiêu đề</Th><Th>Trạng thái</Th><Th>Cập nhật</Th>{canEdit && <Th />}</tr></thead>
          <tbody>{pages.map((p) => <tr key={p.slug}><Td className="font-mono text-sm"><Link href={`/page/${p.slug}`} className="text-primary hover:underline" target="_blank">/page/{p.slug}</Link></Td><Td>{p.title}</Td><Td><Badge tone={p.isPublished ? "success" : "neutral"}>{p.isPublished ? "Công khai" : "Ẩn"}</Badge></Td><Td className="whitespace-nowrap text-sm">{p.updatedAt.toLocaleDateString("vi-VN")}</Td>{canEdit && <Td className="text-right"><PageDialog page={p} /></Td>}</tr>)}</tbody></Table></Card>
      ) : (
        <Card className="overflow-hidden"><Table><thead><tr><Th>Nhóm</Th><Th>Câu hỏi</Th><Th>Thứ tự</Th><Th>Trạng thái</Th>{canEdit && <Th />}</tr></thead>
          <tbody>{faqs.map((f) => <tr key={f.id} className="align-top"><Td className="text-sm">{FAQ_CATEGORIES.find(([c]) => c === f.category)?.[1] ?? f.category}</Td><Td className="max-w-md text-sm"><span className="font-medium">{f.question}</span><span className="line-clamp-2 block text-muted-foreground">{f.answer}</span></Td><Td>{f.sortOrder}</Td><Td><Badge tone={f.isPublished ? "success" : "neutral"}>{f.isPublished ? "Công khai" : "Ẩn"}</Badge></Td>{canEdit && <Td><div className="flex justify-end gap-1.5"><FaqDialog item={f} /><DeleteFaqButton id={f.id} /></div></Td>}</tr>)}</tbody></Table></Card>
      )}
    </>
  );
}
