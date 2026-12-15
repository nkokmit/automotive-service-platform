import { Link } from "react-router-dom";
import {
  IconClock,
  IconMail,
  IconMapPin,
  IconPhone,
} from "../components/icons";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import { GARAGE } from "../config/garage";

export default function Contact() {
  return (
    <section className="container-page py-10 md:py-16">
      <div className="mb-6">
        <Badge tone="primary" className="mb-3">
          <IconPhone size={14} /> Liên hệ
        </Badge>
        <h1 className="text-2xl md:text-3xl font-bold text-ink">
          Liên hệ với {GARAGE.name}
        </h1>
        <p className="text-ink-light mt-1">
          Thông tin liên hệ chính thức để được tư vấn và hỗ trợ đặt lịch nhanh
          chóng.
        </p>
      </div>

      <Card>
        <div className="p-6 md:p-10 grid md:grid-cols-2 gap-8 items-center">
          <div>
            <Badge tone="primary" className="mb-2">
              <IconMapPin size={14} /> Thông tin xưởng
            </Badge>
            <h2 className="text-2xl font-bold text-ink mb-4">{GARAGE.name}</h2>

            <div className="space-y-3 text-sm text-ink">
              <div className="flex items-start gap-3">
                <IconMapPin
                  size={18}
                  className="text-primary shrink-0 mt-0.5"
                />
                <span>
                  {GARAGE.address}, {GARAGE.district}, {GARAGE.city}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <IconPhone size={18} className="text-primary shrink-0" />
                <span>
                  Hotline: <strong>{GARAGE.hotline}</strong> · Điện thoại:{" "}
                  {GARAGE.phone}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <IconMail size={18} className="text-primary shrink-0" />
                <span>{GARAGE.email}</span>
              </div>
              <div className="flex items-center gap-3">
                <IconClock size={18} className="text-primary shrink-0" />
                <span>{GARAGE.workingHours}</span>
              </div>
            </div>
          </div>

          <div className="bg-bgsoft rounded-2xl p-6 flex flex-col gap-3">
            <h3 className="font-semibold text-ink">
              Sẵn sàng đặt lịch kiểm tra xe?
            </h3>
            <p className="text-sm text-ink-light">
              Chọn dịch vụ phù hợp để xem chi phí ước tính ban đầu hoặc liên hệ
              trực tiếp với xưởng khi cần tư vấn thêm.
            </p>
            <div className="flex flex-wrap gap-3 mt-2">
              <Link to="/services">
                <Button>Đặt lịch sửa chữa</Button>
              </Link>
              <a href={GARAGE.telHref}>
                <Button variant="outline">Gọi {GARAGE.phone}</Button>
              </a>
              <a
                href={GARAGE.zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button variant="outline">Nhắn Zalo</Button>
              </a>
              <a
                href={GARAGE.mapUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button variant="ghost">Xem bản đồ</Button>
              </a>
            </div>
          </div>
        </div>
      </Card>
    </section>
  );
}
