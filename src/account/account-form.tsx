import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Phone } from "lucide-react";
import { z } from "zod";
import { loginSchema, registrationSchema, type AccountRole } from "../../shared/account";
import { ShopContact, useAccountEmailStatus } from "./account-email";
import { InstallApp } from "./install-app";
import { ApiError, json, request } from "../api";

export function accountPath(role: AccountRole) {
  return role === "member" ? "/member" : "/dashboard";
}

export type Session = { user: { id: string; role: AccountRole; emailVerified: boolean } };

type Field = "email" | "phone" | "password" | "confirmPassword" | "acceptTerms";

const inputs = [
  { id: "phone", label: "เบอร์โทร", type: "tel", autoComplete: "tel", onlySignup: true },
  { id: "email", label: "อีเมล", type: "email", autoComplete: "username", onlySignup: false },
  { id: "password", label: "รหัสผ่าน", type: "password", autoComplete: "current-password", onlySignup: false },
  { id: "confirmPassword", label: "ยืนยันรหัสผ่าน", type: "password", autoComplete: "new-password", onlySignup: true },
] as const;

export function AccountForm({ mode }: { mode: "shop" | "customer" | "signup" }) {
  const signup = mode === "signup";
  const shop = mode === "shop";
  const [issues, setIssues] = useState<Partial<Record<Field, string[]>>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const query = new URLSearchParams(location.search);
  const justRegistered = !signup && query.get("registered") === "1";
  const signInRequired = !signup && query.get("signin") === "required";
  const emailEnabled = useAccountEmailStatus(mode === "customer") === "enabled";
  const passwordChanged = !signup && query.get("passwordChanged") === "1";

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
      await request(signup ? "/api/auth/register" : "/api/auth/login?area=" + mode, json("POST", parsed.data));
      if (signup) {
        location.assign("/customer?registered=1");
      } else {
        const session = await request<Session>("/api/auth/session?area=" + mode);
        location.replace(accountPath(session.user.role));
      }
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 429) setMessage("ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง");
      else if (signup && error instanceof ApiError && error.code === "member_code_capacity_reached") {
        setMessage("รหัสสมาชิกสำหรับปีนี้เต็มแล้ว กรุณาติดต่อพนักงานที่ร้าน");
      }
      else if (signup && (status === 400 || status === 409)) {
        setMessage("สมัครสมาชิกไม่สำเร็จ กรุณาตรวจข้อมูล หรือติดต่อพนักงานที่ร้าน");
      } else if (!signup && status === 401) {
        setMessage(shop ? "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจอีเมลและรหัสผ่านบัญชีร้าน"
          : "เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจอีเมลและรหัสผ่านสมาชิก");
      } else {
        setMessage("ระบบขัดข้องชั่วคราว กรุณาลองอีกครั้ง");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-layout account-layout">
      <div className="brand-panel">
        <div className="auth-brand">
          <img src={shop ? "/icons/rabbit-shop-192.png" : "/rabbit-wash.png"} width="64" height="64" alt=""
            className={shop ? "shop-brand-icon" : undefined} />
          <strong>{shop ? "Rabbit Wash Shop" : "Rabbit Wash Member"}</strong>
        </div>
        <a className="contact-jump" href="#shop-contact"><Phone size={16} aria-hidden="true" />ติดต่อร้าน</a>
      </div>
      <section className="form-panel" aria-labelledby="account-heading">
        <div className="auth-heading">
          <h1 id="account-heading">{shop ? "เข้าสู่ระบบร้าน" : signup ? "สมัครสมาชิก" : "เข้าสู่ระบบสมาชิก"}</h1>
          <p>{shop ? "สำหรับเจ้าของร้านและพนักงาน Rabbit Wash" : signup
            ? "สะสมแต้มจากการซักและอบ เพื่อแลกซักฟรี" : "ดูแต้มสะสม รางวัล และประวัติการใช้บริการ"}</p>
        </div>
        {justRegistered && <p role="status" className="notice success">สมัครสมาชิกสำเร็จแล้ว กรุณาเข้าสู่ระบบ{emailEnabled && " และตรวจอีเมลเพื่อยืนยันบัญชี"}</p>}
        {passwordChanged && <p role="status" className="notice success">เปลี่ยนรหัสผ่านแล้ว กรุณาเข้าสู่ระบบด้วยรหัสผ่านใหม่</p>}
        {signInRequired && <p role="status" className="notice">
          {shop ? "กรุณาใช้บัญชีร้านเพื่อเปิดแดชบอร์ดและให้แต้ม" : "กรุณาเข้าสู่ระบบด้วยบัญชีสมาชิก"}
        </p>}
        {message && <p role="alert" className="notice error">{message}</p>}
        <form onSubmit={submit} noValidate aria-busy={pending}>
          <fieldset disabled={pending}>
            {inputs.filter((field) => signup || !field.onlySignup).map((field) => {
              const error = issues[field.id]?.[0];
              const hint = signup && field.id === "password" ? "ใช้รหัสผ่านอย่างน้อย 12 ตัวอักษร" : "";
              return (
                <div className="field" key={field.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <label htmlFor={field.id}>{field.label}</label>
                    {mode === "customer" && field.id === "password" && <a className="text-sm" href="/forgot-password">ลืมรหัสผ่าน?</a>}
                  </div>
                  <div className={field.id === "password" ? "password-field" : undefined}>
                    <input
                      id={field.id}
                      name={field.id}
                      type={field.id === "password" && showPassword ? "text" : field.type}
                      autoComplete={signup && field.type === "password" ? "new-password" : field.autoComplete}
                      autoCapitalize="none"
                      maxLength={field.type === "password" ? 128 : field.id === "email" ? 254 : 30}
                      required
                      aria-invalid={!!error}
                      aria-describedby={error || hint ? field.id + "-help" : undefined}
                    />
                    {field.id === "password" && <button type="button" className="password-visibility"
                      aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"} aria-controls={field.id}
                      onClick={() => setShowPassword((visible) => !visible)}>
                      {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                    </button>}
                  </div>
                  {(error || hint) && <small id={field.id + "-help"} className={error ? "field-error" : ""} role={error ? "alert" : undefined}>{error || hint}</small>}
                </div>
              );
            })}
            {signup && <SignupTerms error={issues.acceptTerms?.[0]} />}
            <button className="button wide" type="submit">
              {pending ? "กำลังดำเนินการ…" : signup ? "สมัครสมาชิก" : shop ? "เข้าสู่ระบบร้าน" : "เข้าสู่ระบบสมาชิก"}
            </button>
          </fieldset>
        </form>
        {shop ? <p className="account-link">สำหรับลูกค้า <a href="/customer">ไปยังหน้าสมาชิก</a></p> : <>
          <p className="account-link">
            {signup ? "มีบัญชีแล้ว" : "ยังไม่มีบัญชี"} <a href={signup ? "/customer" : "/signup"}>{signup ? "เข้าสู่ระบบสมาชิก" : "สมัครสมาชิก"}</a>
          </p>
          {!signup && emailEnabled && <p className="account-link text-sm"><a href="/verify-email">ขออีเมลยืนยันอีกครั้ง</a></p>}
        </>}
        {!signup && <InstallApp />}
      </section>
      <ShopContact id="shop-contact" />
    </main>
  );
}

function SignupTerms({ error }: { error?: string }) {
  return (
    <div className="terms">
      <details>
        <summary>เงื่อนไขการใช้บริการ</summary>
        <p>ใช้ข้อมูลติดต่อของคุณสำหรับบัญชี และเก็บรหัสผ่านไว้เป็นความลับ แจ้งรหัสสมาชิกกับพนักงานเมื่อสะสมหรือใช้แต้ม พนักงานเป็นผู้ยืนยันรายการที่ร้าน</p>
        <p>ซักหรืออบแบบชำระเงินได้ครั้งละ 1 แต้ม ดูรายการรางวัลที่เปิดให้แลกและแต้มที่ใช้ได้ในหน้ารางวัล บริการฟรีจากรางวัลไม่ได้แต้มเพิ่ม</p>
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
      {error && <small className="field-error" id="terms-error" role="alert">{error}</small>}
    </div>
  );
}
