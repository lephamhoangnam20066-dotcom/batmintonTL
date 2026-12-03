"use client";

import { ActionButton, ActionForm, FFCheckbox, FFInput, FFSelect, FFTextarea } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { deleteFaqAction, retryEmailAction, saveFaqAction, savePageAction, saveSettingAction } from "@/server/actions/admin-tools";

import { FAQ_CATEGORIES } from "@/lib/faq";

export function PageDialog({ page }: { page?: { slug: string; title: string; body: string; isPublished: boolean } }) {
  return (
    <Dialog>
      <DialogTrigger asChild>{page ? <Button size="sm" variant="outline">Sửa</Button> : <Button>Tạo trang</Button>}</DialogTrigger>
      <DialogContent title={page ? `Sửa trang /page/${page.slug}` : "Tạo trang tĩnh"} description="Nội dung viết bằng Markdown rút gọn: # tiêu đề, **đậm**, *nghiêng*, danh sách “- ”, liên kết [chữ](https://…). Không hỗ trợ chèn HTML.">
        <ActionForm action={savePageAction} submit="Lưu trang">
          <FFInput name="slug" label="Đường dẫn" required defaultValue={page?.slug} readOnly={!!page} hint="Chữ thường không dấu, số, gạch nối" />
          <FFInput name="title" label="Tiêu đề" required defaultValue={page?.title} maxLength={120} />
          <FFTextarea name="body" label="Nội dung" required rows={12} defaultValue={page?.body} />
          <FFCheckbox name="isPublished" label="Hiển thị công khai" defaultChecked={page?.isPublished ?? true} />
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function FaqDialog({ item }: { item?: { id: string; category: string; question: string; answer: string; sortOrder: number; isPublished: boolean } }) {
  return (
    <Dialog>
      <DialogTrigger asChild>{item ? <Button size="sm" variant="outline">Sửa</Button> : <Button>Thêm câu hỏi</Button>}</DialogTrigger>
      <DialogContent title={item ? "Sửa câu hỏi" : "Thêm câu hỏi thường gặp"}>
        <ActionForm action={saveFaqAction} submit="Lưu">
          {item && <input type="hidden" name="id" value={item.id} />}
          <FFSelect name="category" label="Nhóm" defaultValue={item?.category ?? "general"} options={FAQ_CATEGORIES.map(([v, l]) => ({ value: v, label: l }))} />
          <FFInput name="question" label="Câu hỏi" required defaultValue={item?.question} maxLength={200} />
          <FFTextarea name="answer" label="Câu trả lời" required rows={5} defaultValue={item?.answer} maxLength={3000} />
          <FFInput name="sortOrder" label="Thứ tự" type="number" min={0} max={9999} defaultValue={item?.sortOrder ?? 0} />
          <FFCheckbox name="isPublished" label="Hiển thị công khai" defaultChecked={item?.isPublished ?? true} />
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export const DeleteFaqButton = ({ id }: { id: string }) => <ActionButton action={deleteFaqAction} fields={{ id }} confirm="Xóa câu hỏi này?" variant="ghost">Xóa</ActionButton>;
export const RetryEmailButton = ({ id }: { id: string }) => <ActionButton action={retryEmailAction} fields={{ id }} variant="outline">Gửi lại</ActionButton>;

export function SettingForm({ def }: { def: { key: string; label: string; hint: string; min: number; max: number; value: number | null } }) {
  return (
    <ActionForm action={saveSettingAction} submit="Lưu" className="space-y-2">
      <input type="hidden" name="key" value={def.key} />
      <FFInput name="value" label={def.label} type="number" min={def.min} max={def.max} step={1} required defaultValue={def.value ?? ""} hint={`${def.hint} Khoảng cho phép: ${def.min}–${def.max}.`} />
    </ActionForm>
  );
}
