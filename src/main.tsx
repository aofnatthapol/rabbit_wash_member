import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-sans-thai";
import { AccountForm } from "./account/account-form";
import { AccountEmailForm } from "./account/account-email";
import { Portal } from "./portal";
import "./style.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");

const path = location.pathname.replace(/\/$/, "") || "/";
let page;
switch (path) {
  case "/member":
  case "/back-office":
    page = <Portal memberArea={path === "/member"} />;
    break;
  case "/":
  case "/login":
    if (path === "/login" && new URLSearchParams(location.search).get("registered") === "1") {
      location.replace("/customer?registered=1");
    } else {
      page = <AccountForm mode="shop" />;
    }
    break;
  case "/customer":
  case "/signup":
    page = <AccountForm mode={path === "/signup" ? "signup" : "customer"} />;
    break;
  case "/forgot-password":
    page = <AccountEmailForm purpose="reset" token={null} />;
    break;
  case "/verify-email":
  case "/reset-password": {
    const fragment = location.hash.slice(1);
    const token = fragment || path === "/reset-password"
      ? new URLSearchParams(fragment).get("token") ?? "" : null;
    if (fragment) history.replaceState(null, "", location.pathname);
    page = <AccountEmailForm purpose={path === "/verify-email" ? "verify" : "reset"} token={token} />;
    break;
  }
  default:
    page = <main className="portal-content"><h1>ไม่พบหน้านี้</h1><a href="/login">กลับไปหน้าเข้าสู่ระบบ</a></main>;
}
createRoot(root).render(page);
