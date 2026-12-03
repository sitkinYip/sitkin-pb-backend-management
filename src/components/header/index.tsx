import {
  useThemedLayoutContext,
  type RefineThemedLayoutHeaderProps,
} from "@refinedev/antd";
import { Button, Layout, Switch, Tooltip } from "antd";
import { MenuOutlined, MoonOutlined, SunOutlined, UserOutlined } from "@ant-design/icons";
import { useContext, useSyncExternalStore } from "react";
import { Link, useLocation } from "react-router";
import { pb, subscribeAdminSession } from "../../pocketbase";
import { storedRole } from "../../providers/admin-auth";
import { ColorModeContext } from "../../contexts/color-mode";
import { adminResources } from "../../providers/admin-routing";
import { AlistStatus } from "../Alist/AlistStatus";

export const Header: React.FC<RefineThemedLayoutHeaderProps> = ({
  sticky = true,
}) => {
  const name = useSyncExternalStore(subscribeAdminSession, () => String(pb.authStore.record?.displayName || ""));
  const { mode, setMode } = useContext(ColorModeContext);
  const { mobileSiderOpen, setMobileSiderOpen } = useThemedLayoutContext();
  const { pathname } = useLocation();
  const current =
    adminResources.find((resource) => resource.list === pathname)?.meta.label ??
    "运营工作台";
  return (
    <Layout.Header
      className="admin-header"
      style={sticky ? { position: "sticky", top: 0, zIndex: 20 } : undefined}
    >
      <div className="admin-header-context">
        <Button
          className="admin-mobile-menu"
          type="text"
          icon={<MenuOutlined />}
          aria-label="打开导航菜单"
          aria-expanded={mobileSiderOpen}
          onClick={() => setMobileSiderOpen(true)}
        />
        <span>{current}</span>
      </div>
      <div className="admin-header-tools">
        {storedRole(pb) !== "auditor" && <AlistStatus />}
        <Tooltip title={mode === "light" ? "切换为深色外观" : "切换为浅色外观"}>
          <Switch
            checkedChildren={<MoonOutlined />}
            unCheckedChildren={<SunOutlined />}
            aria-label="深色外观"
            checked={mode === "dark"}
            onChange={(checked) => setMode(checked ? "dark" : "light")}
          />
        </Tooltip>
        <Link to="/profile" aria-label="我的账号" title={name || "我的账号"} className="admin-profile-link">
          <UserOutlined /><span className="admin-header-user">{name}</span>
        </Link>
      </div>
    </Layout.Header>
  );
};
