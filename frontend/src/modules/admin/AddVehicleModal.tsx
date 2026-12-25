/**
 * `AddVehicleModal` - modal thêm / sửa phương tiện, dùng chung.
 *
 * <p>Trước đây form này nằm riêng trong trang "Hồ sơ Xe & KH"
 * (`AdminCustomerVehicles.tsx`). Nhân viên xưởng gặp xe lạ khi tiếp nhận phải
 * quay lại trang đó để thêm - mất thời gian và dễ nhầm. Tách thành component
 * để màn "Lịch hẹn xưởng" mở được ngay tại chỗ.
 *
 * <p>Dùng cho cả 2 chế độ:
 *  - `vehicle` = undefined → thêm mới (POST /api/vehicles)
 *  - `vehicle` có giá trị    → sửa (PUT /api/vehicles/{id})
 */
import { useState, type FormEvent } from "react";
import { IconClose } from "../../components/icons";
import Button from "../../components/Button";
import Input from "../../components/Input";
import { useToast } from "../../components/Toast";
import { customerVehicleApi } from "../../api/endpoints/customerVehicle";
import type { VehicleResponse } from "../../api/types";
import { VEHICLE_BRAND_LIST, VEHICLE_BRAND_MODELS } from "../../utils/damagePricing";
import {
  normalizeLicensePlate,
  normalizeVehicleName,
  normalizeVin,
} from "../../utils/vehicleData";

/** Giá trị mặc định của form - dùng chung cho cả 2 nơi mở modal. */
export function emptyVehicleForm(
  licensePlate = "",
  make = "",
  model = "",
) {
  return {
    licensePlate,
    make: make.trim() ? normalizeVehicleName(make) : "Toyota",
    model: model.trim() ? normalizeVehicleName(model) : "",
    modelYear: 2023,
    trim: "",
    color: "Trắng",
    fuelType: "Xăng",
    transmission: "Tự động",
    odometerKm: 15000,
    vin: "",
    notes: "",
  };
}

export type VehicleFormState = ReturnType<typeof emptyVehicleForm>;

/** Chuyển dữ liệu xe đang có về giá trị form để sửa. */
export function vehicleToForm(v: VehicleResponse): VehicleFormState {
  return {
    licensePlate: v.licensePlate ?? "",
    make: v.make ?? "",
    model: v.model ?? "",
    modelYear: v.modelYear ?? new Date().getFullYear(),
    trim: v.trim ?? "",
    color: v.color ?? "",
    fuelType: v.fuelType ?? "",
    transmission: v.transmission ?? "",
    odometerKm: v.odometerKm ?? 0,
    vin: v.vin ?? "",
    notes: v.notes ?? "",
  };
}

export default function AddVehicleModal({
  /** Xe đang sửa - bỏ trống nghĩa là thêm mới. */
  vehicle,
  /** Biển số điền sẵn (VD: biển số của lịch hẹn đang tiếp nhận). */
  defaultLicensePlate = "",
  /** Hãng xe điền sẵn từ lịch hẹn / AI (VD: Mercedes-Benz, Toyota). */
  defaultMake = "",
  /** Dòng xe điền sẵn từ lịch hẹn / AI (VD: C200, Vios). */
  defaultModel = "",
  onClose,
  /** Nhận về xe vừa tạo/cập nhật - parent dùng để chọn luôn xe đó. */
  onCreated,
}: {
  vehicle?: VehicleResponse | null;
  defaultLicensePlate?: string;
  defaultMake?: string;
  defaultModel?: string;
  onClose: () => void;
  onCreated?: (vehicle: VehicleResponse) => void;
}) {
  const t = useToast();
  const isEdit = !!vehicle;
  const [form, setForm] = useState<VehicleFormState>(() =>
    vehicle
      ? vehicleToForm(vehicle)
      : emptyVehicleForm(defaultLicensePlate, defaultMake, defaultModel),
  );
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.licensePlate.trim() || !form.make.trim() || !form.model.trim()) {
      t.error("Vui lòng nhập biển số, hãng xe và dòng xe");
      return;
    }
    const vin = form.vin.trim();
    if (vin && vin.length !== 17) {
      t.error("Số khung VIN phải đúng 17 ký tự (hoặc để trống)");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        // Chuẩn hoá theo quy ước chung (utils/vehicleData.ts): "30a123.45" →
        // "30A-12345", "toyota" → "Toyota". Backend chuẩn hoá lại lần nữa.
        licensePlate: normalizeLicensePlate(form.licensePlate),
        make: normalizeVehicleName(form.make),
        model: normalizeVehicleName(form.model),
        modelYear: Number(form.modelYear) || undefined,
        trim: form.trim.trim() || null,
        color: form.color.trim() || null,
        fuelType: form.fuelType.trim() || null,
        transmission: form.transmission.trim() || null,
        odometerKm: Number(form.odometerKm) || 0,
        vin: vin.length === 17 ? normalizeVin(vin) : null,
        notes: form.notes.trim() || null,
      };
      const saved = isEdit
        ? await customerVehicleApi.updateVehicle(vehicle!.id, payload)
        : await customerVehicleApi.createVehicle({ ...payload, isActive: true });
      t.success(
        isEdit
          ? `Đã cập nhật hồ sơ xe ${saved.licensePlate}`
          : "Đã thêm hồ sơ xe mới vào customer-vehicle-service",
      );
      onCreated?.(saved);
      onClose();
    } catch (err) {
      t.error((err as Error).message || "Không thể tạo xe");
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
            {isEdit ? "Cập nhật phương tiện" : "Thêm phương tiện mới"}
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
        <div className="grid sm:grid-cols-2 gap-3">
          <Input
            label="Biển số xe *"
            placeholder="VD: 51K-888.99 hoặc 51k88899"
            value={form.licensePlate}
            onChange={(e) =>
              setForm({ ...form, licensePlate: e.target.value })
            }
            onBlur={() =>
              setForm((f) => ({
                ...f,
                licensePlate: normalizeLicensePlate(f.licensePlate),
              }))
            }
            hint="Tự chuẩn hoá về dạng 51K-88899"
            required
          />
          <Input
            label="Hãng xe (Make) *"
            placeholder="VD: Toyota, Mazda, VinFast"
            list="add-vehicle-brands"
            value={form.make}
            onChange={(e) => setForm({ ...form, make: e.target.value })}
            required
          />
          <datalist id="add-vehicle-brands">
            {VEHICLE_BRAND_LIST.map((b) => <option key={b} value={b} />)}
          </datalist>
          <Input
            label="Dòng xe (Model) *"
            placeholder="VD: Corolla Cross, CX-5"
            list="add-vehicle-models"
            value={form.model}
            onChange={(e) => setForm({ ...form, model: e.target.value })}
            required
          />
          <datalist id="add-vehicle-models">
            {(VEHICLE_BRAND_MODELS[form.make.trim()] ?? []).map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <Input
            label="Phiên bản (Trim)"
            placeholder="VD: 1.8V, Premium"
            value={form.trim}
            onChange={(e) => setForm({ ...form, trim: e.target.value })}
          />
          <Input
            label="Năm sản xuất"
            type="number"
            value={String(form.modelYear)}
            onChange={(e) =>
              setForm({ ...form, modelYear: Number(e.target.value) })
            }
          />
          <Input
            label="Số ODO hiện tại (km)"
            type="number"
            value={String(form.odometerKm)}
            onChange={(e) =>
              setForm({ ...form, odometerKm: Number(e.target.value) })
            }
          />
          <Input
            label="Màu sơn"
            value={form.color}
            onChange={(e) => setForm({ ...form, color: e.target.value })}
          />
          <Input
            label="Số khung VIN (17 ký tự, tuỳ chọn)"
            value={form.vin}
            onChange={(e) => setForm({ ...form, vin: e.target.value })}
          />
        </div>
        <Input
          label="Ghi chú"
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" disabled={busy}>
            {busy
              ? "Đang lưu..."
              : isEdit
                ? "Lưu thay đổi"
                : "Lưu phương tiện"}
          </Button>
        </div>
      </form>
    </div>
  );
}
