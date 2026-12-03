import { useEffect, useState } from "react";
import { Button, Input } from "antd";
import { CheckOutlined, CopyOutlined } from "@ant-design/icons";

export function CopyResourceLink({ url }: { url: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      // The HTTP development host may only support selection-based clipboard access.
      const previous = document.activeElement;
      const input = document.createElement("textarea");
      input.value = url;
      input.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.appendChild(input);
      try {
        input.select();
        setState(document.execCommand("copy") ? "copied" : "manual");
      } catch {
        setState("manual");
      } finally {
        input.remove();
        if (previous instanceof HTMLElement)
          previous.focus({ preventScroll: true });
      }
    }
  }
  return (
    <>
      <Button
        size="small"
        icon={state === "copied" ? <CheckOutlined /> : <CopyOutlined />}
        onClick={copy}
      >
        {state === "copied" ? "已复制" : "复制链接"}
      </Button>
      {state === "manual" && (
        <label className="admin-resource-manual">
          请手动复制链接
          <Input
            readOnly
            value={url}
            autoFocus
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </>
  );
}
