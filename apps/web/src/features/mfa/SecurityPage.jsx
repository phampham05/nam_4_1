import PageHeader from '../../components/ui/PageHeader.jsx';
import TwoFactorCard from './TwoFactorCard.jsx';

/** Khu quản trị > Bảo mật tài khoản: mọi nhân viên (ADMIN, STAFF) đều vào được */
export default function SecurityPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Bảo mật tài khoản" description="Xác thực 2 lớp bằng Google Authenticator cho tài khoản đang đăng nhập." />
      <div className="max-w-2xl">
        <TwoFactorCard />
      </div>
    </div>
  );
}
