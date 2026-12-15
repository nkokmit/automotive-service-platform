import { Link } from "react-router-dom";
import {
  IconArrowRight,
  IconCheckCircle,
  IconClock,
  IconMail,
  IconMapPin,
  IconPhone,
  IconShield,
  IconSparkles,
  IconWrench,
} from "../components/icons";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import { GARAGE } from "../config/garage";

const SERVICE_CRITERIA = [
  {
    icon: <IconCheckCircle size={22} className="text-primary" />,
    title: "Minh bạch chi phí ban đầu",
    desc: "Giá hiển thị chỉ là mức ước tính để bạn tham khảo. Kỹ thuật viên sẽ kiểm tra thực tế và trao đổi rõ ràng trước khi thực hiện.",
  },
  {
    icon: <IconWrench size={22} className="text-primary" />,
    title: "Đúng trọng tâm, tận tâm",
    desc: "Kết hợp gợi ý thông minh với tay nghề kỹ thuật viên, tập trung xử lý đúng vấn đề của xe.",
  },
  {
    icon: <IconShield size={22} className="text-primary" />,
    title: "An toàn – An tâm – Tiện lợi",
    desc: "Giảm thời gian chờ đợi, rõ ràng từng bước từ lúc đặt lịch đến khi bàn giao xe.",
  },
];

export default function About() {
  return (
    <>
      {/* ============== HERO ============== */}
      <section className="bg-bgsoft border-b border-ink/8">
        <div className="container-page py-12 md:py-16 grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <Badge tone="primary" className="mb-4">
              <IconSparkles size={14} /> Về chúng tôi
            </Badge>
            <h1 className="text-3xl md:text-5xl font-bold leading-tight text-ink">
              Chăm sóc xe chủ động cùng{" "}
              <span className="text-primary">{GARAGE.name}</span>
            </h1>
            <p className="mt-4 text-ink-light text-base md:text-lg leading-relaxed">
              Chúng tôi mang đến trải nghiệm đặt lịch chăm sóc và sửa chữa ô tô
              chủ động hơn cho chủ xe. Nhờ công cụ AI hỗ trợ nhận diện sớm tình
              trạng xe qua hình ảnh và triệu chứng, bạn có thể chọn đúng hạng
              mục kiểm tra, sửa chữa và nắm trước chi phí ước tính ngay khi đặt
              lịch.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link to="/services">
                <Button size="lg">
                  Đặt lịch sửa chữa <IconArrowRight size={16} />
                </Button>
              </Link>
              <Link to="/news">
                <Button size="lg" variant="outline">
                  Xem tin tức
                </Button>
              </Link>
            </div>
          </div>

          <div className="relative">
            <div className="aspect-[16/10] rounded-3xl overflow-hidden shadow-cardHover bg-primary">
              <img
                src={GARAGE.image}
                alt={GARAGE.name}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ============== TIÊU CHÍ PHỤC VỤ CỐT LÕI ============== */}
      <section className="container-page py-12 md:py-16">
        <div className="max-w-2xl mb-8">
          <Badge tone="primary" className="mb-2">
            <IconShield size={14} /> Tiêu chí phục vụ
          </Badge>
          <h2 className="text-2xl md:text-3xl font-bold text-ink">
            Mọi quy trình tại xưởng đều xoay quanh ba tiêu chí cốt lõi
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          {SERVICE_CRITERIA.map((item) => (
            <Card key={item.title}>
              <div className="p-6 h-full flex flex-col">
                <div className="w-11 h-11 rounded-xl bg-bgsoft flex items-center justify-center mb-4">
                  {item.icon}
                </div>
                <h3 className="font-semibold text-base text-ink mb-2">
                  {item.title}
                </h3>
                <p className="text-sm text-ink-light leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* ============== LIÊN HỆ & ĐỊA CHỈ ============== */}
      <section className="container-page pb-8">
        <Card>
          <div className="p-6 md:p-10 grid md:grid-cols-2 gap-8 items-center">
            <div>
              <Badge tone="primary" className="mb-2">
                <IconMapPin size={14} /> Thông tin xưởng
              </Badge>
              <h2 className="text-2xl font-bold text-ink mb-4">
                {GARAGE.name}
              </h2>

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
                Chọn dịch vụ phù hợp để xem chi phí ước tính ban đầu hoặc liên
                hệ trực tiếp với xưởng khi cần tư vấn thêm.
              </p>
              <div className="flex flex-wrap gap-3 mt-2">
                <Link to="/services">
                  <Button>Đặt lịch sửa chữa</Button>
                </Link>
                <a href={GARAGE.telHref}>
                  <Button variant="outline">Gọi {GARAGE.phone}</Button>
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
    </>
  );
}
