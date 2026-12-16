import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  IconCamera,
  IconUpload,
  IconSparkles,
  IconCheck,
  IconArrowRight,
  IconWarning,
  IconCar,
  IconClose,
} from "../../components/icons";
import Card from "../../components/Card";
import Button from "../../components/Button";
import Badge from "../../components/Badge";
import { damageApi } from "../../api/endpoints/ai";
import type {
  DetectionResponse,
  PerImageDetectionResult,
  Severity,
} from "../../api/endpoints/ai";
import { normalizeAiLink } from "../../utils/links";
import InlineBookingForm, {
  type ServiceQuoteOverride,
} from "./InlineBookingForm";
import {
  buildShortRepairNoteFromReport,
  buildSymptomSummaryFromReport,
  extractReportImagesBase64,
  isUuid,
  resolveDbRecommendedServices,
  VEHICLE_BRAND_LIST,
  VEHICLE_BRAND_MODELS,
} from "../../utils/damagePricing";

type Tone = "primary" | "warning" | "accent" | "default";

const severityTone: Record<Severity, Tone> = {
  low: "primary",
  medium: "warning",
  high: "accent",
};

const CLASS_LABEL_VI: Record<string, string> = {
  dent: "Móp méo thân vỏ (Dent)",
  scratch: "Trầy xước sơn (Scratch)",
  crack: "Nứt vỡ thân vỏ / cản (Crack)",
  "glass shatter": "Nứt / Vỡ kính xe (Glass Shatter)",
  "lamp broken": "Vỡ / Hư hỏng cụm đèn (Lamp Broken)",
  "tire flat": "Xẹp lốp / Hư hỏng lốp (Tire Flat)",
  glass_damage: "Vỡ kính (Glass)",
  lamp_damage: "Hư đèn (Lamp)",
  tire_damage: "Hư lốp (Tire)",
  rust: "Rỉ sét (Rust)",
  deformation: "Biến dạng khung (Deformation)",
};

const CLASS_COLOR_HEX: Record<string, string> = {
  dent: "#ffd700",
  scratch: "#ff8c00",
  crack: "#e60000",
  "glass shatter": "#00c8ff",
  "lamp broken": "#3b82f6",
  "tire flat": "#ef4444",
  glass_damage: "#00c8ff",
  lamp_damage: "#b432c8",
  tire_damage: "#32b432",
  rust: "#a05a1e",
  deformation: "#dc00b4",
};

function labelVi(className: string, apiLabelVi?: string): string {
  if (apiLabelVi && apiLabelVi.trim()) return apiLabelVi;
  return CLASS_LABEL_VI[className] ?? className;
}

function formatVND(amount?: number): string {
  if (amount === undefined || amount === null) return "0 VNĐ";
  return `${amount.toLocaleString("vi-VN")} VNĐ`;
}

function classColor(className: string): string {
  return CLASS_COLOR_HEX[className] ?? "#00c8ff";
}

function overallTone(severity: DetectionResponse["overall_severity"]): Tone {
  switch (severity) {
    case "critical":
    case "high":
      return "accent";
    case "medium":
      return "warning";
    case "low":
      return "primary";
    case "none":
    default:
      return "default";
  }
}

const MAX_UPLOAD_IMAGES = 5;

const SEVERITY_RANK: Record<DetectionResponse["overall_severity"], number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export default function DamageUpload() {
  const [stage, setStage] = useState<"upload" | "analyzing" | "result">("upload");
  const [previews, setPreviews] = useState<string[]>([]);
  const [result, setResult] = useState<DetectionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickedFiles, setPickedFiles] = useState<File[]>([]);
  const [activeImageIdx, setActiveImageIdx] = useState<number>(0);
  const [vehicleBrand, setVehicleBrand] = useState<string>("");
  const [vehicleModel, setVehicleModel] = useState<string>("");
  const [viewMode, setViewMode] = useState<"annotated" | "original">("annotated");
  const [showBoxesOnOriginal, setShowBoxesOnOriginal] = useState<boolean>(true);
  const [showBookingForm, setShowBookingForm] = useState<boolean>(false);

  function readFileAsBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const idx = dataUrl.indexOf(",");
        resolve(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl);
      };
      reader.onerror = () => reject(new Error("Không đọc được file ảnh."));
      reader.readAsDataURL(file);
    });
  }

  function probeImageFile(file: File): Promise<{ file: File; url: string }> {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith("image/")) {
        reject(new Error(`"${file.name}" không phải file ảnh hợp lệ (JPG, PNG, WEBP).`));
        return;
      }
      if (file.size === 0) {
        reject(new Error(`"${file.name}" là file ảnh trống.`));
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        reject(new Error(`"${file.name}" vượt quá 10MB.`));
        return;
      }
      const url = URL.createObjectURL(file);
      const probe = new Image();
      probe.onload = () => {
        if (probe.naturalWidth < 64 || probe.naturalHeight < 64) {
          URL.revokeObjectURL(url);
          reject(
            new Error(
              `"${file.name}" có độ phân giải quá nhỏ (${probe.naturalWidth}×${probe.naturalHeight} px). Tối thiểu 64×64 px.`,
            ),
          );
          return;
        }
        resolve({ file, url });
      };
      probe.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`"${file.name}" bị hỏng hoặc không đọc được.`));
      };
      probe.src = url;
    });
  }

  async function fileFingerprint(file: File): Promise<string> {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      try {
        const buf = await file.arrayBuffer();
        const hashBuf = await crypto.subtle.digest("SHA-256", buf);
        const hex = Array.from(new Uint8Array(hashBuf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        return `sha256:${hex}`;
      } catch {
        // Fallback metadata nếu trình duyệt không hỗ trợ crypto.subtle
      }
    }
    return `meta:${file.name}:${file.size}:${file.lastModified}`;
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (fileList.length === 0) return;

    const existingHashes = new Set(await Promise.all(pickedFiles.map(fileFingerprint)));
    const uniqueFiles: File[] = [];
    const duplicateNames: string[] = [];

    for (const file of fileList) {
      const fp = await fileFingerprint(file);
      if (existingHashes.has(fp)) {
        duplicateNames.push(file.name);
        continue;
      }
      existingHashes.add(fp);
      uniqueFiles.push(file);
    }

    const errors: string[] = [];
    if (duplicateNames.length > 0) {
      errors.push(
        `Đã bỏ qua ${duplicateNames.length} ảnh trùng lặp (${duplicateNames.join(", ")}). Vui lòng chọn ảnh khác.`,
      );
    }

    if (uniqueFiles.length === 0) {
      setError(errors.join(" "));
      return;
    }

    const remaining = MAX_UPLOAD_IMAGES - pickedFiles.length;
    if (remaining <= 0) {
      setError(`Bạn chỉ có thể tải lên tối đa ${MAX_UPLOAD_IMAGES} ảnh mỗi lần phân tích.`);
      return;
    }

    const toProcess = uniqueFiles.slice(0, remaining);
    if (uniqueFiles.length > remaining) {
      errors.push(`Chỉ giữ ${remaining} ảnh đầu tiên (tối đa ${MAX_UPLOAD_IMAGES} ảnh/lần).`);
    }

    const settled = await Promise.allSettled(toProcess.map(probeImageFile));
    const acceptedFiles: File[] = [];
    const acceptedUrls: string[] = [];
    for (const item of settled) {
      if (item.status === "fulfilled") {
        acceptedFiles.push(item.value.file);
        acceptedUrls.push(item.value.url);
      } else {
        errors.push(item.reason instanceof Error ? item.reason.message : "File ảnh không hợp lệ.");
      }
    }

    if (acceptedFiles.length > 0) {
      setPickedFiles((prev) => [...prev, ...acceptedFiles]);
      setPreviews((prev) => [...prev, ...acceptedUrls]);
    }
    setError(errors.length > 0 ? errors.join(" ") : null);
  };

  const removePickedAt = (idx: number) => {
    setPreviews((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target);
      return prev.filter((_, i) => i !== idx);
    });
    setPickedFiles((prev) => prev.filter((_, i) => i !== idx));
    setError(null);
  };

  const handleAnalyze = async () => {
    if (pickedFiles.length === 0) return;
    const cleanBrand = vehicleBrand.trim();
    const cleanModel = vehicleModel.trim();
    if (!cleanBrand || !cleanModel) {
      setError(
        "Vui lòng nhập đầy đủ Hãng xe và Dòng xe (bắt buộc) trước khi phân tích hư hỏng.",
      );
      return;
    }
    setStage("analyzing");
    setError(null);
    setActiveImageIdx(0);
    const effectiveBrand = `${cleanBrand} ${cleanModel}`;
    const effectiveSegment = undefined;

    try {
      const perFileOutputs = await Promise.all(
        pickedFiles.map(async (file, idx) => {
          const b64 = await readFileAsBase64(file).catch(() => "");
          const [res, validation] = await Promise.all([
            damageApi.upload(file, 0.25, effectiveBrand, effectiveSegment),
            b64
              ? damageApi.validateVehicleImage(b64).catch(() => null)
              : Promise.resolve(null),
          ]);
          return { idx, file, res, validation };
        }),
      );

      const skippedNotes: string[] = [];
      const validEntries: typeof perFileOutputs = [];
      for (const item of perFileOutputs) {
        if (item.validation && item.validation.is_vehicle === false) {
          const subject = item.validation.detected_subject || "đối tượng không phải ô tô";
          skippedNotes.push(`Ảnh #${item.idx + 1} (${subject})`);
          continue;
        }
        if (
          item.validation &&
          item.validation.is_clear_enough === false &&
          item.res.num_detections === 0
        ) {
          item.res.validation_message =
            item.validation.reason_vi ||
            "Ảnh hơi mờ hoặc thiếu sáng nên AI chưa phát hiện rõ vết hư hỏng.";
        }
        validEntries.push(item);
      }

      if (validEntries.length === 0) {
        setError(
          `Không có ảnh xe ô tô hợp lệ (${skippedNotes.join(", ")}). Vui lòng chọn ảnh ngoại thất xe ô tô để giám định hư hỏng.`,
        );
        setStage("upload");
        return;
      }

      let merged: DetectionResponse;
      if (validEntries.length === 1) {
        const only = validEntries[0].res;
        const taggedDamages = (only.damages ?? []).map((d) => ({
          ...d,
          image_index: 1,
        }));
        merged = {
          ...only,
          damages: taggedDamages,
          image_count: 1,
          image_results: [
            {
              image_index: 1,
              num_detections: only.num_detections,
              overall_severity: only.overall_severity,
              annotated_image_base64: only.annotated_image_base64,
              image_width: only.image_width,
              image_height: only.image_height,
              summary: only.summary,
              validation_message: only.validation_message,
            },
          ],
        };
        if (skippedNotes.length > 0) {
          merged.summary = `${merged.summary} (Đã bỏ qua ảnh không phải xe: ${skippedNotes.join(", ")}.)`;
        }
      } else {
        const allDamages: DetectionResponse["damages"] = [];
        const imageResults: PerImageDetectionResult[] = [];
        let overallSeverity: DetectionResponse["overall_severity"] = "none";
        let totalAreaCm2 = 0;
        let totalAreaRatio = 0;
        let totalCostVnd = 0;
        let totalMinCost = 0;
        let totalMaxCost = 0;
        let totalProcMs = 0;
        let primaryAnnotated: string | undefined;
        let primaryWidth = validEntries[0].res.image_width;
        let primaryHeight = validEntries[0].res.image_height;

        validEntries.forEach(({ res: r }, pos) => {
          const imgIdx = pos + 1;
          for (const d of r.damages ?? []) {
            allDamages.push({ ...d, image_index: imgIdx });
          }
          imageResults.push({
            image_index: imgIdx,
            num_detections: r.num_detections,
            overall_severity: r.overall_severity,
            annotated_image_base64: r.annotated_image_base64,
            image_width: r.image_width,
            image_height: r.image_height,
            summary: r.summary,
            validation_message: r.validation_message,
          });
          if (SEVERITY_RANK[r.overall_severity] > SEVERITY_RANK[overallSeverity]) {
            overallSeverity = r.overall_severity;
          }
          totalAreaCm2 += r.total_estimated_area_cm2 ?? 0;
          totalAreaRatio += r.total_area_ratio ?? 0;
          totalCostVnd += r.total_estimated_cost_vnd ?? 0;
          totalMinCost += r.total_min_cost_vnd ?? 0;
          totalMaxCost += r.total_max_cost_vnd ?? 0;
          totalProcMs += r.processing_time_ms ?? 0;
          if (!primaryAnnotated && r.annotated_image_base64 && r.num_detections > 0) {
            primaryAnnotated = r.annotated_image_base64;
            primaryWidth = r.image_width;
            primaryHeight = r.image_height;
          }
        });

        if (!primaryAnnotated) {
          primaryAnnotated = validEntries[0].res.annotated_image_base64;
        }

        const first = validEntries[0].res;
        const skippedSuffix =
          skippedNotes.length > 0
            ? ` (Đã bỏ qua ảnh không phải xe: ${skippedNotes.join(", ")}.)`
            : "";

        merged = {
          ...first,
          num_detections: allDamages.length,
          damages: allDamages,
          overall_severity: overallSeverity,
          total_estimated_area_cm2: Number(totalAreaCm2.toFixed(1)),
          total_area_ratio: Number((totalAreaRatio / validEntries.length).toFixed(4)),
          total_estimated_cost_vnd: totalCostVnd,
          total_min_cost_vnd: totalMinCost,
          total_max_cost_vnd: totalMaxCost,
          processing_time_ms: totalProcMs,
          annotated_image_base64: primaryAnnotated,
          image_width: primaryWidth,
          image_height: primaryHeight,
          image_count: validEntries.length,
          image_results: imageResults,
          summary:
            allDamages.length > 0
              ? `Đã phân tích tổng hợp ${validEntries.length} ảnh xe ${effectiveBrand}: phát hiện ${allDamages.length} vùng hư hỏng (tổng ~${totalAreaCm2.toFixed(1)} cm²), mức độ tổng thể ${overallSeverity.toUpperCase()}.${skippedSuffix}`
              : `Đã kiểm tra ${validEntries.length} ảnh xe ${effectiveBrand} nhưng không phát hiện hư hỏng ngoại thất rõ ràng.${skippedSuffix}`,
        };
      }

      if (merged.damages && merged.damages.length > 0) {
        const dbItems = await resolveDbRecommendedServices(
          merged.damages,
          effectiveBrand || merged.vehicle_info,
        );
        if (dbItems.length > 0) {
          merged.recommended_items = dbItems;
          merged.db_pricing_applied = true;
          merged.db_reference_total_vnd = dbItems.reduce(
            (sum, it) => sum + (it.estimated_price_vnd || 0),
            0,
          );
        }
      }

      // Đồng bộ lại previews theo đúng danh sách ảnh hợp lệ để tab Ảnh gốc khớp chỉ số
      if (validEntries.length !== pickedFiles.length) {
        const validSet = new Set(validEntries.map((v) => v.idx));
        setPreviews((prev) => {
          prev.forEach((u, i) => {
            if (!validSet.has(i)) URL.revokeObjectURL(u);
          });
          return prev.filter((_, i) => validSet.has(i));
        });
        setPickedFiles(validEntries.map((v) => v.file));
      }

      setResult(merged);
      setShowBookingForm(false);
      setViewMode(merged.annotated_image_base64 ? "annotated" : "original");
      setStage("result");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Phân tích thất bại. Vui lòng thử lại.",
      );
      setStage("upload");
    }
  };

  const handleReset = () => {
    previews.forEach((u) => URL.revokeObjectURL(u));
    setPreviews([]);
    setPickedFiles([]);
    setActiveImageIdx(0);
    setResult(null);
    setError(null);
    setStage("upload");
    setViewMode("annotated");
    setShowBookingForm(false);
  };

  useEffect(() => {
    return () => {
      previews.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="container-page py-8 md:py-12">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex w-14 h-14 rounded-2xl bg-primary text-white items-center justify-center mb-4">
            <IconCamera size={28} />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold mb-2">
            Phân tích Diện tích Hư hỏng (cm²) & Báo giá theo Dòng xe
          </h1>
          <p className="text-ink-light max-w-lg mx-auto">
            Mô hình YOLOv8-seg tự động đo diện tích thực tế (cm², %, pixel), áp dụng hệ số phân khúc dòng xe và tính chiết khấu combo sửa chữa.
          </p>
        </div>

        {stage === "upload" && (
          <Card>
            <div className="p-6 md:p-10">
              {/* Bắt buộc nhập Hãng xe & Dòng xe trước khi phân tích */}
              <div className="mb-6 p-4 rounded-2xl bg-bgsoft border border-ink/10 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <IconCar size={18} className="text-primary" />
                  <span>
                    Nhập Hãng xe &amp; Dòng xe{" "}
                    <span className="text-red-500">*</span> (bắt buộc để áp dụng đúng bảng giá DB):
                  </span>
                </div>
                <div className="grid sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      Hãng xe <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      list="upload-vehicle-brands"
                      value={vehicleBrand}
                      onChange={(e) => {
                        setVehicleBrand(e.target.value);
                        setError(null);
                      }}
                      placeholder="VD: Toyota, Honda, Mazda, Mercedes-Benz..."
                      className={`w-full h-10 px-3 rounded-xl border bg-white text-xs text-ink outline-none focus:border-primary ${
                        !vehicleBrand.trim()
                          ? "border-amber-400"
                          : "border-ink/15"
                      }`}
                    />
                    <datalist id="upload-vehicle-brands">
                      {VEHICLE_BRAND_LIST.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                      Dòng xe <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      list="upload-vehicle-models"
                      value={vehicleModel}
                      onChange={(e) => {
                        setVehicleModel(e.target.value);
                        setError(null);
                      }}
                      placeholder="VD: Vios, CX-5, C200, VF8, Morning..."
                      className={`w-full h-10 px-3 rounded-xl border bg-white text-xs text-ink outline-none focus:border-primary ${
                        !vehicleModel.trim()
                          ? "border-amber-400"
                          : "border-ink/15"
                      }`}
                    />
                    <datalist id="upload-vehicle-models">
                      {(VEHICLE_BRAND_MODELS[vehicleBrand.trim()] ?? []).map(
                        (m) => (
                          <option key={m} value={m} />
                        ),
                      )}
                    </datalist>
                  </div>
                </div>
              </div>

              <label
                htmlFor="file-upload"
                className="block border-2 border-dashed border-ink/20 rounded-2xl p-8 text-center cursor-pointer hover:bg-bgsoft hover:border-primary transition-colors"
              >
                <IconUpload size={44} className="text-primary mx-auto mb-3" />
                <p className="font-medium mb-1">
                  Nhấn để chọn 1 hoặc nhiều ảnh hư hỏng (tối đa {MAX_UPLOAD_IMAGES} ảnh)
                </p>
                <p className="text-sm text-ink-muted">
                  Hỗ trợ JPG, PNG, WEBP · Tối đa 10MB/ảnh · Có thể chọn thêm nhiều góc chụp
                </p>
                <input
                  id="file-upload"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFile}
                  className="hidden"
                />
              </label>

              {error && (
                <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2">
                  <IconWarning size={16} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {previews.length > 0 && (
                <div className="mt-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-ink">
                      Đã chọn {previews.length}/{MAX_UPLOAD_IMAGES} ảnh
                    </span>
                    {previews.length < MAX_UPLOAD_IMAGES && (
                      <label
                        htmlFor="file-upload"
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        + Thêm ảnh khác
                      </label>
                    )}
                  </div>
                  <div
                    className={`grid gap-3 mb-4 ${
                      previews.length === 1
                        ? "grid-cols-1"
                        : "grid-cols-2 sm:grid-cols-3"
                    }`}
                  >
                    {previews.map((url, idx) => (
                      <div
                        key={url}
                        className={`relative rounded-2xl overflow-hidden bg-bgsoft border border-ink/10 ${
                          previews.length === 1 ? "aspect-video" : "aspect-4/3"
                        }`}
                      >
                        <img
                          src={url}
                          alt={`Ảnh #${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2 left-2 bg-black/70 text-white text-[11px] font-bold px-2 py-0.5 rounded-md">
                          Ảnh #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removePickedAt(idx)}
                          title="Xoá ảnh này"
                          className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                        >
                          <IconClose size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={handleAnalyze}
                      fullWidth
                      disabled={!vehicleBrand.trim() || !vehicleModel.trim()}
                    >
                      <IconSparkles size={16} />
                      {previews.length > 1
                        ? `Phân tích tổng hợp ${previews.length} ảnh & Báo giá ngay`
                        : "Đo diện tích (cm²) & Báo giá theo dòng xe ngay"}
                    </Button>
                    <Button variant="outline" onClick={handleReset}>
                      Chọn lại
                    </Button>
                  </div>
                  {(!vehicleBrand.trim() || !vehicleModel.trim()) && (
                    <p className="text-xs text-amber-700 font-medium mt-2">
                      * Vui lòng nhập đầy đủ <strong>Hãng xe</strong> và{" "}
                      <strong>Dòng xe</strong> ở phía trên để mở nút phân tích.
                    </p>
                  )}
                </div>
              )}

              <div className="mt-6 pt-6 border-t border-ink/10">
                <h3 className="font-semibold text-sm mb-3">
                  Mẹo để đo diện tích (cm²) chính xác nhất
                </h3>
                <ul className="grid sm:grid-cols-2 gap-2 text-sm text-ink-light">
                  {[
                    "Chụp ảnh rõ nét, đủ sáng ở khoảng cách 1 – 1.5m",
                    "Chụp cận cảnh vết trầy xước, móp méo",
                    "Chọn đúng dòng xe để áp dụng đúng hệ số vật tư",
                    "Tránh bóng đổ gắt che vết hư hỏng",
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <span className="w-4 h-4 mt-0.5 rounded-full bg-accent text-ink flex items-center justify-center shrink-0">
                        <IconCheck size={10} />
                      </span>
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        )}

        {stage === "analyzing" && (
          <Card>
            <div className="p-10 text-center">
              {previews.length > 0 && (
                <div
                  className={`grid gap-2 mb-6 max-w-md mx-auto ${
                    previews.length === 1 ? "grid-cols-1" : "grid-cols-3"
                  }`}
                >
                  {previews.map((u, i) => (
                    <div
                      key={u}
                      className="aspect-video rounded-xl overflow-hidden bg-bgsoft border border-ink/10"
                    >
                      <img src={u} alt={`Ảnh #${i + 1}`} className="w-full h-full object-cover" />
                    </div>
                  ))}
                </div>
              )}
              <div className="inline-flex w-16 h-16 rounded-full bg-accent items-center justify-center mb-4 animate-pulse">
                <IconSparkles size={28} className="text-primary" />
              </div>
              <h3 className="font-semibold text-lg mb-2">
                {previews.length > 1
                  ? `AI đang phân tích song song ${previews.length} ảnh & tổng hợp báo giá...`
                  : "AI đang đo diện tích phân đoạn (cm²) & tính giá theo dòng xe..."}
              </h3>
              <p className="text-sm text-ink-light">
                Đang giải mã ONNX mask prototype, quy đổi diện tích cm² và áp dụng hệ số phân khúc xe (~1-3 giây)
              </p>
            </div>
          </Card>
        )}

        {stage === "result" && result && (
          <div className="space-y-5">
            <Card>
              <div className="p-6">
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="font-semibold text-lg">Kết quả phân tích & định giá AI</h2>
                    <Badge tone={overallTone(result.overall_severity)}>
                      Mức độ: {result.overall_severity.toUpperCase()}
                    </Badge>
                    {result.vehicle_info && (
                      <span className="text-xs font-semibold bg-primary/10 text-primary px-2.5 py-1 rounded-lg flex items-center gap-1">
                        <IconCar size={14} />
                        {result.vehicle_info} (Hệ số {result.price_multiplier ?? 1}x)
                      </span>
                    )}
                  </div>
                  <Button variant="outline" size="sm" onClick={handleReset}>
                    Phân tích ảnh khác
                  </Button>
                </div>

                <p className="text-sm text-ink-light mb-4">{result.summary}</p>

                {/* Thanh chuyển đổi chế độ xem */}
                <div className="flex items-center justify-between bg-bgsoft p-1.5 rounded-xl mb-3 flex-wrap gap-2">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setViewMode("annotated")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        viewMode === "annotated"
                          ? "bg-primary text-white shadow-sm"
                          : "text-ink-light hover:text-ink hover:bg-white/50"
                      }`}
                    >
                      🎨 Ảnh AI tô màu diện tích (cm² & VNĐ)
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("original")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        viewMode === "original"
                          ? "bg-primary text-white shadow-sm"
                          : "text-ink-light hover:text-ink hover:bg-white/50"
                      }`}
                    >
                      📷 Ảnh gốc ban đầu
                    </button>
                  </div>

                  {viewMode === "original" && (
                    <label className="flex items-center gap-2 text-xs text-ink-light cursor-pointer select-none px-2">
                      <input
                        type="checkbox"
                        checked={showBoxesOnOriginal}
                        onChange={(e) => setShowBoxesOnOriginal(e.target.checked)}
                        className="rounded text-primary focus:ring-primary"
                      />
                      <span>Hiện khung vị trí</span>
                    </label>
                  )}
                </div>

                {/* Thanh chuyển ảnh khi có nhiều ảnh */}
                {result.image_results && result.image_results.length > 1 && (
                  <div className="flex items-center gap-1.5 mb-3 flex-wrap">
                    <span className="text-xs font-semibold text-ink-muted mr-1">
                      Chọn ảnh ({result.image_results.length}):
                    </span>
                    {result.image_results.map((ir, idx) => (
                      <button
                        key={ir.image_index}
                        type="button"
                        onClick={() => setActiveImageIdx(idx)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                          activeImageIdx === idx
                            ? "bg-primary text-white border-primary shadow-sm"
                            : "bg-white text-ink-light border-ink/15 hover:border-primary/40"
                        }`}
                      >
                        Ảnh #{ir.image_index} ({ir.num_detections} vùng)
                      </button>
                    ))}
                  </div>
                )}

                {/* Khung hiển thị ảnh kết quả */}
                {(() => {
                  const activeImgResult =
                    result.image_results && result.image_results.length > 0
                      ? result.image_results[
                          Math.min(activeImageIdx, result.image_results.length - 1)
                        ]
                      : undefined;
                  const activeAnnotatedB64 =
                    activeImgResult?.annotated_image_base64 ??
                    result.annotated_image_base64;
                  const activeOriginalUrl =
                    previews[
                      Math.min(activeImageIdx, Math.max(0, previews.length - 1))
                    ];
                  const activeImgNumber = activeImgResult?.image_index ?? 1;
                  const activeDamages = result.damages.filter(
                    (d) => (d.image_index ?? 1) === activeImgNumber,
                  );
                  return (
                    <div className="relative rounded-2xl overflow-hidden bg-bgsoft mb-5 border border-ink/10 shadow-sm">
                      {viewMode === "annotated" && activeAnnotatedB64 ? (
                        <div>
                          <img
                            src={`data:image/jpeg;base64,${activeAnnotatedB64}`}
                            alt={`Ảnh phân đoạn tô màu AI #${activeImgNumber}`}
                            className="w-full h-auto block"
                          />
                          <div className="absolute bottom-2 right-2 bg-black/70 backdrop-blur text-white text-[11px] px-2.5 py-1 rounded-md font-mono">
                            YOLOv8s-seg · Ảnh #{activeImgNumber} ·{" "}
                            {activeImgResult?.num_detections ?? result.num_detections}{" "}
                            vùng phân đoạn
                          </div>
                        </div>
                      ) : activeOriginalUrl ? (
                        <div className="relative">
                          <img
                            src={activeOriginalUrl}
                            alt={`Ảnh gốc #${activeImgNumber}`}
                            className="w-full h-auto block"
                          />
                          {showBoxesOnOriginal &&
                            activeDamages.map((d, i) => {
                              const [x1, y1, x2, y2] = d.bbox;
                              const borderColor = classColor(d.class_name);
                              return (
                                <div
                                  key={i}
                                  className="absolute border-2 rounded-md pointer-events-none transition-all"
                                  style={{
                                    borderColor: borderColor,
                                    left: `${x1 * 100}%`,
                                    top: `${y1 * 100}%`,
                                    width: `${(x2 - x1) * 100}%`,
                                    height: `${(y2 - y1) * 100}%`,
                                  }}
                                >
                                  <span
                                    className="absolute -top-5 left-0 text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow"
                                    style={{ backgroundColor: borderColor }}
                                  >
                                    #{i + 1} {labelVi(d.class_name, d.class_label_vi)}
                                  </span>
                                </div>
                              );
                            })}
                        </div>
                      ) : null}
                    </div>
                  );
                })()}

                {/* Bảng chi tiết từng vùng phân đoạn hư hỏng */}
                {result.damages.length === 0 ? (
                  <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-start gap-2.5">
                    <IconCheck size={18} className="mt-0.5 shrink-0" />
                    <div>
                      <div className="font-semibold mb-1">
                        Không phát hiện hư hỏng ngoại thất rõ ràng trên ảnh
                      </div>
                      <p className="text-xs text-emerald-700">
                        {result.validation_message ||
                          "Nếu xe có vết trầy xước nhỏ hoặc khuất góc, hãy chụp cận hơn ở nơi đủ sáng hoặc đặt lịch kiểm tra trực tiếp tại xưởng."}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h3 className="font-semibold text-sm mb-3 flex items-center justify-between flex-wrap gap-2">
                      <span>Chi tiết diện tích (cm², %, px) & đơn giá từng vùng</span>
                      <span className="text-xs text-ink-muted font-normal">
                        {result.segment_label_vi}
                      </span>
                    </h3>

                    <div className="space-y-3">
                      {result.damages.map((d, i) => {
                        const colorHex = classColor(d.class_name);
                        return (
                          <div
                            key={i}
                            className="flex items-start gap-3 p-3.5 rounded-xl bg-bgsoft border border-ink/5 hover:border-primary/20 transition-all"
                          >
                            <div
                              className="w-8 h-8 rounded-full text-white flex items-center justify-center text-sm font-bold shrink-0 shadow-sm mt-0.5"
                              style={{ backgroundColor: colorHex }}
                            >
                              {i + 1}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1 flex-wrap">
                                {(result.image_count ?? 1) > 1 && d.image_index && (
                                  <span className="text-[11px] font-bold bg-ink/10 text-ink px-1.5 py-0.5 rounded">
                                    Ảnh #{d.image_index}
                                  </span>
                                )}
                                <span className="font-semibold text-sm">
                                  {labelVi(d.class_name, d.class_label_vi)}
                                </span>
                                <Badge tone={severityTone[d.severity]}>
                                  Mức độ: {d.severity}
                                </Badge>
                                <span className="text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                                  Diện tích: ~{(d.estimated_area_cm2 ?? 0).toFixed(1)} cm² ({(d.area_ratio * 100).toFixed(2)}%)
                                </span>
                                {d.estimated_cost_vnd !== undefined && (
                                  <span className="text-xs font-bold text-green-700 bg-green-100 px-2 py-0.5 rounded-md">
                                    Giá dự kiến: {formatVND(d.estimated_cost_vnd)}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-ink-muted flex items-center gap-3 flex-wrap">
                                {d.dimensions_cm_str && (
                                  <span>
                                    Kích thước: <strong>{d.dimensions_cm_str}</strong>
                                  </span>
                                )}
                                <span>
                                  Mask pixel:{" "}
                                  <strong>
                                    {d.mask_area_px
                                      ? d.mask_area_px.toLocaleString("vi-VN")
                                      : "N/A"}{" "}
                                    px
                                  </strong>
                                </span>
                                {d.min_cost_vnd !== undefined &&
                                  d.max_cost_vnd !== undefined && (
                                    <span>
                                      Khoảng giá: {formatVND(d.min_cost_vnd)} –{" "}
                                      {formatVND(d.max_cost_vnd)}
                                    </span>
                                  )}
                              </div>
                              {d.unit_price_note && (
                                <p className="text-xs text-primary font-medium mt-1">
                                  📐 {d.unit_price_note}
                                </p>
                              )}
                              {d.repair_recommendation && (
                                <p className="text-xs text-ink-light mt-1">
                                  🔧 {d.repair_recommendation}
                                </p>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-[11px] text-ink-muted">Độ tin cậy</div>
                              <div className="font-bold text-sm text-primary">
                                {(d.confidence * 100).toFixed(0)}%
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="mt-4 pt-4 border-t border-ink/10 text-xs text-ink-muted flex justify-between flex-wrap gap-2">
                  <span>
                    Độ phân giải: <strong>{result.image_width}×{result.image_height} px</strong>
                  </span>
                  <span>
                    Thời gian suy luận ONNX: <strong>{result.processing_time_ms.toFixed(0)} ms</strong>
                  </span>
                </div>
              </div>
            </Card>

            <Card>
              <div className="p-6 bg-bgsoft rounded-2xl space-y-4">
                <div className="flex items-start gap-3">
                  <IconSparkles size={22} className="text-primary mt-1" />
                  <div className="flex-1">
                    <div className="text-sm text-ink-muted">
                      {result.vehicle_info} · Phát hiện {result.num_detections} vùng hư hỏng · Tổng diện tích: ~
                      {(result.total_estimated_area_cm2 ?? 0).toFixed(1)} cm² (
                      {(
                        (result.total_area_ratio ??
                          result.damages.reduce((s, d) => s + d.area_ratio, 0)) *
                        100
                      ).toFixed(2)}
                      %)
                    </div>
                    <div className="text-xl md:text-2xl font-bold text-primary mt-0.5">
                      Tổng chi phí sửa chữa ước tính:{" "}
                      {formatVND(result.total_estimated_cost_vnd ?? 0)}
                    </div>
                    {result.combo_discount_vnd !== undefined &&
                      result.combo_discount_vnd > 0 && (
                        <div className="text-xs font-semibold text-green-700 mt-1">
                          🎁 {result.combo_discount_note}
                        </div>
                      )}
                    {result.total_min_cost_vnd !== undefined &&
                      result.total_max_cost_vnd !== undefined &&
                      result.total_max_cost_vnd > 0 && (
                        <div className="text-xs font-medium text-ink-light mt-0.5">
                          Khoảng giá tham khảo: {formatVND(result.total_min_cost_vnd)} –{" "}
                          {formatVND(result.total_max_cost_vnd)}
                        </div>
                      )}
                  </div>
                </div>

                {result.recommended_items && result.recommended_items.length > 0 && (
                  <div className="pt-2 border-t border-ink/10 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-xs font-semibold text-ink">
                        🛠️ Dịch vụ đề xuất &amp; Giá tham khảo từ DB xưởng:
                      </div>
                      {result.db_reference_total_vnd !== undefined &&
                        result.db_reference_total_vnd > 0 && (
                          <div className="text-xs font-bold text-primary">
                            Tổng tham khảo DB:{" "}
                            {formatVND(result.db_reference_total_vnd)}
                          </div>
                        )}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {result.recommended_items.map((item) => (
                        <Link
                          key={item.id}
                          to={normalizeAiLink(item.link)}
                          className="p-3 rounded-xl bg-white hover:bg-primary/5 border border-ink/10 flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold text-primary truncate">
                                {item.name}
                              </span>
                              {(item.pricing_source === "EXACT" ||
                                item.pricing_source === "BRAND") && (
                                <span className="px-1.5 py-0.2 rounded bg-green-100 text-green-800 text-[10px] font-medium shrink-0">
                                  Giá DB theo xe
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {item.category} · {formatVND(item.estimated_price_vnd)}
                            </div>
                          </div>
                          <IconArrowRight size={14} className="text-primary shrink-0" />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <Button
                    fullWidth
                    size="lg"
                    type="button"
                    onClick={() => setShowBookingForm((v) => !v)}
                  >
                    {showBookingForm
                      ? "Thu gọn bảng đặt lịch"
                      : "Đặt lịch sửa chữa (gắn sẵn dịch vụ)"}
                    <IconArrowRight size={16} />
                  </Button>
                  <Link
                    to="/services?category=S%E1%BB%ADa%20ch%E1%BB%AFa"
                    className="sm:w-auto shrink-0"
                  >
                    <Button variant="outline" size="lg" fullWidth>
                      Xem tất cả dịch vụ
                    </Button>
                  </Link>
                </div>

                {showBookingForm && (() => {
                  const items = result.recommended_items ?? [];
                  const initialServiceIds = Array.from(
                    new Set(
                      items
                        .map((it) => it.service_id ?? it.id)
                        .filter((id): id is string => isUuid(id)),
                    ),
                  );
                  const initialPriceOverrides: Record<
                    string,
                    ServiceQuoteOverride
                  > = {};
                  for (const it of items) {
                    const sid = it.service_id ?? it.id;
                    if (isUuid(sid)) {
                      initialPriceOverrides[sid] = {
                        price: it.estimated_price_vnd,
                        durationMin: it.duration_minutes,
                        pricingSource: it.pricing_source,
                      };
                    }
                  }
                  return (
                    <InlineBookingForm
                      initialServiceIds={initialServiceIds}
                      initialVehicleBrand={result.vehicle_info || ""}
                      initialPriceOverrides={initialPriceOverrides}
                      initialSymptomSummary={buildSymptomSummaryFromReport(
                        result,
                      )}
                      initialDamageImageBase64={result.annotated_image_base64}
                      initialDamageImagesBase64={extractReportImagesBase64(
                        result,
                      )}
                      initialNote={buildShortRepairNoteFromReport(result)}
                    />
                  );
                })()}
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
