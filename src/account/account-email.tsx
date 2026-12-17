import { useEffect, useState, type FormEvent } from "react";
import { Phone } from "lucide-react";
import { accountEmailRequestSchema, emailVerificationSchema, passwordResetSchema } from "../../shared/account";
import { ApiError, json, request } from "../api";
import { PageHeader } from "../ui/page-header";

export function useAccountEmailStatus(check = true) {
  const [status, setStatus] = useState<"loading" | "enabled" | "disabled" | "error">("loading");
  useEffect(() => {
    if (!check) return;
    const controller = new AbortController();
    void request<{ enabled: boolean }>("/api/auth/email-status", { signal: controller.signal })
      .then(({ enabled }) => setStatus(enabled ? "enabled" : "disabled"))
      .catch(() => { if (!controller.signal.aborted) setStatus("error"); });
    return () => controller.abort();
  }, [check]);
  return status;
}

export function ShopContact({ id }: { id?: string }) {
  const [contact, setContact] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request<{ contact: string }>("/api/shop", { signal: controller.signal })
      .then((shop) => setContact(shop.contact.trim())).catch(() => {});
    return () => controller.abort();
  }, []);
  return <aside id={id} tabIndex={id ? -1 : undefined} aria-label="ช่องทางติดต่อร้าน" className="contact-card">
    <span className="contact-icon"><Phone size={16} aria-hidden="true" /></span>
    <div className="min-w-0">
      <strong>ติดต่อร้าน Rabbit Wash</strong>
      <div className="shop-contact">{contact || "ติดต่อพนักงานที่หน้าร้าน Rabbit Wash"}</div>
    </div>
  </aside>;
}

export function AccountEmailForm({ purpose, token }: { purpose: "verify" | "reset"; token: string | null }) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const verify = purpose === "verify";
  const completing = token !== null;
  const emailStatus = useAccountEmailStatus();
  const canRequest = emailStatus === "enabled";
  const validToken = emailVerificationSchema.safeParse({ token }).success;
  const title = verify ? "ยืนยันอีเมล" : completing ? "ตั้งรหัสผ่านใหม่" : "ลืมรหัสผ่าน";
  const path = verify ? "email-verification" : "password-reset";
  const requestPath = verify ? "/verify-email" : "/forgot-password";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || done) return;
    setError("");
    const data = new FormData(event.currentTarget);
    const parsed = !completing ? accountEmailRequestSchema.safeParse({ email: data.get("email") })
      : verify ? emailVerificationSchema.safeParse({ token })
      : passwordResetSchema.safeParse({ token, newPassword: data.get("newPassword"), confirmPassword: data.get("confirmPassword") });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "กรุณาตรวจข้อมูลที่กรอก"); return; }
    try {
      setPending(true);
      await request(`/api/auth/${path}/${completing ? "confirm" : "request"}`, json("POST", parsed.data));
      setDone(true);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 429) {
        setError("ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง");
      } else if (reason instanceof ApiError && reason.code === "invalid_token") {
        setError(canRequest ? "ลิงก์ใช้ไม่ได้แล้ว กรุณาขออีเมลฉบับใหม่" : "ลิงก์ใช้ไม่ได้แล้ว กรุณาติดต่อร้าน");
      } else if (reason instanceof ApiError && reason.code === "account_email_unavailable") {
        setError("ยังไม่เปิดบริการส่งอีเมล กรุณาติดต่อร้าน");
      } else {
        setError("ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง");
      }
    } finally {
      setPending(false);
    }
  }

  return <main className="auth-layout">
    <div className="brand-panel"><div className="auth-brand">
      <img src="/rabbit-wash.png" width="1280" height="1280" alt="" />
      <strong>Rabbit Wash Member</strong>
    </div></div>
    <section className="form-panel" aria-labelledby="account-email-heading">
      <PageHeader id="account-email-heading" title={title} />
      {done && <p className="notice success" role="status">{!completing
        ? "หากบัญชีเข้าเงื่อนไข ระบบจะส่งอีเมลให้ กรุณาตรวจกล่องขาเข้าและอีเมลขยะ"
        : verify ? "ยืนยันอีเมลสำเร็จแล้ว" : "ตั้งรหัสผ่านใหม่แล้ว กรุณาเข้าสู่ระบบด้วยรหัสใหม่"}</p>}
      {!done && !completing && !canRequest && <p className="notice" role="status">{
        emailStatus === "loading" ? "กำลังตรวจสอบบริการส่งอีเมล…"
          : emailStatus === "disabled" ? "ยังไม่เปิดบริการส่งอีเมล กรุณาติดต่อพนักงานที่ร้าน"
          : "ตรวจสอบบริการส่งอีเมลไม่ได้ กรุณาลองโหลดหน้านี้ใหม่หรือติดต่อร้าน"
      }</p>}
      {!done && (completing || canRequest) && (completing && !validToken
        ? <p className="notice error" role="alert">ลิงก์ใช้ไม่ได้ {canRequest ? <a href={requestPath}>ขออีเมลฉบับใหม่</a> : "กรุณาติดต่อร้าน"}</p>
        : <form onSubmit={submit} aria-busy={pending}>
          <fieldset disabled={pending}>
            {!completing && <div className="field"><label htmlFor="recovery-email">อีเมลที่ใช้สมัคร</label>
              <input id="recovery-email" name="email" type="email" autoComplete="email" maxLength={254} required /></div>}
            {completing && !verify && <>
              <div className="field"><label htmlFor="new-password">รหัสผ่านใหม่</label>
                <input id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></div>
              <div className="field"><label htmlFor="confirm-password">ยืนยันรหัสผ่านใหม่</label>
                <input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></div>
            </>}
            <button className="button wide" type="submit">{pending ? "กำลังดำเนินการ…"
              : completing ? (verify ? "ยืนยันอีเมล" : "ตั้งรหัสผ่านใหม่") : "ขออีเมล"}</button>
          </fieldset>
        </form>)}
      {error && <p className="notice error" role="alert">{error}</p>}
      <p className="account-link"><a href="/customer">กลับไปหน้าเข้าสู่ระบบสมาชิก</a>
        {completing && !done && validToken && canRequest && <> · <a href={requestPath}>ขออีเมลฉบับใหม่</a></>}
      </p>
      <ShopContact />
    </section>
  </main>;
}
