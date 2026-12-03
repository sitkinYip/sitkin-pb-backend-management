import { useState } from "react";
import { App, Button, Dropdown } from "antd";
import {
  CloudOutlined,
  DisconnectOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { alistSession } from "../../services/alist-session";
import { LoginModal } from "./LoginModal";
import { useAlistSession } from "./useAlistSession";

export function AlistStatus() {
  const { status, username } = useAlistSession();
  const { message } = App.useApp();
  const [loginOpen, setLoginOpen] = useState(false);
  if (status === "connected" || status === "unavailable") {
    const label = status === "connected" ? "资源库已连接" : "资源库连接异常";
    return (
      <Dropdown
        trigger={["click"]}
        menu={{
          items: [
            { key: "account", label: username, disabled: true },
            { key: "check", label: "重新检查连接", icon: <ReloadOutlined /> },
            {
              key: "disconnect",
              label: "断开资源库",
              icon: <DisconnectOutlined />,
            },
          ],
          onClick: async ({ key }) => {
            if (key === "check") {
              await alistSession.verify();
              if (alistSession.snapshot().status === "connected")
                void message.success("资源库连接正常");
            }
            if (key === "disconnect") {
              try {
                await alistSession.disconnect();
              } catch (e) {
                void message.warning((e as Error).message);
              }
            }
          },
        }}
      >
        <Button
          icon={<CloudOutlined />}
          title={username ? label + " · " + username : label}
          aria-label={label}
          className="admin-resource-status"
        >
          {label}
        </Button>
      </Dropdown>
    );
  }
  const label =
    status === "checking"
      ? "检查资源库"
      : status === "expired"
        ? "资源库已过期"
        : "连接资源库";
  return (
    <>
      <Button
        icon={<CloudOutlined />}
        loading={status === "checking"}
        className="admin-resource-status"
        aria-label={label}
        onClick={() => setLoginOpen(true)}
      >
        {label}
      </Button>
      {loginOpen && (
        <LoginModal
          onCancel={() => setLoginOpen(false)}
          onSuccess={() => setLoginOpen(false)}
        />
      )}
    </>
  );
}
