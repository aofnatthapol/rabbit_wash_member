import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-sans-thai";
import { AccountForm } from "./account-form";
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
  case "/signup":
  case "/login":
    page = <AccountForm signup={path === "/signup"} />;
    break;
  default:
    page = <main className="portal-content"><h1>ไม่พบหน้านี้</h1><a href="/login">กลับไปหน้าเข้าสู่ระบบ</a></main>;
}
createRoot(root).render(page);
