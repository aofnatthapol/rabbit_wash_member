# Rabbit Wash Member

ระบบสมาชิกร้านสะดวกซัก Rabbit Wash ใช้สำหรับสมัครสมาชิก สะสมแต้ม และแลกซักฟรีที่ร้าน เว็บเปิดใช้งานบน Cloudflare Workers Free และใช้ D1 `rabbit-wash-member-production` เก็บบัญชีและรายการแต้ม

| เข้าใช้งาน | ลิงก์ |
|---|---|
| เจ้าของร้านและพนักงาน | [เข้าสู่ระบบร้าน](https://rabbitwashmember.hes-system-huahin.workers.dev/login) |
| สมาชิก | [เข้าสู่ระบบสมาชิก](https://rabbitwashmember.hes-system-huahin.workers.dev/customer) |
| ลูกค้าใหม่ | [สมัครสมาชิก](https://rabbitwashmember.hes-system-huahin.workers.dev/signup) |

## ใช้งานที่ร้าน

- **เจ้าของร้าน** เปิด **ตั้งค่า → พนักงานและสิทธิ์** เพื่อสร้างบัญชี เปิดหรือปิดบัญชี และกำหนดสิทธิ์ **ให้แต้ม** กับ **แลกรางวัล** แยกกันเป็นรายคน เมื่อแก้รายการแต้มให้ใช้คำสั่งกลับรายการหรือปรับแต้มพร้อมระบุเหตุผล
- **พนักงาน** เข้าหน้าหลักพนักงานเพื่อดูประวัติหรือทำรายการตามสิทธิ์ที่เจ้าของร้านเปิดให้ สิทธิ์ให้แต้มและแลกรางวัลปิดไว้สำหรับบัญชีใหม่และบัญชีเดิมเมื่อเริ่มใช้ระบบสิทธิ์
- **สมาชิก** สมัครด้วยเบอร์โทรและอีเมล แล้วเข้าใช้ด้วยอีเมลและรหัสผ่าน ดูยอดแต้ม สิทธิ์แลก ประวัติ และรหัสสมาชิก แสดงรหัสให้พนักงานเมื่อทำรายการที่ร้าน รหัสใหม่ใช้รูปแบบ `RWMYYYYXXXX` เช่น `RWM20260001` โดยเริ่มเลข `0001` ทุกปี ค.ศ. ตามเวลาไทย รหัสเดิมแบบ `RW-…` ยังใช้ได้

### รับและแลกแต้ม

- บนมือถือกด **ทำรายการ** ตรงกลางเพื่อเริ่มให้แต้ม แลกรางวัล หรือสร้างนัดหมาย คำสั่งแสดงตามสิทธิ์ ส่วนแถบล่างอยู่ตำแหน่งเดิม
- เจ้าของร้านสร้างและมอบหมายงานจาก **งาน** ได้ พนักงานเห็นงานที่ได้รับมอบหมายและอัปเดตการรับผ้า พร้อมส่ง และส่งคืนได้ เจ้าของเป็นผู้แก้ไขนัดหรือยกเลิกงาน
- ลูกค้าแตะ QR บนบัตรหน้าหลักเพื่อขยาย และกด **ทำรายการ → ขอแต้ม** เพื่อกรอกวันที่ `DD/MM/YYYY` (ค.ศ.) เวลาไทยแบบ 24 ชั่วโมง หมายเลขเครื่องเป็นตัวเลข และประเภทบริการ คำขอรองรับเฉพาะการโอนชำระและต้องแนบสลิป ตรวจสถานะได้ใน **ประวัติ → คำขอแต้ม**
- เจ้าของตั้งเครื่องจริงใน **ตั้งค่า → เครื่องสำหรับขอแต้ม** พนักงานที่มีสิทธิ์ให้แต้มเปิด **ตรวจคำขอแต้ม** จากปุ่มกลางหรือเมนูเพิ่มเติม ตรวจสลิปกับรายการรับเงินของร้านและใช้เลขธุรกรรมอ้างอิงเดิมทุกช่องทางก่อนยืนยัน 1 แต้ม หากข้อมูลไม่ครบ ส่งเหตุผลให้สมาชิกยื่นใหม่ได้

- ซักหรืออบที่ชำระเงินได้อย่างละ 1 แต้ม ซักพร้อมอบได้ 2 แต้ม หากมีเลขอ้างอิงบริการ ให้ใช้เลขเดิมเมื่อบันทึกบริการเดิมซ้ำ
- ใช้ 10 แต้มแลกซักฟรีเครื่อง 13 กก. หนึ่งครั้ง พนักงานยืนยันและหักแต้มเมื่อใช้บริการที่ร้าน การซักที่แลกฟรีไม่ได้แต้มเพิ่ม ส่วนแต้มที่เหลือใช้สะสมต่อได้
- ถ้ายืนยันแล้วหน้าจอไม่แสดงผลชัดเจน ให้ตรวจยอดและประวัติก่อนส่งรายการใหม่

### ดูแลบัญชี

การปิดบัญชีและการเปลี่ยนรหัสผ่านจะยุติการเข้าสู่ระบบเดิมทุกอุปกรณ์ สมาชิกที่ยังเข้าใช้งานได้เปลี่ยนรหัสผ่านจากบัญชีของตนเองได้ ส่วนการส่งอีเมลยืนยันและลิงก์ตั้งรหัสผ่านใหม่ **ยังปิดอยู่** สมาชิกที่ลืมรหัสผ่านสามารถติดต่อร้านเพื่อขอความช่วยเหลือ ปัจจุบันหลังร้านยังไม่มีคำสั่งกู้บัญชีแทนสมาชิก

### เว็บสมาชิกจาก LINE และแอปร้าน

- **เว็บสมาชิก** ตั้งปุ่มสมาชิกในริชเมนู LINE เป็น [ลิงก์เข้าสู่ระบบสมาชิก](https://rabbitwashmember.hes-system-huahin.workers.dev/customer) สมาชิกเปิดเว็บใน LINE และเข้าสู่ระบบด้วยบัญชี Rabbit Wash เดิมได้ [การตั้งค่า URI action ของ LINE](https://developers.line.biz/en/docs/messaging-api/actions/#uri-action)
- **Rabbit Wash Shop** เจ้าของร้านและพนักงานเปิด [ทางเข้าแอปร้าน](https://rabbitwashmember.hes-system-huahin.workers.dev/dashboard/login) เพื่อกดติดตั้งแอปหรือดูวิธีติดตั้ง ไอคอน Rabbit Shop ใช้กระต่ายเดิมและเปิดไปที่ Dashboard

- **รายการแต้มสมาชิก** เปิดเมนูประวัติเพื่อดูรายการรับและใช้แต้ม ลิงก์หน้าการแจ้งเตือนเดิมจะเปิดหน้าประวัติ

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

สลิปอยู่ในฐาน D1 แยกจากฐานสมาชิก ใช้ binding `POINT_SLIPS` และ migration ใน `migrations-slips/` จำกัดพื้นที่ภาพรวม 100 MB และลบไฟล์เมื่อครบ 30 วันหลังตรวจ โดยคงผลคำขอและประวัติแต้มไว้ Worker ตรวจสิทธิ์ก่อนส่งภาพ เจ้าของต้องเพิ่มเครื่องจริงก่อนเปิดรับคำขอ

ก่อน deploy ให้ตรวจว่า `DB` และ `POINT_SLIPS` เป็นคนละฐาน แล้วรัน `npx wrangler d1 migrations apply POINT_SLIPS --remote --config deploy/production/wrangler.jsonc` และ migration ของ `DB` ตามลำดับด้านล่าง ตารางลบรูปทำงานตาม Cron ของ Worker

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

### Web Push สำหรับ Rabbit Wash Shop

- เจ้าของร้านเปิด **ตั้งค่า → การแจ้งเตือน** แล้วเลือกสมาชิกสมัครใหม่ ให้แต้มสมาชิก หรือแลกรางวัล กดบันทึกและอนุญาตบนอุปกรณ์นั้น ยกเลิกตัวเลือกทั้งหมดแล้วกดบันทึกเพื่อปิดการส่งบนอุปกรณ์ การตั้งค่าผูกกับอุปกรณ์และเซสชันร้าน จึงต้องเปิดรับใหม่เมื่อเริ่มเซสชันใหม่
- ก่อน deploy ให้สำรอง D1 รัน migration `0007_shop_web_push.sql` แล้วตรวจว่าคอนฟิก production มี Cron `*/5 * * * *` ตามแม่แบบ Migration หยุดเข้าคิวแจ้งเตือนสมาชิกและเพิ่มตารางสำหรับร้าน Worker ส่งตามรอบ Cron และลองใหม่เมื่อบริการส่งขัดข้อง
- ใช้ Workers Secret `WEB_PUSH_VAPID` ที่ตั้งไว้สำหรับ Worker เดิม หรือกำหนดเป็น JSON ที่มี `subject`, `publicKey` และ `privateKey` ของคู่คีย์ P-256 แบบ Base64URL ตั้ง `subject` เป็น HTTPS ของร้านหรืออีเมลติดต่อ แล้วเพิ่ม secret ผ่านไฟล์ JSON ส่วนตัวในการ deploy ที่ได้รับอนุมัติ
- บน iPhone และ iPad เปิด Rabbit Wash Shop จากไอคอนหน้าจอโฮมก่อนตั้งค่า ข้อความแจ้งเตือนระบุเฉพาะประเภทกิจกรรม และนำไปเปิด Dashboard เมื่อแตะ [Web Push บน iPhone และ iPad](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## สำหรับนักพัฒนา

งานออกแบบทั้งฝั่งร้านและสมาชิกใช้ [มาตรฐาน UI ของ Rabbit Wash](docs/UI-STANDARD.md)

โปรเจกต์ใช้ React, Vite และ TypeScript ส่วน Hono API ทำงานใน Cloudflare Durable Object และเก็บข้อมูลหลักใน D1 ดูโครงสร้างโค้ดและรายละเอียดการส่งต่องานได้ใน [docs/HANDOFF.md](docs/HANDOFF.md)

ใช้ Node.js 24 ขึ้นไป เปิด PowerShell ในโฟลเดอร์โปรเจกต์

```powershell
npm ci
# ข้ามคำสั่งสร้าง secret หากมี .dev.vars อยู่แล้ว
node -e "require('node:fs').writeFileSync('.dev.vars', 'BETTER_AUTH_SECRET=' + require('node:crypto').randomBytes(32).toString('hex') + '\n', { flag: 'wx' })"
npm run db:migrate:local
npx wrangler d1 migrations apply POINT_SLIPS --local
npm run dev
```

เปิด [หน้าเข้าร้านในเครื่อง](http://127.0.0.1:5173/login) หรือ [ทางเข้าสมาชิกในเครื่อง](http://127.0.0.1:5173/customer) หากใช้ฐานจำลองว่าง ให้สร้าง Admin ด้วย `npm run admin:bootstrap:local` ในเทอร์มินัลแยก คำสั่งเหล่านี้ใช้ D1 จำลองใน `.wrangler/state` เก็บ `.dev.vars` และ `dist/` นอก Git

### ตรวจรับก่อนอัปเดต

ใช้ข้อมูลสมมติในเครื่อง เปิดหน้าร้านและหน้าสมาชิกคนละโปรไฟล์เบราว์เซอร์ แล้วตรวจตามลำดับนี้

1. สมัคร เข้าสู่ระบบ ออกจากระบบ และลองสมัครซ้ำด้วยอีเมลหรือเบอร์เดิม
2. ตรวจว่าบัญชี Staff เริ่มต้นให้แต้มและแลกรางวัลไม่ได้ เปิดสิทธิ์ทีละอย่างและตรวจว่าทำได้เฉพาะรายการที่เปิด ถอนสิทธิ์ขณะที่ Staff ยังเข้าสู่ระบบแล้วตรวจว่าทำรายการต่อไม่ได้ ตรวจว่าการปรับแต้มและกลับรายการต้องใช้ Admin และสมาชิกแต่ละคนเห็นข้อมูลบัญชีของตนเอง
3. ซักพร้อมอบต้องได้ 2 แต้ม การส่งรายการเดิมซ้ำต้องไม่เพิ่มยอด ทดลองแลกที่ 9 แต้ม แล้วใช้สอง session ยืนยันพร้อมกันที่ 10 แต้ม ต้องสำเร็จครั้งเดียวและเหลือ 0 แต้ม
4. ปิดบัญชีแล้วตรวจว่า session เดิมใช้ต่อไม่ได้ ตรวจหน้าจอบนมือถือและการใช้งานด้วยคีย์บอร์ด
