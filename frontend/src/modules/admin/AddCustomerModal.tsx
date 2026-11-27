/**
 * `AddCustomerModal` — modal thêm / sửa hồ sơ khách hàng.
 *
 * <p>Tách riêng khỏi `AdminCustomerVehicles.tsx` để tái sử dụng được cho màn
 * khác (VD: khi tiếp nhận xe gặp khách chưa có hồ sơ).
 */
import { useState, type FormEvent } from "react";
import { IconClose, IconNote } from "../../components/icons";
import Button from "../../components/Button";
import Input from "../../components/Input";
import { useToast } from "../../components/Toast";
import { customerVehicleApi } from "../../api/endpoints/customerVehicle";
import type { CustomerResponse } from "../../api/types";

export function emptyCustomerForm() {
  return {
    fullName: "",
    phone: "",
    email: "",
    address: "",
    notes: "",
  };
}

export type CustomerFormState = ReturnType<typeof emptyCustomerForm>;

/** Chuyển dữ liệu khách hàng đang có về giá trị form để sửa. */
export function customerToForm(c: CustomerResponse): CustomerFormState {
  return {
    fullName: c.fullName ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    address: c.address ?? "",
    notes: c.notes ?? "",
  };
}

export default function AddCustomerModal({
  /** Khách hàng đang sửa — bỏ trống nghĩa là thêm mới. */
  customer,
  onClose,
  onSaved,
}: {
  customer?: CustomerResponse | null;
  onClose: () => void;
  onSaved?: (customer: CustomerResponse) => void;
}) {
  const t = useToast();
  const isEdit = !!customer;
  const [form, setForm] = useState<CustomerFormState>(() =>
    customer ? customerToForm(customer) : emptyCustomerForm(),
  );
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) {
      t.error("Vui lòng nhập họ tên khách hàng");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      };
      const saved = isEdit
        ? await customerVehicleApi.updateCustomer(customer!.id, payload)
        : await customerVehicleApi.createCustomer({ ...payload, isActive: true });
      t.success(
        isEdit
          ? `Đã cập nhật hồ sơ khách hàng ${saved.fullName}`
          : "Đã tạo hồ sơ khách hàng thành công",
      );
      onSaved?.(saved);
      onClose();
    } catch (err) {
      t.error((err as Error).message || "Không thể tạo hồ sơ khách hàng");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-ink/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={submit}
        className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-ink/10 pb-3">
          <h3 className="text-lg font-bold">
            {isEdit
              ? "Cập nhật hồ sơ khách hàng"
              : "Thêm hồ sơ khách hàng"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-bgsoft"
            aria-label="Đóng"
          >
            <IconClose size={18} />
          </button>
        </div>
        <Input
          label="Họ và tên *"
          placeholder="VD: Nguyễn Minh Tuấn"
          value={form.fullName}
          onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          required
        />
        <div className="grid sm:grid-cols-2 gap-3">
          <Input
            label="Số điện thoại"
            placeholder="VD: 0909123456"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <Input
            label="Email"
            type="email"
            placeholder="tuan@example.com"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </div>
        <Input
          label="Địa chỉ"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
        />
        <Input
          label="Ghi chú"
          leftIcon={<IconNote size={16} />}
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Đang lưu..." : isEdit ? "Lưu thay đổi" : "Lưu khách hàng"}
          </Button>
        </div>
      </form>
    </div>
  );
}
