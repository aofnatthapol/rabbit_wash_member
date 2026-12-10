import { stdin, stdout } from "node:process";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { getPlatformProxy, unstable_readConfig } from "wrangler";
import { emailSchema, passwordSchema, phoneSchema } from "../shared/account.ts";
import { bootstrapAdmin } from "../worker/accounts/bootstrap.ts";

async function credentials() {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("กรุณารันบนเทอร์มินัลแบบโต้ตอบ");

  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (!muted) stdout.write(chunk);
      callback();
    },
  });
  const terminal = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  const abort = new AbortController();
  terminal.on("close", () => abort.abort());
  terminal.on("SIGINT", () => abort.abort());
  const options = { signal: abort.signal };
  async function passwordPrompt(label: string) {
    stdout.write(label);
    muted = true;
    try {
      return await terminal.question("", options);
    } finally {
      muted = false;
      stdout.write("\n");
    }
  }

  try {
    const email = emailSchema.safeParse(await terminal.question("อีเมลเจ้าของร้าน: ", options));
    if (!email.success) throw new Error("กรอกอีเมลให้ถูกต้อง");
    const phoneInput = (await terminal.question("เบอร์โทรสำหรับบัญชีเจ้าของร้าน (เว้นว่างได้): ", options)).trim();
    const phone = phoneSchema.optional().safeParse(phoneInput || undefined);
    if (!phone.success) throw new Error("กรอกเบอร์โทรในประเทศไทยให้ถูกต้อง");
    const password = passwordSchema.safeParse(await passwordPrompt("รหัสผ่าน (ซ่อนการพิมพ์): "));
    if (!password.success) throw new Error("รหัสผ่านต้องมี 12 ถึง 128 ตัวอักษร");
    if (password.data !== await passwordPrompt("ยืนยันรหัสผ่าน: ")) {
      throw new Error("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
    }
    return { email: email.data, phone: phone.data, password: password.data };
  } finally {
    terminal.close();
  }
}

async function main() {
  const [option, remotePath, ...extra] = process.argv.slice(2);
  if ((option && (option !== "--remote-config" || !remotePath)) || extra.length) {
    throw new Error("ใช้ --remote-config ตามด้วยไฟล์ Wrangler ของฐานปลายทาง");
  }
  const configPath = remotePath
    ? resolve(remotePath)
    : fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
  if (remotePath) {
    const binding = unstable_readConfig({ config: configPath }).d1_databases.find((db) => db.binding === "DB");
    if (!binding?.remote || !binding.database_id || binding.database_id.startsWith("00000000-")) {
      throw new Error("ไฟล์ปลายทางต้องระบุ D1 binding DB พร้อม database_id จริงและ remote: true");
    }
    console.log("ฐานข้อมูลปลายทาง " + binding.database_name + " (" + binding.database_id + ")");
  }
  const input = await credentials();
  const { env, dispose } = await getPlatformProxy<Pick<Env, "DB">>({
    configPath,
    remoteBindings: !!remotePath,
    persist: remotePath ? false : undefined,
  });
  try {
    const created = await bootstrapAdmin(env.DB, input);
    console.log(created ? "สร้างบัญชี Admin ใน D1 แล้ว" : "ฐานข้อมูลนี้ผ่านการสร้าง Admin คนแรกแล้ว");
    if (!created) process.exitCode = 1;
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: users\.(email|phone)\b/.test(error.message)) {
      throw new Error("สร้างบัญชีไม่ได้ โปรดตรวจสอบว่าอีเมลหรือเบอร์โทรผูกกับบัญชีเดิมหรือไม่");
    }
    throw new Error("สร้าง Admin ไม่สำเร็จ ตรวจสอบ migration และการเชื่อมต่อ D1 ของปลายทาง");
  } finally {
    await dispose();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error && error.name !== "AbortError" ? error.message : "ยกเลิกการสร้าง Admin");
  process.exitCode = 1;
});
