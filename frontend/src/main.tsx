import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import App from "./App";
import Home from "./pages/Home";
import About from "./pages/About";
import Contact from "./pages/Contact";
import { hydrateUser } from "./data/authStore";

// Auth module
import Login from "./modules/auth/Login";
import Profile from "./modules/auth/Profile";

// Commerce module (services)
import ServicesList from "./modules/commerce/ServicesList";
import ServiceDetail from "./modules/commerce/ServiceDetail";
import BookingPage from "./modules/commerce/BookingPage";

// AI module
import DamageUpload from "./modules/ai/DamageUpload";
import ChatAssistant from "./modules/ai/ChatAssistant";

// Content module (static pages)
import {
  HelpPage,
  TermsPage,
  PrivacyPage,
} from "./modules/content/StaticPages";

// Search module
import SearchPage from "./modules/search/SearchPage";

// News module (tin tức - public)
import NewsList from "./modules/news/NewsList";
import NewsDetail from "./modules/news/NewsDetail";

// Warranty module (phiếu bảo hành - khách hàng)
import WarrantyList from "./modules/warranty/WarrantyList";

import { ErrorBoundary, NotFoundPage } from "./components/ErrorBoundary";
import RequireAuth from "./components/RequireAuth";
import RequireAdmin from "./components/RequireAdmin";
import AdminLayout from "./components/AdminLayout";
import { ToastProvider } from "./components/Toast";
import Card from "./components/Card";
import Button from "./components/Button";
import { Link } from "react-router-dom";
import { IconArrowLeft, IconSettings } from "./components/icons";
import "./styles/globals.css";

import AdminDashboard from "./modules/admin/AdminDashboard";
import AdminServices from "./modules/admin/AdminServices";
import AdminParts from "./modules/admin/AdminParts";
import AdminSuppliers from "./modules/admin/AdminSuppliers";
import AdminPurchaseOrders from "./modules/admin/AdminPurchaseOrders";
import AdminInventoryTransactions from "./modules/admin/AdminInventoryTransactions";
import AdminCategories from "./modules/admin/AdminCategories";
import AdminServiceBom from "./modules/admin/AdminServiceBom";
import AdminServiceDetail from "./modules/admin/AdminServiceDetail";
import AdminUsers from "./modules/admin/AdminUsers";
import AdminCustomerVehicles from "./modules/admin/AdminCustomerVehicles";
import AdminBookings from "./modules/admin/AdminBookings";
import AdminBilling from "./modules/admin/AdminBilling";
import AdminStaff from "./modules/admin/AdminStaff";
import AdminStaffSchedule from "./modules/admin/AdminStaffSchedule";
import AdminWorkShifts from "./modules/admin/AdminWorkShifts";
import AdminScheduleBoard from "./modules/admin/AdminScheduleBoard";
import AdminWorkOrders from "./modules/admin/AdminWorkOrders";
import TechnicianWorkOrders from "./modules/admin/TechnicianWorkOrders";
import AdminPermissions from "./modules/admin/AdminPermissions";
import AdminRoles from "./modules/admin/AdminRoles";
import AdminNotificationTemplates from "./modules/admin/AdminNotificationTemplates";
import AdminNews from "./modules/admin/AdminNews";
import AdminNewsCategories from "./modules/admin/AdminNewsCategories";
import AdminReviews from "./modules/admin/AdminReviews";
import AdminReports from "./modules/admin/AdminReports";
import AdminWarranties from "./modules/admin/AdminWarranties";

// Đồng bộ phiên từ token lưu sẵn ở localStorage trước khi render.
// Nếu token đã hết hạn, `client.ts` tự refresh; nếu refresh hỏng thì phiên bị xoá
// và RequireAuth chuyển hướng về /login.
hydrateUser().finally(() => {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      {/* BrowserRouter đặt TRÊN ErrorBoundary: nếu lỗi xảy ra trong route,
          ErrorPage vẫn dùng được <Link> mà không bị crash lần nữa. */}
      <BrowserRouter>
        {/* React Router không tự reset scroll khi đổi route. Không có cái này,
            click dịch vụ khác từ giữa danh sách sẽ mở trang mới ở đúng vị trí
            cuộn cũ (thường là cuối trang). Bỏ qua khi URL có hash để link
            neo trong trang vẫn hoạt động. */}
        <ScrollToTop />
        <ErrorBoundary
          onError={(error, info) => {
            // eslint-disable-next-line no-console
            console.error("[Top-level ErrorBoundary]", error, info);
          }}
        >
          <Routes>
            <Route path="/" element={<App />}>
              <Route index element={<Home />} />

              {/* ============ AUTH module ============ */}
              <Route path="login" element={<Login />} />
              <Route
                path="profile"
                element={
                  <RequireAuth>
                    <Profile />
                  </RequireAuth>
                }
              />

              {/* ============ COMMERCE module ============ */}
              <Route path="services" element={<ServicesList />} />
              <Route path="services/:slug" element={<ServiceDetail />} />
              {/* Trang đặt lịch - dùng các dịch vụ trong giỏ ở header. */}
              <Route path="booking" element={<BookingPage />} />

              {/* ============ AI module ============ */}
              <Route
                path="ai/damage"
                element={
                  <RequireAuth>
                    <DamageUpload />
                  </RequireAuth>
                }
              />
              <Route
                path="ai/assistant"
                element={
                  <RequireAuth>
                    <ChatAssistant />
                  </RequireAuth>
                }
              />

              {/* ============ SEARCH ============ */}
              <Route path="search" element={<SearchPage />} />

              {/* ============ NEWS module (tin tức) ============ */}
              <Route path="news" element={<NewsList />} />
              <Route path="news/:slug" element={<NewsDetail />} />

              {/* ============ ABOUT US & CONTACT ============ */}
              <Route path="about" element={<About />} />
              <Route path="contact" element={<Contact />} />

              {/* ============ WARRANTY module (phiếu bảo hành) ============ */}
              <Route
                path="warranty"
                element={
                  <RequireAuth>
                    <WarrantyList />
                  </RequireAuth>
                }
              />

              {/* ============ Trang tĩnh ============ */}
              <Route path="help" element={<HelpPage />} />
              <Route path="terms" element={<TermsPage />} />
              <Route path="privacy" element={<PrivacyPage />} />

              <Route path="*" element={<NotFoundPage />} />
            </Route>

            {/* ============= Admin module (separate layout) ============= */}
            <Route
              path="/admin"
              element={
                <ToastProvider>
                  <AdminLayout />
                </ToastProvider>
              }
            >
              {/*
                Moi route con deu boc `RequireAdmin`:
                  1. `RequireAuth` - bat buoc dang nhap.
                  2. Kiem tra authority theo `config/adminAccess.ts` - hien
                     trang 403 neu role khong duoc phan quyen man hinh nay.

                Luu y: `AdminLayout` KHONG boc RequireAuth de no hien thi
                sidebar/topbar ngay; cac route con tu lo phan bao ve.
              */}
              <Route
                index
                element={
                  <RequireAdmin>
                    <AdminDashboard />
                  </RequireAdmin>
                }
              />
              <Route
                path="services"
                element={
                  <RequireAdmin>
                    <AdminServices />
                  </RequireAdmin>
                }
              />
              <Route
                path="services/:serviceId"
                element={
                  <RequireAdmin>
                    <AdminServiceDetail />
                  </RequireAdmin>
                }
              />
              <Route
                path="services/bom/:serviceId"
                element={
                  <RequireAdmin>
                    <AdminServiceBom />
                  </RequireAdmin>
                }
              />
              <Route
                path="categories"
                element={
                  <RequireAdmin>
                    <AdminCategories />
                  </RequireAdmin>
                }
              />
              <Route
                path="parts"
                element={
                  <RequireAdmin>
                    <AdminParts />
                  </RequireAdmin>
                }
              />
              <Route
                path="suppliers"
                element={
                  <RequireAdmin>
                    <AdminSuppliers />
                  </RequireAdmin>
                }
              />
              <Route
                path="purchase-orders"
                element={
                  <RequireAdmin>
                    <AdminPurchaseOrders />
                  </RequireAdmin>
                }
              />
              <Route
                path="inventory-transactions"
                element={
                  <RequireAdmin>
                    <AdminInventoryTransactions />
                  </RequireAdmin>
                }
              />
              <Route
                path="bookings"
                element={
                  <RequireAdmin>
                    <AdminBookings />
                  </RequireAdmin>
                }
              />
              <Route
                path="invoices"
                element={
                  <RequireAdmin>
                    <AdminBilling />
                  </RequireAdmin>
                }
              />
              <Route
                path="staff"
                element={
                  <RequireAdmin>
                    <AdminStaff />
                  </RequireAdmin>
                }
              />
              <Route
                path="staff/:staffId/schedule"
                element={
                  <RequireAdmin>
                    <AdminStaffSchedule />
                  </RequireAdmin>
                }
              />
              <Route
                path="work-shifts"
                element={
                  <RequireAdmin>
                    <AdminWorkShifts />
                  </RequireAdmin>
                }
              />
              <Route
                path="schedule"
                element={
                  <RequireAdmin>
                    <AdminScheduleBoard />
                  </RequireAdmin>
                }
              />
              <Route
                path="work-orders"
                element={
                  <RequireAdmin>
                    <AdminWorkOrders />
                  </RequireAdmin>
                }
              />
              <Route
                path="work-orders/mine"
                element={
                  <RequireAdmin>
                    <TechnicianWorkOrders />
                  </RequireAdmin>
                }
              />
              <Route
                path="vehicles"
                element={
                  <RequireAdmin>
                    <AdminCustomerVehicles />
                  </RequireAdmin>
                }
              />
              <Route
                path="users"
                element={
                  <RequireAdmin>
                    <AdminUsers />
                  </RequireAdmin>
                }
              />
              <Route
                path="permissions"
                element={
                  <RequireAdmin>
                    <AdminPermissions />
                  </RequireAdmin>
                }
              />
              <Route
                path="roles"
                element={
                  <RequireAdmin>
                    <AdminRoles />
                  </RequireAdmin>
                }
              />
              <Route
                path="news"
                element={
                  <RequireAdmin>
                    <AdminNews />
                  </RequireAdmin>
                }
              />
              <Route
                path="news-categories"
                element={
                  <RequireAdmin>
                    <AdminNewsCategories />
                  </RequireAdmin>
                }
              />
              <Route
                path="reviews"
                element={
                  <RequireAdmin>
                    <AdminReviews />
                  </RequireAdmin>
                }
              />
              <Route
                path="warranties"
                element={
                  <RequireAdmin>
                    <AdminWarranties />
                  </RequireAdmin>
                }
              />
              <Route
                path="notification-templates"
                element={
                  <RequireAdmin>
                    <AdminNotificationTemplates />
                  </RequireAdmin>
                }
              />
              <Route
                path="reports"
                element={
                  <RequireAdmin>
                    <AdminReports />
                  </RequireAdmin>
                }
              />
              <Route path="*" element={<AdminNotFound />} />
            </Route>
          </Routes>
        </ErrorBoundary>
      </BrowserRouter>
    </React.StrictMode>,
  );
});

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  React.useEffect(() => {
    if (hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, hash]);
  return null;
}

// =========================
// Admin placeholder pages
// =========================

function AdminNotFound() {
  return (
    <div className="max-w-2xl mx-auto">
      <Card hover={false}>
        <div className="p-10 text-center">
          <div className="w-16 h-16 rounded-2xl bg-bgsoft text-ink-muted flex items-center justify-center mx-auto mb-4">
            <IconSettings size={28} />
          </div>
          <h2 className="text-2xl font-bold mb-2">Trang không tồn tại</h2>
          <p className="text-sm text-ink-muted mb-6">
            Đường dẫn admin không hợp lệ hoặc đang được phát triển.
          </p>
          <Link to="/admin">
            <Button>
              <IconArrowLeft size={14} />
              Về Dashboard
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
