import { useEffect, useRef, useState } from "react";
import { Alert, Button, Typography, Upload } from "antd";
import { InboxOutlined, UploadOutlined } from "@ant-design/icons";
import {
  alistService,
  mediaTypes,
  type MediaType,
  type UploadReceipt,
} from "../../services/alist";
import { AlistError, alistSession } from "../../services/alist-session";
import { LoginModal } from "./LoginModal";
import { useAlistSession } from "./useAlistSession";
import { CopyResourceLink } from "./CopyResourceLink";

interface Job {
  name: string;
  type: MediaType;
  account: string;
  file?: File;
  receipt?: UploadReceipt;
  initialValue?: string;
}
type Step = "sending" | "waiting" | "unconfirmed" | "failed" | "done" | "login";
interface Feedback {
  job: Job;
  step: Step;
  detail: string;
}
interface Props {
  type: MediaType;
  drop?: boolean;
  disabled?: boolean;
  fieldValue?: string;
  onUploaded: (receipt: UploadReceipt, type: MediaType) => void;
}

export function AlistUpload({
  type,
  drop,
  disabled,
  fieldValue,
  onUploaded,
}: Props) {
  const session = useAlistSession();
  const [feedback, setFeedback] = useState<Feedback>();
  const [loginOpen, setLoginOpen] = useState(false);
  const active = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const field = useRef({ fieldValue, disabled, onUploaded });
  useEffect(() => {
    field.current = { fieldValue, disabled, onUploaded };
  }, [fieldValue, disabled, onUploaded]);
  useEffect(() => () => active.current?.abort(), []);

  const owner = feedback?.job.account;
  const changedAccount = Boolean(
    owner && session.status === "connected" && session.username !== owner,
  );
  useEffect(() => {
    if (changedAccount || (session.status === "disconnected" && owner)) {
      active.current?.abort();
      setFeedback(undefined);
    }
  }, [changedAccount, owner, session.status]);

  async function run(job: Job) {
    if (active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    try {
      let current = alistSession.snapshot();
      if (current.status === "checking" || current.status === "unavailable") {
        await alistSession.verify();
        current = alistSession.snapshot();
      }
      signal.throwIfAborted();
      if (current.status === "unavailable")
        throw new AlistError(0, "资源库连接异常，请检查网络后重试");
      if (current.status !== "connected") {
        setLoginOpen(true);
        throw new AlistError(401, "请先连接资源库");
      }
      if (job.account && job.account !== current.username) {
        setFeedback(undefined);
        return;
      }
      const transfer = AbortSignal.any([signal, alistSession.signal()]);
      job = { ...job, account: current.username };
      let receipt = job.receipt;
      if (!receipt && job.file) {
        setFeedback({ job, step: "sending", detail: "正在上传" });
        receipt = await alistService.uploadFile(job.file, job.type, transfer);
        job = { ...job, file: undefined, receipt };
      }
      if (!receipt) return;
      if (receipt.taskId || receipt.confirmByPath) {
        setFeedback({
          job,
          step: "waiting",
          detail: receipt.interrupted
            ? "连接中断，正在核对文件是否已写入"
            : "已提交，正在确认 AList 处理结果",
        });
        const done = await alistService.waitForUpload(
          receipt,
          job.type,
          transfer,
        );
        if (!done) {
          setFeedback({
            job,
            step: "unconfirmed",
            detail: "AList 尚未确认完成，可继续查询同一任务",
          });
          return;
        }
      }
      transfer.throwIfAborted();
      const apply =
        !field.current.disabled &&
        field.current.fieldValue === job.initialValue;
      setFeedback({
        job,
        step: "done",
        detail: apply ? "上传完成" : "上传完成，已保留当前字段的内容",
      });
      if (apply) field.current.onUploaded(receipt, job.type);
    } catch (e) {
      if (signal.aborted || (e instanceof Error && e.name === "AbortError")) {
        if (!signal.aborted) setFeedback(undefined);
        return;
      }
      if (e instanceof AlistError && e.code === 401) {
        setFeedback({
          job,
          step: "login",
          detail: job.receipt
            ? "重新连接后继续查询已提交的任务"
            : "重新连接后继续上传所选文件",
        });
      } else {
        setFeedback({
          job: { ...job, file: undefined },
          step: "failed",
          detail: e instanceof Error ? e.message : "上传失败",
        });
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  function select(file: File) {
    const job: Job = {
      file,
      name: file.name,
      account: "",
      type,
      initialValue: fieldValue,
    };
    const mimeFamily = file.type.split("/")[0];
    if (
      type !== "lottie" && ["image", "audio", "video"].includes(mimeFamily) &&
      !mediaTypes[type].accept.startsWith(mimeFamily + "/")
    ) {
      setFeedback({
        job: { ...job, file: undefined },
        step: "failed",
        detail: "请选择" + mediaTypes[type].label + "文件",
      });
      return;
    }
    void run(job);
  }

  const busy = feedback?.step === "sending" || feedback?.step === "waiting";
  const lock = disabled || busy || feedback?.step === "login";
  const accept = mediaTypes[type].accept;
  return (
    <>
      {drop ? (
        session.status === "connected" && (
          <Upload.Dragger
            accept={accept}
            showUploadList={false}
            multiple={false}
            disabled={lock}
            beforeUpload={(file) => {
              select(file);
              return Upload.LIST_IGNORE;
            }}
          >
            <p className="ant-upload-drag-icon">
              <InboxOutlined />
            </p>
            <p className="ant-upload-text">
              {disabled
                ? "当前目录只读"
                : "点击或拖入" + mediaTypes[type].label + "文件"}
            </p>
            <p className="ant-upload-hint">上传后自动生成唯一文件名</p>
          </Upload.Dragger>
        )
      ) : (
        <>
          <Button
            icon={<UploadOutlined />}
            loading={busy}
            disabled={lock}
            onClick={() => fileInput.current?.click()}
          >
            上传
          </Button>
          <input
            ref={fileInput}
            type="file"
            hidden
            accept={accept}
            disabled={lock}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) select(file);
            }}
          />
        </>
      )}
      {feedback && !changedAccount && (
        <div className="admin-upload-feedback" role="status">
          <Alert
            showIcon
            type={
              feedback.step === "done"
                ? "success"
                : feedback.step === "failed"
                  ? "error"
                  : "info"
            }
            message={feedback.job.name + " · " + feedback.detail}
            description={
              feedback.job.receipt && (
                <div>
                  存储名{" "}
                  <Typography.Text code>
                    {feedback.job.receipt.filename}
                  </Typography.Text>
                  {feedback.step === "done" && (
                    <CopyResourceLink
                      key={feedback.job.receipt.url}
                      url={feedback.job.receipt.url}
                    />
                  )}
                </div>
              )
            }
            action={
              feedback.step === "unconfirmed" ? (
                <Button size="small" onClick={() => void run(feedback.job)}>
                  继续查询
                </Button>
              ) : feedback.step === "login" ? (
                <Button
                  size="small"
                  onClick={() =>
                    session.status === "connected"
                      ? void run(feedback.job)
                      : setLoginOpen(true)
                  }
                >
                  {session.status === "connected" ? "继续" : "重新连接"}
                </Button>
              ) : undefined
            }
            closable={!busy && !loginOpen}
            onClose={() => setFeedback(undefined)}
          />
        </div>
      )}
      {loginOpen && feedback?.step === "login" && (
        <LoginModal
          onCancel={() => {
            setLoginOpen(false);
            setFeedback(undefined);
          }}
          onSuccess={() => {
            setLoginOpen(false);
            void run(feedback.job);
          }}
        />
      )}
    </>
  );
}
