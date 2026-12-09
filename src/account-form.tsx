import { useState, type FormEvent } from "react";
import { z } from "zod";
import { loginSchema, registrationSchema, type AccountRole } from "../shared/account";
import { ShopContact } from "./account-email";
import { ApiError, json, request } from "./api";

export function accountPath(role: AccountRole) {
  return role === "member" ? "/member" : "/back-office";
}

export type Session = { user: { id: string; role: AccountRole; emailVerified: boolean } };

type Field = "email" | "phone" | "password" | "confirmPassword" | "acceptTerms";

const inputs = [
  { id: "phone", label: "เบอร์โทร", type: "tel", autoComplete: "tel", onlySignup: true },
  { id: "email", label: "อีเมล", type: "email", autoComplete: "username", onlySignup: false },
  { id: "password", label: "รหัสผ่าน", type: "password", autoComplete: "current-password", onlySignup: false },
  { id: "confirmPassword", label: "ยืนยันรหัสผ่าน", type: "password", autoComplete: "new-password", onlySignup: true },
] as const;

export function AccountForm({ signup }: { signup: boolean }) {
  const [issues, setIssues] = useState<Partial<Record<Field, string[]>>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const justRegistered = !signup && new URLSearchParams(location.search).get("registered") === "1";
  const passwordChanged = !signup && new URLSearchParams(location.search).get("passwordChanged") === "1";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setMessage("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const credentials = { email: data.get("email"), password: data.get("password") };
    const parsed = signup
      ? registrationSchema.safeParse({
          ...credentials,
          phone: data.get("phone"),
          confirmPassword: data.get("confirmPassword"),
          acceptTerms: data.get("acceptTerms") === "on",
        })
      : loginSchema.safeParse(credentials);
    if (!parsed.success) {
      const { fieldErrors } = z.flattenError(parsed.error);
      setIssues(fieldErrors);
      const firstInvalid = Object.keys(fieldErrors)[0];
      if (firstInvalid) {
        const field = form.elements.namedItem(firstInvalid);
        if (field instanceof HTMLElement) field.focus();
      }
      return;
    }

    setIssues({});
    setPending(true);
    try {
      await request("/api/auth/" + (signup ? "register" : "login"), json("POST", parsed.data));
      if (signup) {
        location.assign("/login?registered=1");
      } else {
        const session = await request<Session>("/api/auth/session");
        location.replace(accountPath(session.user.role));
      }
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 429) setMessage("ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง");
      else if (signup && (status === 400 || status === 409)) {
        setMessage("สมัครสมาชิกไม่สำเร็จ กรุณาตรวจข้อมูล หรือติดต่อพนักงานที่ร้าน");
      } else if (!signup && status === 401) {
        setMessage("เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจอีเมลและรหัสผ่าน");
      } else {
        setMessage("ระบบขัดข้องชั่วคราว กรุณาลองอีกครั้ง");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-layout">
      <div className="brand-panel">
        <img src="/rabbit-wash.png" width="1280" height="1280" alt="Rabbit Wash" />
      </div>
      <section className="form-panel" aria-labelledby="account-heading">
        <h1 id="account-heading">{signup ? "สมัครสมาชิก" : "เข้าสู่ระบบ"}</h1>
        {justRegistered && <p role="status" className="notice">สมัครสมาชิกสำเร็จแล้ว กรุณาตรวจอีเมลเพื่อยืนยันบัญชี</p>}
        {passwordChanged && <p role="status" className="notice">เปลี่ยนรหัสผ่านแล้ว กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่</p>}
        <form onSubmit={submit} noValidate aria-busy={pending}>
          <fieldset disabled={pending}>
            {inputs.filter((field) => signup || !field.onlySignup).map((field) => {
              const error = issues[field.id]?.[0];
              const hint = signup && field.id === "password" ? "ใช้รหัสผ่านอย่างน้อย 12 ตัวอักษร" : "";
              return (
                <div className="field" key={field.id}>
                  <label htmlFor={field.id}>{field.label}</label>
                  <input
                    id={field.id}
                    name={field.id}
                    type={field.type}
                    autoComplete={signup && field.type === "password" ? "new-password" : field.autoComplete}
                    autoCapitalize="none"
                    maxLength={field.type === "password" ? 128 : field.id === "email" ? 254 : 30}
                    required
                    aria-invalid={!!error}
                    aria-describedby={error || hint ? field.id + "-help" : undefined}
                  />
                  {(error || hint) && <small id={field.id + "-help"} className={error ? "field-error" : ""}>{error || hint}</small>}
                </div>
              );
            })}
            {signup && <SignupTerms error={issues.acceptTerms?.[0]} />}
            <button className="button wide" type="submit">
              {pending ? "กำลังดำเนินการ…" : signup ? "สมัครสมาชิก" : "เข้าสู่ระบบ"}
            </button>
          </fieldset>
          {message && <p role="alert" className="notice error">{message}</p>}
        </form>
        <p className="account-link">
          {signup ? "มีบัญชีแล้ว" : "ยังไม่มีบัญชี"} <a href={signup ? "/login" : "/signup"}>{signup ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}</a>
        </p>
        {!signup && <p className="account-link"><a href="/forgot-password">ลืมรหัสผ่าน</a> · <a href="/verify-email">ขออีเมลยืนยัน</a></p>}
        <ShopContact />
      </section>
    </main>
  );
}

function SignupTerms({ error }: { error?: string }) {
  return (
    <div className="terms">
      <details>
        <summary>เงื่อนไขการใช้บริการ</summary>
        <p>ใช้ข้อมูลติดต่อของคุณสำหรับบัญชี และเก็บรหัสผ่านไว้เป็นความลับ แจ้งรหัสสมาชิกกับพนักงานเมื่อสะสมหรือใช้แต้ม พนักงานเป็นผู้ยืนยันรายการที่ร้าน</p>
        <p>ซักหรืออบแบบชำระเงินได้ครั้งละ 1 แต้ม ใช้ 10 แต้มแลกซักฟรีเครื่อง 13 KG ได้ที่ร้าน การซักฟรีจากรางวัลไม่ได้แต้มเพิ่ม</p>
      </details>
      <details>
        <summary>ประกาศความเป็นส่วนตัว</summary>
        <p>Rabbit Wash ใช้อีเมลและเบอร์โทรเพื่อจัดการบัญชี ใช้รหัสสมาชิกและประวัติแต้มเพื่อให้บริการที่ร้าน และบันทึก session กับเหตุการณ์สำคัญเพื่อรักษาความปลอดภัย รหัสผ่านจัดเก็บในรูปแฮช</p>
        <p>หากต้องการสอบถามหรือขอแก้ไขข้อมูลของคุณ โปรดติดต่อพนักงาน Rabbit Wash ที่ร้าน</p>
      </details>
      <label className="checkbox">
        <input
          type="checkbox" name="acceptTerms" required
          aria-invalid={!!error} aria-describedby={error ? "terms-error" : undefined}
        />
        ยอมรับเงื่อนไขการใช้บริการและรับทราบประกาศความเป็นส่วนตัว
      </label>
      {error && <small className="field-error" id="terms-error">{error}</small>}
    </div>
  );
}
