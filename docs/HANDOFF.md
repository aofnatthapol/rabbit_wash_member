# Rabbit Wash Member — ส่งต่องาน

Baseline `6447b9f589f806826faa3e9be5089293a8386db3` บน `main` เอกสารนี้สรุปจาก [README](../README.md), `package.json`, config ที่จำเป็น และผลจากงานเดิม

## Stack และโครงสร้าง

- Node.js 24 ขึ้นไป, React 19, TypeScript, Vite และฟอนต์ Noto Sans Thai หน้าเว็บและโลโก้อยู่ใน `src/` และ `public/`
- Cloudflare Worker และ Workers Static Assets รับหน้าเว็บและคำขอ `/api/*` โค้ดทางเข้าและ Hono API อยู่ใน `worker/` ส่วน schema ตรวจข้อมูลและกติการ่วมอยู่ใน `shared/`
- Cloudflare D1 เก็บข้อมูลหลักทั้งหมด ใช้ `migrations/` สำหรับ schema, `scripts/` สำหรับ bootstrap Admin และ `test/` สำหรับทดสอบบน Workers runtime
- `wrangler.jsonc` ใช้ local D1 ส่วน `deploy/wrangler.example.jsonc` เป็นแม่แบบ config สำหรับปลายทาง ไฟล์ config เฉพาะ staging และ production ถูก ignore

## บัญชีและเหตุผลที่ใช้ Durable Objects

Better Auth ใช้อีเมลกับรหัสผ่าน scrypt และเก็บ credential กับ session ใน D1 API ตรวจบทบาท Admin, Staff, Member และตรวจเจ้าของข้อมูลจาก session คำขอเปลี่ยนข้อมูลตรวจ origin การสมัครและ login มี rate limit การปิดบัญชีหรือเปลี่ยนรหัสผ่านเพิกถอน session เดิม และสร้าง Admin คนแรกได้ครั้งเดียวผ่านคำสั่ง bootstrap ที่รับรหัสผ่านแบบซ่อน

การรัน scrypt ใน HTTP Worker เคยเกินเพดาน CPU 10 ms ของ Free และการย้ายเฉพาะ scrypt ยังเหลือบางคำขอเกินเพดาน ปัจจุบัน Worker ชั้นหน้าส่ง `/api/*` ผ่าน `API_RUNTIME` ไปยัง Durable Object แบบ SQLite ใน APAC ให้ Hono ประมวลผล API โดยคง scrypt เดิมและใช้ D1 เป็นที่เก็บข้อมูลทั้งหมด ชื่อคลาสใน config คือ `PasswordHasher` และ migration tag คือ `password-hasher-v1` เพื่อรักษา namespace เดิมที่ deploy แล้ว

## ตารางและ migrations

| Migration | สิ่งที่เพิ่ม |
|---|---|
| `0001_auth_and_member.sql` | `users`, `account`, `session`, `verification`, `members` |
| `0002_account_controls.sql` | เวอร์ชันและเวลายอมรับเงื่อนไขใน `members`, `audit_log` และ trigger ควบคุม session เมื่อบัญชีถูกปิด |
| `0003_points_and_shop.sql` | `point_transactions`, `settings`, trigger อัปเดตยอดแต้มและป้องกันแก้หรือลบ ledger รวมถึง action เพิ่มเติมใน `audit_log` |

## ฟีเจอร์และสถานะ

- **ทำแล้ว** สมัครและเข้าสู่ระบบภาษาไทย หน้าสมาชิกพร้อมยอดแต้ม รางวัล ประวัติแบ่งหน้า โปรไฟล์ เปลี่ยนรหัสผ่าน และติดต่อร้าน หลังบ้านค้นหาสมาชิก รับและแลกแต้ม กรองประวัติ จัดการพนักงาน และตั้งค่าช่องทางติดต่อ
- **กติกาหลัก** ซักหรืออบที่จ่ายเงินได้ครั้งละ 1 แต้ม ใช้ 10 แต้มแลกซักฟรี 13 KG ที่ร้าน การซักฟรีไม่เพิ่มแต้ม Staff/Admin ยืนยันแลก ส่วนการปรับหรือกลับรายการต้องเป็น Admin และระบุเหตุผล รายการแต้มเก็บผู้ทำรายการและรายการกลับอ้างถึงต้นฉบับ โดยกลับได้ครั้งเดียว
- **การป้องกันรายการแต้มซ้ำ** D1 batch บันทึก ledger และยอดแต้มพร้อมกัน และตรวจยอดก่อนหักแต้ม ระบบใช้ idempotency key กันคำขอซ้ำและดัชนี unique กันเลขอ้างอิงซ้ำสำหรับบริการประเภทเดียวกัน หน้า Staff แจ้งเมื่อ API คืนรายการเดิมหรือพบข้อมูลขัดแย้ง เลขอ้างอิงยังกรอกได้ตามความพร้อมของหน้าร้าน หากไม่มีเลขอ้างอิงและใช้คีย์คำขอใหม่ ระบบระบุไม่ได้ว่าเป็นบริการเดิม
- **ยังไม่ครบ** การยืนยันอีเมลและกู้บัญชีทางอีเมลยังไม่มีการส่งจริง ข้อมูลทดสอบเป็นข้อมูลสมมติ ส่วนระบบบัญชีและแต้มหลักใช้ D1 จริงใน staging
- **Local** ค่าเริ่มต้นคือ `http://127.0.0.1:5173` ใช้ D1 จำลอง ชุดทดสอบใช้ฐานแยก รอบนี้ยังไม่ได้ยืนยันว่า dev server กำลังรัน
- **Staging** จากงานเดิม deploy บน Workers Free พร้อม D1 และ HTTPS ของตัวเอง ใช้ข้อมูลสมมติ เคยทดสอบเส้นทางบัญชีและซ้อมกู้คืนไปยังฐานแยก ฐานกู้คืนในรอบนั้นไม่มีรายการแต้ม ตรวจการกู้ยอดเทียบ ledger แยกใน local
- **Production** ยังไม่ได้ deploy ตามสถานะล่าสุดที่บันทึก รอบนี้ยังไม่ได้ยืนยันสถานะ Cloudflare หรือทดสอบ staging ซ้ำ

## ผลตรวจ

- **รอบ handoff** รันอย่างละหนึ่งครั้ง `npm test` ผ่าน 21 กรณีใน 4 ไฟล์ และ `npm run build` ผ่านทั้ง Worker และ client
- **ตรวจระบบแต้มในเครื่อง** `npm test -- test/points.test.ts` ผ่าน 7 กรณี รวมถึงการส่งคำขอซ้ำ การย้อนทั้งสองบรรทัดเมื่อเลขอ้างอิงชน การแลกพร้อมกันที่ยอด 10 แต้ม สิทธิ์ Admin และการป้องกันยอดติดลบหรือกลับรายการซ้ำ
- **ตรวจการเปลี่ยนรหัสผ่านและการเพิกถอน session ของ Admin ในเครื่อง** `npm test -- test/password.test.ts test/accounts.test.ts` ผ่าน 8 กรณีใน 2 ไฟล์ หลังให้ Miniflare ใช้โฟลเดอร์ชั่วคราวใน workspace เทสต์ยืนยันว่า `GET /api/admin/accounts` ตอบ `200` สำหรับสอง session ก่อนเปลี่ยนรหัส และตอบ `401` เมื่อส่งคุกกี้เดิมทั้งสองหลังเปลี่ยนรหัส รหัสเดิมเข้าสู่ระบบได้ผล `401` ส่วน session จากรหัสใหม่เรียก API เดียวกันได้ `200` ผลการเปลี่ยนรหัสและเพิกถอน session ของบัญชี Admin บน staging ยังไม่ได้ยืนยัน
- **ผลเดิมใน README** เคยผ่าน lint และ typecheck, ตรวจ Chrome และซ้อม export/import ของ D1 บน staging รุ่นล่าสุด CPU ของ Worker ชั้นหน้าอยู่ที่ 0–1 ms ในตัวอย่างสมัคร 3 ครั้ง เข้าสู่ระบบ 6 ครั้ง และเปลี่ยนรหัสผ่าน 3 ครั้ง
- **ยังไม่ได้ยืนยันรอบนี้** lint, typecheck, เบราว์เซอร์, CPU และโหลดบน staging, การกู้คืนฐานระยะไกล และความพร้อม production

## งานค้างตามลำดับ

1. เปลี่ยนรหัสผ่าน **Admin staging** เพราะเคยเขียนไว้ใน README ฉบับทำงาน แม้ลบออกก่อน baseline แล้ว ให้เพิกถอน session เดิมและตรวจรหัสใหม่เมื่อได้รับอนุมัติเปลี่ยนบัญชี
2. ตรวจความเป็นส่วนตัว ข้อมูลติดต่อร้าน โดเมน และการแยก Worker, D1, rate limit และ secret ก่อนอนุมัติ production
3. ตัดสินใจและทดสอบ flow ยืนยันอีเมลและกู้บัญชีด้วยบริการส่งจริง รวมถึงกรณีลิงก์หมดอายุและเพิกถอน session
4. ตรวจโหลดและโควตา Free เพิ่ม และซ้อมกู้คืนบน staging ด้วย ledger สมมติที่มีรายการก่อนเปิดใช้จริง

## คำสั่งที่มี

- **Development** `npm ci`, ตั้ง `.dev.vars` ตาม README, `npm run db:migrate:local`, `npm run dev`, `npm run preview`
- **Admin** `npm run admin:bootstrap:local` และ `npm run admin:bootstrap:remote -- <bootstrap-config>` สำหรับ D1 ปลายทางที่อนุมัติ
- **Checks** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` มี `npm run typegen` สำหรับสร้าง types ของ bindings
- **Deploy** ใช้ขั้นตอนใน README ตั้ง `CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH` ให้ตรงปลายทาง แล้วรัน `npm run build` และ `npx wrangler deploy --dry-run` คำสั่ง deploy จริงคือ `npx wrangler deploy --secrets-file <private-file>` และใช้เมื่อได้รับอนุมัติ ไม่มี npm script ชื่อ `deploy`

## ขอบเขตแนะนำสำหรับ 4 แชท

| แชท | ขอบเขต |
|---|---|
| Audit | ตรวจโค้ดและการตั้งค่าแบบอ่านอย่างเดียว เน้นสิทธิ์ ความเป็นส่วนตัว secrets และความถูกต้องของ ledger ส่งข้อค้นพบพร้อมหลักฐาน |
| Backend/Security | รับข้อค้นพบด้าน API และบัญชีเป็นงานย่อย จัดการเปลี่ยนรหัส Admin staging และออกแบบ email verification/recovery ภายใต้ขอบเขตที่อนุมัติ |
| UI/UX | ตรวจเส้นทางใช้งานภาษาไทย การเข้าถึงบนมือถือและคีย์บอร์ด รวมถึงความชัดเจนของยอดแต้มและการยืนยันแลก |
| QA/Release | รันชุดตรวจ ทดสอบสิทธิ์และแต้มพร้อมกัน ตรวจ CPU/โควตา ซ้อมกู้คืน และจัดหลักฐานก่อนขออนุมัติ deploy |
