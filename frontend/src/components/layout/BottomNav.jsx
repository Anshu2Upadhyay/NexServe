import {
  BriefcaseBusiness,
  ClipboardList,
  FileCheck2,
  Home,
  PlusCircle,
  Users,
  Wallet,
  LifeBuoy,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const MENUS = {
  customer: [
    { label: "Home", path: "/customer/dashboard", icon: Home },
    { label: "Book", path: "/customer/create-job", icon: PlusCircle },
    { label: "My Jobs", path: "/customer/my-jobs", icon: ClipboardList },
    { label: "Support", path: "/support", icon: LifeBuoy },
  ],
  worker: [
    { label: "Home", path: "/worker/dashboard", icon: Home },
    { label: "Jobs", path: "/worker/available-jobs", icon: BriefcaseBusiness },
    { label: "My Jobs", path: "/worker/my-jobs", icon: ClipboardList },
    { label: "Earnings", path: "/worker/earnings", icon: Wallet },
    { label: "Support", path: "/support", icon: LifeBuoy },
  ],
  admin: [
    { label: "Home", path: "/admin/dashboard", icon: Home },
    { label: "Users", path: "/admin/users", icon: Users },
    { label: "Verify", path: "/admin/worker-verification", icon: FileCheck2 },
    { label: "Jobs", path: "/admin/jobs", icon: BriefcaseBusiness },
    { label: "Support", path: "/admin/support", icon: LifeBuoy },
  ],
};

export default function BottomNav() {
  const { user, token } = useAuth();
  if (!token || !user?.role || !MENUS[user.role]) return null;
  return (
    <nav className="nx-bottomnav" aria-label="Primary">
      {MENUS[user.role].map((item) => {
        const Icon = item.icon;
        return (
          <NavLink key={item.path} to={item.path}>
            <Icon size={21} />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
