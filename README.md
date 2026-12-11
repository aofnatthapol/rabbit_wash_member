# Rabbit Wash Member

ระบบสมาชิกร้านสะดวกซัก Rabbit Wash ใช้สำหรับสมัครสมาชิก สะสมแต้ม และแลกซักฟรีที่ร้าน เว็บเปิดใช้งานบน Cloudflare Workers Free และใช้ D1 `rabbit-wash-member-production` เก็บบัญชีและรายการแต้ม

| เข้าใช้งาน | ลิงก์ |
|---|---|
| เจ้าของร้านและพนักงาน | [เข้าสู่ระบบร้าน](https://rabbitwashmember.hes-system-huahin.workers.dev/login) |
| สมาชิก | [เข้าสู่ระบบสมาชิก](https://rabbitwashmember.hes-system-huahin.workers.dev/customer) |
| ลูกค้าใหม่ | [สมัครสมาชิก](https://rabbitwashmember.hes-system-huahin.workers.dev/signup) |

## ใช้งานที่ร้าน

- **เจ้าของร้าน** เข้าหลังร้านเพื่อสร้างบัญชีให้พนักงานแต่ละคน ตั้งช่องทางติดต่อที่ลูกค้าเห็น เปิดหรือปิดบัญชี และดูประวัติการทำรายการ เมื่อแก้รายการแต้มให้ใช้คำสั่งกลับรายการหรือปรับแต้มพร้อมระบุเหตุผล
- **พนักงาน** ค้นสมาชิกด้วยรหัสสมาชิก เบอร์โทร หรืออีเมล ตรวจยอดก่อนยืนยันรับแต้มและแลกรางวัล สามารถคัดลอกลิงก์ลูกค้าหรือแสดง QR Code จากหลังร้านได้
- **สมาชิก** สมัครด้วยเบอร์โทรและอีเมล แล้วเข้าใช้ด้วยอีเมลและรหัสผ่าน ดูยอดแต้ม สิทธิ์แลก ประวัติ และรหัสสมาชิก แสดงรหัสให้พนักงานเมื่อทำรายการที่ร้าน รหัสใหม่ใช้รูปแบบ `RWMYYYYXXXX` เช่น `RWM20260001` โดยเริ่มเลข `0001` ทุกปี ค.ศ. ตามเวลาไทย รหัสเดิมแบบ `RW-…` ยังใช้ได้

### รับและแลกแต้ม

- ซักหรืออบที่ชำระเงินได้อย่างละ 1 แต้ม ซักพร้อมอบได้ 2 แต้ม หากมีเลขอ้างอิงบริการ ให้ใช้เลขเดิมเมื่อบันทึกบริการเดิมซ้ำ
- ใช้ 10 แต้มแลกซักฟรีเครื่อง 13 กก. หนึ่งครั้ง พนักงานยืนยันและหักแต้มเมื่อใช้บริการที่ร้าน การซักที่แลกฟรีไม่ได้แต้มเพิ่ม ส่วนแต้มที่เหลือใช้สะสมต่อได้
- ถ้ายืนยันแล้วหน้าจอไม่แสดงผลชัดเจน ให้ตรวจยอดและประวัติก่อนส่งรายการใหม่

### ดูแลบัญชี

การปิดบัญชีและการเปลี่ยนรหัสผ่านจะยุติการเข้าสู่ระบบเดิมทุกอุปกรณ์ สมาชิกที่ยังเข้าใช้งานได้เปลี่ยนรหัสผ่านจากบัญชีของตนเองได้ ส่วนการส่งอีเมลยืนยันและลิงก์ตั้งรหัสผ่านใหม่ **ยังปิดอยู่** สมาชิกที่ลืมรหัสผ่านสามารถติดต่อร้านเพื่อขอความช่วยเหลือ ปัจจุบันหลังร้านยังไม่มีคำสั่งกู้บัญชีแทนสมาชิก

### เปิดจากหน้าจอมือถือและดูการแจ้งเตือน

- **Rabbit Wash Shop** เจ้าของร้านและพนักงานเปิด [ทางเข้าแอปร้าน](https://rabbitwashmember.hes-system-huahin.workers.dev/dashboard/login) เพื่อกดติดตั้งแอปหรือดูวิธีติดตั้ง ไอคอน Rabbit Shop พื้นเขียวเซจจะเปิดไปที่ Dashboard

- **iPhone** เปิดทางเข้าสมาชิกด้วย Safari แตะ **แชร์** แล้วเลือก **เพิ่มไปยังหน้าจอโฮม** เปิดตัวเลือก **เปิดเป็นเว็บแอป** ถ้ามี
- **Android** เปิดทางเข้าสมาชิกด้วย Chrome แตะ **ติดตั้งแอป** เมื่อมีปุ่ม หรือแตะ **วิธีติดตั้งแอป** เพื่อดูขั้นตอน
- **การแจ้งเตือนแต้ม** แตะไอคอนกระดิ่งหลังเข้าสู่ระบบ ดูรายการรับและใช้แต้มล่าสุดและรางวัลที่ใช้แต้มแลกได้ ซักและอบในรายการเดียวแสดงเป็นหนึ่งการแจ้งเตือน รายละเอียดอยู่ในหน้าประวัติ
- **แจ้งเตือนแม้ปิดแอป** เมื่อลงชื่อเข้าใช้จากแอปที่ติดตั้งแล้วครั้งแรก แอปจะลองขอสิทธิ์ผ่านเบราว์เซอร์และสมัครรับแจ้งเตือนเมื่อได้รับอนุญาต หากเบราว์เซอร์ต้องการการแตะจากผู้ใช้ ให้เปิดจาก **ตั้งค่า → แจ้งเตือนแต้มบนอุปกรณ์นี้** บน iPhone/iPad ให้เปิดจากไอคอนบนหน้าจอโฮมแล้วกดเปิดในตั้งค่า การแจ้งเตือนใช้บัญชีและอุปกรณ์ปัจจุบัน

## ดูแลระบบจริง

- ตรวจ [หน้าเข้าสู่ระบบร้าน](https://rabbitwashmember.hes-system-huahin.workers.dev/login) และ [API health](https://rabbitwashmember.hes-system-huahin.workers.dev/api/health) เมื่อเข้าใช้งานไม่ได้ ค่า `{"status":"ok"}` จาก API ยืนยันว่า Worker ติดต่อ D1 ได้
- ใช้หลังร้านจัดการสถานะบัญชีและแก้รายการแต้ม เพื่อเก็บผู้ทำรายการและประวัติให้ตรวจสอบได้
- ตรวจปริมาณการใช้งานและโควตาคำขอ CPU การอ่านและเขียน D1 และ Durable Objects ตามแพ็กเกจที่ใช้ [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

### สำรองและกู้คืนข้อมูล

ก่อนเปลี่ยนโครงสร้าง D1 หรือดำเนินการที่กระทบข้อมูล ให้ตรวจชื่อและ ID ฐานจริง บันทึกเวลา UTC หรือ bookmark และเก็บ SQL export ในพื้นที่เข้ารหัสที่จำกัดสิทธิ์ ไฟล์สำรองมีข้อมูลลูกค้าและแฮชรหัสผ่าน ให้เก็บนอก Git

```powershell
npx wrangler d1 export DB --remote --config deploy/production/wrangler.jsonc --output C:/private/rabbit-production-backup.sql
```

- **ซ้อมกู้คืน** ใช้ฐานจำลองแยกและไฟล์สำรองที่มีเฉพาะข้อมูลสมมติ เช่น `npx wrangler d1 execute DB --local --persist-to <private-restore-dir> --file <backup.sql>` ตรวจตาราง จำนวนสมาชิก ยอดคงเหลือเทียบกับประวัติ และการทำรายการผ่านหน้าเว็บ
- **กู้ production ด้วย Time Travel** ให้หยุดการเขียน สำรองสถานะปัจจุบัน และยืนยันฐานกับ bookmark ก่อนใช้ `npx wrangler d1 time-travel restore DB --config deploy/production/wrangler.jsonc --bookmark <bookmark>` การกู้จะย้อนข้อมูลทั้งฐาน รวมถึงรายการแต้มและบัญชี ตรวจยอดเทียบประวัติและจัดการ session ที่กลับมาจากจุดกู้ก่อนเปิดระบบอีกครั้ง [D1 Export และ Import](https://developers.cloudflare.com/d1/best-practices/import-export-data/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

### อัปเดตเวอร์ชัน production

1. ใช้ `npx wrangler login` หรือโปรไฟล์ Cloudflare ของบัญชีที่ดูแล Worker `rabbitwashmember` หากเครื่องยังไม่มี config ให้คัดลอก [แม่แบบ](deploy/wrangler.example.jsonc) ไปที่ `deploy/production/wrangler.jsonc` แล้วตรวจชื่อ Worker, `account_id`, D1 ID และ `APP_ORIGIN` ให้ตรงกับเว็บจริง
2. ตรวจและ build จาก config production โดยระบุไฟล์ที่ Wrangler จะใช้ให้ชัดเจน

   ```powershell
   npm run lint
   if ($LASTEXITCODE -ne 0) { throw "Lint failed" }
   npm run typecheck
   if ($LASTEXITCODE -ne 0) { throw "Typecheck failed" }
   $env:CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH = "deploy/production/wrangler.jsonc"
   try {
     npm run build
     if ($LASTEXITCODE -ne 0) { throw "Build failed" }
     npx wrangler deploy --config dist/rabbitwashmember/wrangler.json --dry-run
     if ($LASTEXITCODE -ne 0) { throw "Deploy dry run failed" }
   } finally {
     Remove-Item Env:CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH -ErrorAction SilentlyContinue
   }
   ```

3. เมื่อมี migration ใหม่ ให้สำรองฐาน ตรวจรายการด้วย `npx wrangler d1 migrations list DB --remote --config deploy/production/wrangler.jsonc` และเมื่อได้รับอนุมัติจึงรัน `npx wrangler d1 migrations apply DB --remote --config deploy/production/wrangler.jsonc` เก็บไฟล์ใน `migrations/` ทั้งหมดไว้ใน Git
4. เมื่อได้รับอนุมัติให้ deploy ให้รัน `npx wrangler deploy --config dist/rabbitwashmember/wrangler.json` จากผล build ที่ตรวจแล้ว จากนั้นเปิดหน้าร้านและหน้าสมัคร ตรวจ API health และให้ผู้ดูแลยืนยันการเข้าใช้งานจริง

การอัปเดตปกติใช้ `BETTER_AUTH_SECRET` ที่ตั้งบน Cloudflare อยู่แล้ว หากติดตั้ง Worker ใหม่ ให้สร้าง secret แบบสุ่มอย่างน้อย 32 ไบต์ เก็บเป็นคีย์ `BETTER_AUTH_SECRET` ในไฟล์ JSON ส่วนตัวนอก Git และเพิ่ม `--secrets-file C:/private/rabbit-production-secrets.json` ในคำสั่ง deploy ครั้งแรก ส่วนอีเมลสำหรับสมาชิกต้องใช้ `RESEND_API_KEY` และ `RESEND_FROM_EMAIL` จากโดเมนผู้ส่งที่ยืนยันใน Resend แล้ว รวมถึงตรวจการส่งจริงก่อนเปิดบริการ [Cloudflare Vite และ Wrangler](https://developers.cloudflare.com/workers/local-development/wrangler-vs-vite/) · [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Resend Verified Domains](https://resend.com/docs/dashboard/domains/introduction)

ถ้าติดตั้งฐานใหม่ ให้สร้าง D1 และรัน migrations ก่อน คัดลอก config ของฐานเป้าหมายเป็น `wrangler.bootstrap.jsonc` ในโฟลเดอร์เดียวกัน ตั้ง `"remote": true` เฉพาะ binding `DB` แล้วเรียก `npm run admin:bootstrap:remote -- deploy/production/wrangler.bootstrap.jsonc` ตรวจชื่อและ ID ฐานที่แสดงก่อนกรอกอีเมลกับรหัสผ่านผ่านเทอร์มินัล คำสั่งนี้ใช้สร้าง Admin คนแรกครั้งเดียวต่อฐาน

### เปิด Web Push

เมื่ออนุมัติอัปเดต production ให้สำรองฐานแล้วใช้ migration `0006_web_push.sql` กับ D1 เดิม Migration เพิ่มตารางอุปกรณ์ที่สมัครรับแจ้งเตือนและตารางคิวส่ง Worker ใช้ Cron `*/5 * * * *` และหยิบงานครั้งละ 4 รายการ คัดลอกค่า `triggers` จากแม่แบบไปยัง config production ก่อน build

ตั้ง Workers Secret ชื่อ `WEB_PUSH_VAPID` เป็น JSON หนึ่งบรรทัดที่มี `subject`, `publicKey` และ `privateKey` ใช้คู่คีย์ P-256 แบบ Base64URL สำหรับ VAPID โดย public key ใช้รูปแบบ uncompressed 65 ไบต์ และ private key ใช้ค่า `d` 32 ไบต์จาก JWK ตั้ง subject เป็น URL HTTPS ของร้านหรืออีเมลติดต่อที่ดูแลได้จริง แล้วเพิ่ม secret ผ่านไฟล์ JSON ส่วนตัวในคำสั่ง deploy ที่ได้รับอนุมัติ เก็บคู่คีย์เดิมให้การสมัครรับแจ้งเตือนยังใช้ได้ ใช้คู่คีย์แยกในเครื่องผ่าน `.dev.vars`

ทดสอบส่งบน iPhone และ Android จริงก่อนประชาสัมพันธ์ เก็บไว้เฉพาะการแจ้งเตือนที่ตั้งใจเปิดรับ ข้อความบนหน้าจอล็อกแสดงเพียงว่ามีรายการใหม่ การเปิดข้อความต้องผ่านการเข้าสู่ระบบก่อนดูรายละเอียด ระบบลองส่งซ้ำแบบจำกัดเมื่อปลายทางขัดข้อง และตัดงานเก่าที่ค้างเกินหนึ่งชั่วโมง ประวัติแต้มในแอปยังดูได้แม้ข้อความส่งไม่ถึง [Web Push บน iPhone และ iPad](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) · [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

## สำหรับนักพัฒนา

โปรเจกต์ใช้ React, Vite และ TypeScript ส่วน Hono API ทำงานใน Cloudflare Durable Object และเก็บข้อมูลหลักใน D1 ดูโครงสร้างโค้ดและรายละเอียดการส่งต่องานได้ใน [docs/HANDOFF.md](docs/HANDOFF.md)

ใช้ Node.js 24 ขึ้นไป เปิด PowerShell ในโฟลเดอร์โปรเจกต์

```powershell
npm ci
# ข้ามคำสั่งสร้าง secret หากมี .dev.vars อยู่แล้ว
node -e "require('node:fs').writeFileSync('.dev.vars', 'BETTER_AUTH_SECRET=' + require('node:crypto').randomBytes(32).toString('hex') + '\n', { flag: 'wx' })"
npm run db:migrate:local
npm run dev
```

เปิด [หน้าเข้าร้านในเครื่อง](http://127.0.0.1:5173/login) หรือ [ทางเข้าสมาชิกในเครื่อง](http://127.0.0.1:5173/customer) หากใช้ฐานจำลองว่าง ให้สร้าง Admin ด้วย `npm run admin:bootstrap:local` ในเทอร์มินัลแยก คำสั่งเหล่านี้ใช้ D1 จำลองใน `.wrangler/state` เก็บ `.dev.vars` และ `dist/` นอก Git

### ตรวจรับก่อนอัปเดต

ใช้ข้อมูลสมมติในเครื่อง เปิดหน้าร้านและหน้าสมาชิกคนละโปรไฟล์เบราว์เซอร์ แล้วตรวจตามลำดับนี้

1. สมัคร เข้าสู่ระบบ ออกจากระบบ และลองสมัครซ้ำด้วยอีเมลหรือเบอร์เดิม
2. ใช้ Staff รับและแลกแต้ม ตรวจว่าการปรับแต้มและกลับรายการต้องใช้ Admin และสมาชิกแต่ละคนเห็นข้อมูลบัญชีของตนเอง
3. ซักพร้อมอบต้องได้ 2 แต้ม การส่งรายการเดิมซ้ำต้องไม่เพิ่มยอด ทดลองแลกที่ 9 แต้ม แล้วใช้สอง session ยืนยันพร้อมกันที่ 10 แต้ม ต้องสำเร็จครั้งเดียวและเหลือ 0 แต้ม
4. ปิดบัญชีแล้วตรวจว่า session เดิมใช้ต่อไม่ได้ ตรวจหน้าจอบนมือถือและการใช้งานด้วยคีย์บอร์ด
