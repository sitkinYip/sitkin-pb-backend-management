import { useState } from "react";
import { Tabs } from "antd";
import {
  AudioOutlined,
  FileImageOutlined,
  PlayCircleOutlined,
  VideoCameraOutlined,
} from "@ant-design/icons";
import { AlistLibrary } from "../../components/Alist/AlistLibrary";
import { PageCard } from "../../game/ui";
import { mediaTypes, type MediaType } from "../../services/alist";

const icons = {
  img: <FileImageOutlined />,
  video: <VideoCameraOutlined />,
  audio: <AudioOutlined />,
  lottie: <PlayCircleOutlined />,
};
const tabs = (Object.keys(mediaTypes) as MediaType[]).map((key) => ({
  key,
  label: mediaTypes[key].label,
  icon: icons[key],
}));

export function ResourceManager() {
  const [type, setType] = useState<MediaType>("img");
  return (
    <PageCard title="资源管理" className="admin-resource-page">
      <Tabs
        activeKey={type}
        onChange={(key) => setType(key as MediaType)}
        items={tabs}
      />
      <AlistLibrary type={type} />
    </PageCard>
  );
}
