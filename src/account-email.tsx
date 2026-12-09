import { useEffect, useState, type FormEvent } from "react";
import { accountEmailRequestSchema, emailVerificationSchema, passwordResetSchema } from "../shared/account";
import { ApiError, json, request } from "./api";

export function ShopContact() {
  const [contact, setContact] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request<{ contact: string }>("/api/shop", { signal: controller.signal })
      .then((shop) => setContact(shop.contact.trim())).catch(() => {});
    return () => controller.abort();
  }, []);
  return <aside aria-label="ช่องทางติดต่อร้าน" className="notice">
    <strong>ติดต่อร้าน Rabbit Wash</strong>
    <div className="shop-contact">{contact || "ติดต่อพนักงานที่หน้าร้าน Rabbit Wash"}</div>
  </aside>;
}

export function AccountEmailForm({ purpose, token }: { purpose: "verify" | "reset"; token: string | null }) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const verify = purpose === "verify";
  const completing = token !== null;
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
        setError("ลิงก์ใช้ไม่ได้แล้ว กรุณาขออีเมลฉบับใหม่");
      } else {
        setError("ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง");
      }
    } finally {
      setPending(false);
    }
  }

  return <main className="auth-layout">
    <div className="brand-panel"><img src="/rabbit-wash.png" width="1280" height="1280" alt="Rabbit Wash" /></div>
    <section className="form-panel" aria-labelledby="account-email-heading">
      <h1 id="account-email-heading">{title}</h1>
      {done && <p className="notice" role="status">{!completing
        ? "หากบัญชีเข้าเงื่อนไข ระบบจะส่งอีเมลให้ กรุณาตรวจกล่องขาเข้าและอีเมลขยะ"
        : verify ? "ยืนยันอีเมลสำเร็จแล้ว" : "ตั้งรหัสผ่านใหม่แล้ว กรุณาเข้าสู่ระบบด้วยรหัสใหม่"}</p>}
      {!done && (completing && !validToken
        ? <p className="notice error" role="alert">ลิงก์ใช้ไม่ได้ กรุณา<a href={requestPath}>ขออีเมลฉบับใหม่</a></p>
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
      <p className="account-link"><a href="/login">กลับไปหน้าเข้าสู่ระบบ</a>
        {completing && !done && validToken && <> · <a href={requestPath}>ขออีเมลฉบับใหม่</a></>}
      </p>
      <ShopContact />
    </section>
  </main>;
}
