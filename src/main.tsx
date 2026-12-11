import { createRoot } from "react-dom/client";
import "@fontsource/ibm-plex-sans-thai/400.css";
import "@fontsource/ibm-plex-sans-thai/500.css";
import "@fontsource/ibm-plex-sans-thai/600.css";
import "@fontsource/ibm-plex-sans-thai/700.css";
import { AccountForm } from "./account/account-form";
import { AccountEmailForm } from "./account/account-email";
import { Portal } from "./portal";
import { findPortalRoute, rewardSettingsPath, shopAccountPath, shopAppLogin } from "./portal-routes";
import "./style.css";
import "./member-ui.css";
import "./staff-ui.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");

const path = location.pathname.replace(/\/$/, "") || "/";
const portal = findPortalRoute(path);
let page;
if (portal) {
  page = <Portal route={portal} />;
} else switch (path) {
  case "/member/notifications":
    location.replace("/member/history");
    break;
  case "/back-office":
    location.replace("/dashboard" + location.search);
    break;
  case "/dashboard/rewards/manage":
    location.replace(rewardSettingsPath + location.search + location.hash);
    break;
  case "/dashboard/account":
    location.replace(shopAccountPath + location.search + location.hash);
    break;
  case "/":
  case "/login":
  case shopAppLogin:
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
