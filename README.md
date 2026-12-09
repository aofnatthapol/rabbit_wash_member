# Rabbit Wash Member

ระบบสมาชิกร้านสะดวกซัก Rabbit Wash ใช้ React และ TypeScript สำหรับหน้าเว็บ, Cloudflare Workers รับคำขอ และ Hono ใน Durable Object ประมวลผล API ภายในระบบ บัญชี แต้ม แฮชรหัสผ่าน scrypt และ session เก็บใน D1

## ## บัญชี Admin ทดสอบสำหรับ staging

ตั้งค่า Admin คนแรกด้วยขั้นตอน bootstrap ในหัวข้อเตรียม staging และ production จากนั้นใช้ URL `https://<worker-name>.<account-subdomain>.workers.dev/login` ของสภาพแวดล้อมที่ตั้งค่าไว้

- อีเมล `<staging-admin-email>`
- รหัสผ่าน `<staging-admin-password>`

ใช้รหัสผ่านอย่างน้อย 12 ตัวอักษรและกรอกผ่าน prompt แบบซ่อนของคำสั่ง bootstrap เก็บข้อมูลเข้าสู่ระบบในพื้นที่ส่วนตัวของผู้ดูแล

รันในเครื่อง

ต้องใช้ Node.js 24 ขึ้นไป เปิด PowerShell ในโฟลเดอร์โปรเจกต์และรัน

```powershell
npm ci
node -e "require('node:fs').writeFileSync('.dev.vars', 'BETTER_AUTH_SECRET=' + require('node:crypto').randomBytes(32).toString('hex') + '\n', { flag: 'wx' })"
npm run db:migrate:local
npm run dev
```

คำสั่งสร้าง secret จะสร้างไฟล์ใหม่เท่านั้น หากมี `.dev.vars` ที่ใช้งานได้แล้วให้ข้ามบรรทัดนั้น เก็บ secret แยกตามสภาพแวดล้อมและอย่าเก็บไฟล์นี้ใน version control

เปิด [หน้าเข้าสู่ระบบ](http://127.0.0.1:5173/login), [หน้าสมัครสมาชิก](http://127.0.0.1:5173/signup) หรือ [API health](http://127.0.0.1:5173/api/health) ให้ใช้ origin `http://127.0.0.1:5173` ตาม `APP_ORIGIN` เพราะ API ตรวจ origin ของคำขอที่เปลี่ยนข้อมูล

คำสั่ง migration ใช้ `--local` และเก็บสถานะจำลองใน `.wrangler/state` ฐานในชุดทดสอบจะแยกจากฐาน local และใช้ข้อมูลสมมติ

## สร้าง Admin คนแรกในเครื่อง

เมื่อรัน migration แล้ว ให้เรียกคำสั่งนี้จาก PowerShell แบบโต้ตอบ

```powershell
npm run admin:bootstrap:local
```

คำสั่งขออีเมล รหัสผ่าน และการยืนยันรหัสผ่าน โดยซ่อนรหัสผ่านขณะพิมพ์และไม่รับรหัสผ่านผ่านอาร์กิวเมนต์ ตั้งรหัสผ่านอย่างน้อย 12 ตัวอักษร ใช้อีเมลที่ยังไม่ผูกกับบัญชีอื่น แล้วเข้าผ่านหน้าเข้าสู่ระบบปกติ ระบบจะพา Admin ไปหลังบ้าน คำสั่งสร้าง Admin คนแรกได้ครั้งเดียวต่อฐานและบันทึกเหตุการณ์ใน `audit_log` คำสั่งนี้ใช้ binding จำลองของ Wrangler และตั้ง `remoteBindings: false`

## คำสั่งตรวจสอบ

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run typecheck` สร้าง types ของ Workers bindings ด้วย Wrangler ก่อนเรียก TypeScript ชุดทดสอบใช้ Workers runtime และรัน SQL migration ชุดเดียวกับ local

ใช้ `npm run preview` เพื่อตรวจผล build ที่ origin เดิมหลังหยุด dev server ตัว Vite plugin เก็บสำเนา secret สำหรับ preview ไว้ในโฟลเดอร์ build ฝั่ง Worker จึงควรเก็บ `dist/` ที่สร้างพร้อม secret ไว้ในเครื่อง สำหรับ build บน CI หรือ remote ให้ตั้ง secrets ที่ Worker ปลายทาง

ผลตรวจ Milestone 2 ในเครื่องผ่าน lint, typecheck, build และชุดทดสอบ Workers/D1 13 กรณี ทดลอง bootstrap ผ่านเทอร์มินัลในฐานข้อมูลทดสอบแยก และใช้ Chrome ตรวจฟอร์มที่ความกว้าง 360 และ 1280 พิกเซล รวมถึงการสมัคร การเข้าสู่ระบบ การออกจากระบบ และการปิดแล้วเปิดบัญชีจากหลังบ้าน

## ระบบบัญชี

| เส้นทาง | ใช้งาน |
|---|---|
| `GET /api/health` | ตรวจว่า Worker ติดต่อ D1 ได้ |
| `POST /api/auth/register` | รับ `email`, `phone`, `password`, `confirmPassword` และ `acceptTerms: true` เป็น JSON แล้วสร้างบัญชี Member |
| `POST /api/auth/login` | รับอีเมลและรหัสผ่านเป็น JSON แล้วตั้ง session cookie |
| `GET /api/auth/session` | คืนข้อมูลขั้นต่ำของผู้ที่เข้าสู่ระบบ |
| `POST /api/auth/logout` | เพิกถอน session ปัจจุบันและล้าง cookie |
| `GET /api/member/me` | ใช้ session เพื่อคืนข้อมูลบัญชีของ Member ที่เข้าสู่ระบบ |
| `GET /api/staff/members/:code` | ให้ Staff หรือ Admin ตรวจรหัสสมาชิกและสถานะบัญชี |
| `GET /api/admin/accounts` | ให้ Admin ดูบัญชีสมาชิกและพนักงานแบบแบ่งหน้า |
| `PATCH /api/admin/accounts/:id/status` | ให้ Admin เปิดหรือปิดบัญชี Member หรือ Staff ด้วย `{ "active": boolean }` |

อีเมลใช้ตัวพิมพ์เล็กและตัดช่องว่างหัวท้าย เบอร์ไทยเก็บด้วยรหัสประเทศ `+66` การสมัครเขียนบัญชี credential โปรไฟล์สมาชิก และเวลาและเวอร์ชันที่ยอมรับเงื่อนไขผ่าน D1 batch เดียว ข้อมูลติดต่อยังไม่ผ่านการยืนยัน

การปิดบัญชีเพิกถอน session ทุกอุปกรณ์ใน transaction เดียวกับการเปลี่ยนสถานะ เมื่อเปิดใหม่เจ้าของบัญชีต้องเข้าสู่ระบบใหม่ ประวัติเปิดและปิดบัญชี รวมถึงการสร้างบัญชีพนักงานและการเปลี่ยนช่องทางติดต่อ เก็บผู้ดำเนินการ บัญชีเป้าหมาย และเวลาใน `audit_log`

ระบบใช้ Better Auth session อายุ 7 วันนับจากการเริ่มหรือการต่ออายุ ตรวจสิทธิ์ที่ API และจำกัดการลองสมัครและเข้าสู่ระบบตาม IP โดยการเข้าสู่ระบบมีตัวนับตามอีเมลที่ normalize แล้วด้วย ตัวนับของ Workers ประมาณการแยกตามตำแหน่ง Cloudflare ([Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/))

## แต้มและหลังบ้าน

เข้า [หลังบ้าน](http://127.0.0.1:5173/back-office) ด้วยบัญชี Staff หรือ Admin ค้นด้วยรหัสสมาชิก เบอร์โทร หรืออีเมลแบบตรงรายการ เปิดสมาชิกแล้วเลือกบริการที่ชำระเงิน หรือตรวจยอดก่อนและหลังเพื่อยืนยันแลกซักฟรีที่ร้าน ประวัติของสมาชิกแบ่งหน้าและกรองตามประเภทรายการได้

- ซักและอบอย่างละ 1 แต้ม เมื่อเลือกทั้งสองบริการ D1 จะบันทึกสองรายการและเปลี่ยนยอดพร้อมกัน
- ซักฟรีเครื่อง 13 KG ใช้ 10 แต้มและไม่ได้แต้มเพิ่ม อบที่จ่ายแยกยังได้ 1 แต้ม หากมีเลขอ้างอิง ให้ใช้เลขเดียวกันสำหรับบริการในบิลเดียวกัน ระบบแยกซักกับอบและป้องกันบันทึกประเภทเดียวกันซ้ำ หากไม่มีเลขอ้างอิงให้ตรวจจากรายการจริงที่ร้านก่อนยืนยัน
- Admin ปรับแต้มและกลับรายการได้โดยระบุเหตุผล ระบบเก็บประวัติเดิม ป้องกันยอดติดลบ และป้องกันกลับรายการซ้ำ
- เมนู **บัญชีและตั้งค่าร้าน** ให้ Admin สร้างบัญชี Staff เปิดหรือปิดบัญชี และแก้ช่องทางติดต่อร้าน ส่วนคัดลอกลิงก์ใช้ URL สมัครและหน้าสมาชิกแบบทั่วไป

`point_transactions` เป็นประวัติแบบเพิ่มรายการและใช้ trigger อัปเดต `members.points` ภายในคำสั่งเขียนเดียวกัน D1 batch ครอบคลุมกรณีซักพร้อมอบ คีย์เดิมที่ส่งข้อมูลเดิมจะได้ผลเดิม หากการตอบกลับไม่แน่ชัด ให้ยืนยันจากรายการเดิมอีกครั้งหรือเปิดดูประวัติก่อนทำรายการใหม่ ตาราง `settings` เก็บช่องทางติดต่อร้านหนึ่งแถว กติกาแต้มถูกกำหนดไว้ในโค้ด

ผลตรวจ Milestone 3 ผ่าน lint, typecheck, build และชุดทดสอบ Workers/D1 รวม 19 กรณี ทดสอบใน Chrome ด้วยข้อมูลสมมติที่ความกว้าง 360 และ 1280 พิกเซล ครอบคลุมรับแต้ม ปรับแต้ม ยืนยันแลกจาก 10 เหลือ 0 กรองประวัติ บันทึกช่องทางติดต่อ และสร้างพนักงาน

## หน้าสมาชิก

[หน้าสมาชิก](http://127.0.0.1:5173/member) แสดงยอดแต้มปัจจุบัน จำนวนครั้งที่แลกได้ แต้มคงเหลือเมื่อแลกครบ และความคืบหน้าสู่สิทธิ์ถัดไป ตัวอย่าง 23 แต้มจะแสดงแลกได้ 2 ครั้ง เหลือ 3 แต้มหลังแลกครบ ยอดจริงจะเปลี่ยนเมื่อพนักงานยืนยันรายการที่ร้าน หน้าเดียวกันมีรหัสสมาชิก ประวัติแบบแบ่งหน้า โปรไฟล์ และช่องทางติดต่อร้าน

การเปลี่ยนรหัสผ่านต้องยืนยันรหัสผ่านปัจจุบัน ระบบอัปเดตแฮชของ Better Auth และเพิกถอน session ทุกอุปกรณ์พร้อมกันใน D1 จากนั้นให้เข้าสู่ระบบด้วยรหัสผ่านใหม่

ผลตรวจ Milestone 4 ในเครื่องผ่าน lint, typecheck, build และชุดทดสอบ Workers/D1 รวม 21 กรณี ตรวจหน้าสมาชิกใน Chrome ที่ 360 และ 1280 พิกเซลด้วยคีย์บอร์ดและข้อมูลสมมติ ซ้อม export/import ข้ามฐาน D1 local สองฐานแล้วได้ยอดและผลรวมประวัติคืนตรงกันที่ 23 แต้ม ตรวจ config staging ด้วย `wrangler deploy --dry-run` โดยใช้ D1 ID ตัวอย่างและไม่มี secret ของ local ในผล build staging

## เตรียม staging และ production

รันคำสั่ง Cloudflare หลังยืนยันบัญชีและได้รับอนุมัติสำหรับสภาพแวดล้อมนั้นแล้ว ตัวอย่างใช้ PowerShell และ staging ให้ทำ production แยกด้วยชื่อ Worker, โดเมน, D1, namespace ของ rate limit และ secrets ของตัวเอง

1. ใช้ `npx wrangler login` หรือโปรไฟล์ Cloudflare ที่ได้รับสิทธิ์กับบัญชีปลายทาง จากนั้นใช้ `npx wrangler d1 create rabbit-wash-member-staging` แล้วบันทึก `database_id` ที่ได้
2. คัดลอก [ไฟล์ตั้งค่า](deploy/wrangler.example.jsonc) ไปที่ `deploy/staging/wrangler.jsonc` กรอก D1 ID จริง และกำหนด `APP_ORIGIN` ให้ตรงกับ URL HTTPS ที่ใช้เข้าระบบทุกตัวอักษร สำหรับ production ให้ใช้โดเมนของร้านและตั้ง route ในไฟล์ production
3. สร้าง `BETTER_AUTH_SECRET` แบบสุ่มอย่างน้อย 32 ไบต์สำหรับแต่ละสภาพแวดล้อม เก็บไฟล์ secrets แบบ JSON นอก workspace ในตำแหน่งที่มีสิทธิ์เข้าถึงเฉพาะผู้ดูแลระหว่าง deploy อย่าใช้ secret ของ local ซ้ำ

```powershell
npx wrangler d1 migrations list DB --remote --config deploy/staging/wrangler.jsonc
npx wrangler d1 migrations apply DB --remote --config deploy/staging/wrangler.jsonc
$env:CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH = "deploy/staging/wrangler.jsonc"
npm run build
npx wrangler deploy --dry-run
# ใช้ไฟล์ secrets จริงที่จัดเก็บไว้นอก workspace และรันเมื่อได้รับอนุมัติให้ deploy
npx wrangler deploy --secrets-file C:/private/rabbit-staging-secrets.json
Remove-Item Env:CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH
```

ตรวจชื่อ Worker และ D1 ID ที่ build ใช้ก่อน deploy และทำ build ใหม่ก่อนสลับสภาพแวดล้อม เพราะ Wrangler จะอ่าน config ของผล build ล่าสุด หลัง deploy ตรวจ HTTPS, `/api/health`, สมัครและเข้าสู่ระบบด้วยข้อมูลสมมติ และการแยกฐานจาก production [Cloudflare Vite + Wrangler](https://developers.cloudflare.com/workers/local-development/wrangler-vs-vite/), [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)

ไฟล์ตั้งค่าระบุ Durable Object แบบ SQLite พร้อม migration tag `password-hasher-v1` และใช้ binding `API_RUNTIME` สำหรับเส้นทาง API เท่านั้น ระบบคงชื่อ class ที่ Cloudflare ใช้ใน migration เพื่อรองรับการอัปเดตจาก staging รุ่นเดิม API กระจายตาม IP ไปยัง Durable Object ใน APAC โดยใช้ D1 สำหรับข้อมูลทั้งหมด โควตา Durable Objects บน Free คือ 100,000 คำขอและ 13,000 GB-s ต่อวัน ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/))

สร้าง Admin คนแรกบนฐานปลายทางผ่านเทอร์มินัลของผู้ดูแล คัดลอก config ของสภาพแวดล้อมเดียวกันเป็น `wrangler.bootstrap.jsonc` ในโฟลเดอร์เดียวกัน เพิ่ม `"remote": true` เฉพาะใน binding `DB` แล้วรัน `npm run admin:bootstrap:remote -- deploy/staging/wrangler.bootstrap.jsonc` ตรวจชื่อและ ID บนหน้าคำสั่งก่อนกรอกรหัสผ่าน คำสั่งใช้ remote binding ของ Wrangler และรองรับ bootstrap ครั้งเดียว ส่วนคำสั่ง `admin:bootstrap:local` ใช้ฐานจำลอง [Wrangler API](https://developers.cloudflare.com/workers/wrangler/api/)

## สำรองและกู้คืน

ก่อน migration หรือการเปลี่ยนแปลงที่กระทบข้อมูล ให้บันทึกเวลา UTC หรือ bookmark ของ D1 และ export เก็บไว้ในพื้นที่เข้ารหัสที่จำกัดสิทธิ์ เพราะไฟล์มีข้อมูลลูกค้าและแฮชรหัสผ่าน ตัวอย่าง export หลังตรวจว่า config ชี้ฐานที่ต้องการแล้ว

```powershell
npx wrangler d1 export DB --remote --config deploy/staging/wrangler.jsonc --output C:/private/rabbit-staging-backup.sql
```

- **ซ้อมกู้จากไฟล์** สร้าง D1 ใหม่ที่ยังว่างใน staging ตั้ง config แยกให้ชี้ฐานที่สร้างสำหรับกู้คืน แล้วรัน `npx wrangler d1 execute DB --remote --config <restore-config> --file <backup.sql>` ตรวจ schema ประวัติ migration จำนวนสมาชิก ยอดคงเหลือเทียบผลรวม ledger และการสมัคร เข้าสู่ระบบ รับแต้ม และแลกแต้มด้วยข้อมูลสมมติ ปิด session ที่มากับข้อมูลสำรองก่อนให้ผู้ใช้เข้า หรือหมุน secret ของสภาพแวดล้อมที่กู้
- **Time Travel** หยุดการเขียนและเก็บสำเนาปัจจุบันก่อนกลับเวลา ขออนุมัติเวลาที่จะย้อนและตรวจ D1 ID ใช้ `npx wrangler d1 time-travel restore DB --config <target-config> --bookmark <bookmark>` การย้อนเวลาเปลี่ยนข้อมูลทั้งฐานและตัดรายการหลังจุดกู้คืน จด bookmark ล่าสุดไว้และตรวจยอดกับ ledger ก่อนเปิดระบบอีกครั้ง Free เก็บ Time Travel ได้ 7 วัน

[D1 Export และ Import](https://developers.cloudflare.com/d1/best-practices/import-export-data/), [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## ข้อจำกัดและตรวจรับก่อนเปิดจริง

- Workers Free จำกัด 100,000 คำขอต่อวันและ CPU 10 ms ต่อคำขอ D1 Free อ่านได้ 5 ล้านแถวและเขียนได้ 100,000 แถวต่อวัน สูงสุด 500 MB ต่อฐาน ตรวจ CPU ของสมัคร เข้าสู่ระบบ และเปลี่ยนรหัสผ่านบน staging โดยคง work factor ที่ปลอดภัย [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- การยืนยันอีเมลและรีเซ็ตรหัสผ่านยังไม่ได้เชื่อมบริการส่งจริง ทางเลือกคือ Resend Free 100 ฉบับต่อวันและ 3,000 ฉบับต่อเดือน ไม่ต้องกรอกข้อมูลชำระเงิน แต่ต้องมีโดเมนผู้ส่งที่ยืนยันแล้ว หากยังไม่เปิดอีเมล ให้ Admin รับคำขอที่ร้านเฉพาะเมื่อมีหลักฐานความเป็นเจ้าของที่ตรวจได้อย่างอิสระ เบอร์ อีเมล และรหัสสมาชิกที่ผู้ขอแจ้งเพียงอย่างเดียวใช้กู้บัญชีไม่ได้ ขั้นตอนส่งมอบรหัสใช้ครั้งเดียวและเพิกถอน session ต้องผ่านการทดสอบก่อนนำมาเปิดใช้ [Resend Pricing](https://resend.com/pricing), [Resend Free Tier](https://resend.com/legal/terms-of-service), [Verified Domains](https://resend.com/docs/dashboard/domains/introduction)
- ตรวจประกาศความเป็นส่วนตัวและกรอกช่องทางติดต่อจริง ตรวจ HTTPS, คุกกี้ Secure, สิทธิ์สามบทบาท, เลขอ้างอิงซ้ำ, การแลกพร้อมกัน และการตรวจยอดจากฐานที่กู้คืนแล้ว ก่อนรับข้อมูลลูกค้าจริง

### ผลตรวจ staging บน Workers Free

Worker และ D1 ของ staging แยกกันจาก production ใช้ข้อมูลสมมติเท่านั้น ตรวจผ่าน HTTPS ที่ URL staging ที่กำหนดใน `APP_ORIGIN` แล้ว หน้าเข้าสู่ระบบ, D1 health, สมัคร, login, โปรไฟล์, เปลี่ยนรหัสผ่าน, เพิกถอน session เดิม และ logout ให้ผลตามคาด ตรวจพบ cookie `Secure`, `HttpOnly` และ `SameSite=Lax`

Workers Logs ของคำขอทดสอบจากกรุงเทพฯ วัด CPU ของสมัครได้ **88 ms** เข้าสู่ระบบ **91–98 ms** และเปลี่ยนรหัสผ่าน **164 ms** เทียบกับเพดาน Workers Free **10 ms** คำขอตัวอย่างสำเร็จ แต่ยังต้องแก้ก่อนใช้กับลูกค้า Cloudflare อธิบายว่าคำขอที่เกินเพดานอาจสำเร็จเป็นบางครั้งจาก CPU สะสมของ runtime [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), [Metrics and analytics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

หลังย้าย scrypt ไปยัง Durable Object และ deploy เฉพาะ staging ทดสอบสมัคร เข้าสู่ระบบ เปลี่ยนรหัสผ่าน เพิกถอน session เดิม และ logout ผ่านสามรอบ ทั้ง lint, typecheck, build และชุดทดสอบ Workers/D1 21 กรณีผ่านด้วยแฮชรูปแบบเดิม CPU ที่ HTTP Worker ใช้คือ สมัคร **1–4 ms** (3 คำขอ), เข้าสู่ระบบ **7–21 ms** (6 คำขอ) และเปลี่ยนรหัสผ่าน **12–17 ms** (3 คำขอ) จึงยังต้องลด CPU ฝั่ง HTTP Worker และวัดซ้ำก่อนเปิดใช้จริง

staging รุ่นล่าสุดให้ Worker ชั้นหน้าส่งต่อ API ไปยัง Durable Object เดิมและคง static assets แยกไว้ วัดจากตัวอย่างจากกรุงเทพฯ สามรอบผ่าน HTTPS ดังนี้

| ขั้นตอน | จำนวนคำขอ | CPU ของ Worker ชั้นหน้า | CPU ของ Durable Object |
|---|---:|---:|---:|
| สมัคร | 3 | 0 ms | 88–148 ms |
| เข้าสู่ระบบ | 6 | 0–1 ms | 82–99 ms |
| เปลี่ยนรหัสผ่าน | 3 | 0 ms | 170–297 ms |

Workers Logs ปัดเศษลงถึงมิลลิวินาที การทดสอบทั้งสามรอบยืนยันประวัติของเจ้าของบัญชี การปฏิเสธ Member ที่เรียก API ของ Admin การปฏิเสธการเปลี่ยนแปลงจาก origin อื่น การเพิกถอน session และการเข้าสู่ระบบด้วยรหัสใหม่ ชุดทดสอบในเครื่อง 21 กรณีรวมการแลกพร้อมกันจาก IP ที่ Worker ส่งไปคนละ Durable Object [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/)

ซ้อม export และกู้เข้า D1 `rabbit-wash-member-staging-restore-check` ที่ไม่มี Worker เชื่อมอยู่ ตรวจคืนบัญชีสมมติ 1 บัญชี โปรไฟล์ 1 รายการ ประวัติ migration 3 ไฟล์ และ trigger สำคัญครบ 3 ตัว ขณะสำรองยังไม่มีรายการแต้มใน staging ส่วนการกู้ยอดจาก ledger ทดสอบใน D1 local แยกแล้ว

## รายการงาน

- [x] ตั้ง React, Vite, Hono และหน้าแบรนด์สำหรับตรวจการเชื่อมต่อ
- [x] ตั้ง D1 local, migrations และ API สำหรับทดสอบ Better Auth
- [x] สร้างฟอร์มภาษาไทย เงื่อนไขและประกาศความเป็นส่วนตัว การจัดการสิทธิ์ เปิด/ปิดบัญชี และคำสั่ง bootstrap Admin ในเครื่อง
- [x] ทำ ledger แต้ม หน้าหลังบ้าน การจัดการ Staff และตั้งค่าช่องทางติดต่อ ซักฟรีจากการแลกไม่ได้แต้ม ส่วนอบที่จ่ายแยกได้ 1 แต้ม
- [x] ทำหน้าสมาชิกและคู่มือเตรียม deploy สำรองและกู้คืน
- [ ] ให้ร้านตรวจข้อความเงื่อนไขและเพิ่มข้อมูลผู้ติดต่อกับรายละเอียดการเก็บข้อมูลจริงในประกาศก่อนเปิดรับลูกค้า
- [x] Deploy staging แยก D1, HTTPS origin และ secret ทดสอบด้วยข้อมูลสมมติและวัด CPU จริง
- [x] ทดสอบ export และกู้คืนไปยัง D1 ทดสอบแยกใน staging
- [x] ทดสอบย้ายงาน scrypt ไปยัง Durable Object บน Free และวัด CPU ซ้ำบน staging
- [x] ส่งต่อ API เข้า Durable Object และวัด CPU ที่ Worker ชั้นหน้าบน Free plan ผ่านสำหรับตัวอย่าง staging
- [ ] ขออนุมัติก่อน deploy หรือทำ migration บน production

ไฟล์ `wrangler.jsonc` ที่รากโปรเจกต์ใช้ฐานจำลอง ส่วน staging ใช้ config และ D1 ของตัวเอง การส่งอีเมลและการรีเซ็ตรหัสผ่านยังอยู่ในแผนงาน
