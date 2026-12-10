# Rabbit Wash Member

ระบบสมาชิกร้านสะดวกซัก Rabbit Wash ใช้ React และ TypeScript สำหรับหน้าเว็บ, Cloudflare Workers รับคำขอ และ Hono ใน Durable Object ประมวลผล API ภายในระบบ บัญชี แต้ม แฮชรหัสผ่าน scrypt และ session เก็บใน D1

เว็บจริงใช้ D1 `rabbit-wash-member-production` หนึ่งฐาน เปิดระบบสมาชิกและแต้ม ส่วนการส่งอีเมลยืนยันและกู้บัญชียังปิดอยู่ [เข้าสู่ระบบร้าน](https://rabbitwashmember.hes-system-huahin.workers.dev/login) · [ทางเข้าสมาชิก](https://rabbitwashmember.hes-system-huahin.workers.dev/customer)

## โครงสร้างโปรเจกต์

| ตำแหน่ง | ใช้แก้เรื่อง |
|---|---|
| `src/account/` | ฟอร์มสมัคร เข้าสู่ระบบ และหน้าบัญชีที่เกี่ยวกับอีเมล |
| `src/loyalty/` | หน้าสมาชิกและหลังร้านสำหรับดูยอด ประวัติ รับและแลกแต้ม |
| `src/main.tsx`, `src/portal.tsx`, `src/api.ts`, `src/style.css` | ทางเข้าหน้าเว็บ โครงหน้าตามสิทธิ์ ตัวเรียก API และสไตล์ที่ใช้ร่วมกัน |
| `worker/accounts/` | การเข้าสู่ระบบ สิทธิ์ รหัสผ่าน อีเมล การสร้าง Admin และบัญชี Staff |
| `worker/index.ts`, `worker/api.ts`, `worker/point-routes.ts` | จุดเข้า Worker การประกอบ API และคำสั่งเกี่ยวกับแต้ม |
| `shared/` | รูปแบบข้อมูลและกติกาที่ใช้ร่วมกันทั้งหน้าเว็บและ API |
| `migrations/`, `deploy/`, `scripts/` | การเปลี่ยนโครงสร้าง D1 แม่แบบ deploy และคำสั่งดูแลระบบ |

## รันในเครื่อง

ต้องใช้ Node.js 24 ขึ้นไป เปิด PowerShell ในโฟลเดอร์โปรเจกต์และรัน

```powershell
npm ci
node -e "require('node:fs').writeFileSync('.dev.vars', 'BETTER_AUTH_SECRET=' + require('node:crypto').randomBytes(32).toString('hex') + '\n', { flag: 'wx' })"
npm run db:migrate:local
npm run dev
```

คำสั่งสร้าง secret จะสร้างไฟล์ใหม่เท่านั้น หากมี `.dev.vars` ที่ใช้งานได้แล้วให้ข้ามบรรทัดนั้น เก็บ secret แยกตามสภาพแวดล้อมและอย่าเก็บไฟล์นี้ใน version control

เปิด [ทางเข้าร้าน](http://127.0.0.1:5173/login), [ลิงก์ลูกค้า](http://127.0.0.1:5173/customer), [หน้าสมัครสมาชิก](http://127.0.0.1:5173/signup) หรือ [API health](http://127.0.0.1:5173/api/health) ให้ใช้ origin `http://127.0.0.1:5173` ตาม `APP_ORIGIN` เพราะ API ตรวจ origin ของคำขอที่เปลี่ยนข้อมูล

คำสั่ง migration ใช้ `--local` และเก็บสถานะจำลองใน `.wrangler/state` ใช้ข้อมูลสมมติในฐานนี้เมื่อตรวจรับผ่านหน้าเว็บ

## สร้าง Admin คนแรกในเครื่อง

เมื่อรัน migration แล้ว ให้เรียกคำสั่งนี้จาก PowerShell แบบโต้ตอบ

```powershell
npm run admin:bootstrap:local
```

คำสั่งขออีเมล เบอร์โทรสำหรับบัญชีเจ้าของร้าน (เว้นว่างได้) รหัสผ่าน และการยืนยันรหัสผ่าน โดยซ่อนรหัสผ่านขณะพิมพ์และไม่รับรหัสผ่านผ่านอาร์กิวเมนต์ ตั้งรหัสผ่านอย่างน้อย 12 ตัวอักษร อีเมลและเบอร์ที่กรอกต้องยังไม่ผูกกับบัญชีอื่น Admin เข้าหลังบ้านด้วยอีเมลและรหัสผ่าน เบอร์ที่เก็บในบัญชีไม่ได้ถูกเผยแพร่เป็นช่องทางติดต่อร้าน คำสั่งสร้าง Admin คนแรกได้ครั้งเดียวต่อฐานและบันทึกเหตุการณ์ใน `audit_log` คำสั่งนี้ใช้ binding จำลองของ Wrangler และตั้ง `remoteBindings: false`

## คำสั่งตรวจสอบ

```powershell
npm run lint
npm run typecheck
npm run build
```

`npm run typecheck` สร้าง types ของ Workers bindings ด้วย Wrangler ก่อนเรียก TypeScript

ใช้ `npm run preview` เพื่อตรวจผล build ที่ origin เดิมหลังหยุด dev server ตัว Vite plugin เก็บสำเนา secret สำหรับ preview ไว้ในโฟลเดอร์ build ฝั่ง Worker จึงควรเก็บ `dist/` ที่สร้างพร้อม secret ไว้ในเครื่อง สำหรับ build บน CI หรือ remote ให้ตั้ง secrets ที่ Worker ปลายทาง

## ตรวจรับผ่านหน้าเว็บ

ใช้ข้อมูลสมมติบน D1 local เปิดหน้าร้านกับหน้าสมาชิกคนละโปรไฟล์เบราว์เซอร์เพื่อแยก session

1. สมัครและเข้าสู่ระบบสมาชิก ตรวจว่าอีเมลหรือเบอร์ซ้ำสมัครไม่ได้ เมื่อออกจากระบบแล้วให้ลองเปิดหน้าสมาชิกซ้ำ
2. เข้าหลังบ้านด้วย Admin และสร้าง Staff ตรวจว่า Staff ค้นสมาชิก รับแต้ม และยืนยันแลกได้ ส่วนการปรับแต้ม กลับรายการ และจัดการบัญชีใช้สิทธิ์ Admin
3. บันทึกซักพร้อมอบแล้วตรวจว่าได้ 2 แต้ม ส่งบริการเดิมซ้ำด้วยเลขอ้างอิงเดิม ยอดและประวัติต้องไม่เพิ่มซ้ำ
4. ทดลองแลกที่ 9 แต้ม แล้วเติมให้ครบ 10 แต้ม เปิดสมาชิกเดียวกันในสอง session ของพนักงานแล้วยืนยันพร้อมกัน ต้องสำเร็จครั้งเดียวและเหลือ 0 แต้ม ตรวจประวัติและลองกลับรายการเดิมซ้ำด้วย Admin
5. ปิดบัญชีสมาชิกในหลังบ้าน แล้วตรวจว่า session เดิมใช้ต่อไม่ได้ ตรวจหน้าจอบนมือถือและลองกรอกฟอร์มด้วยคีย์บอร์ด

## ระบบบัญชี

| เส้นทาง | ใช้งาน |
|---|---|
| `GET /api/health` | ตรวจว่า Worker ติดต่อ D1 ได้ |
| `POST /api/auth/register` | รับ `email`, `phone`, `password`, `confirmPassword` และ `acceptTerms: true` เป็น JSON แล้วสร้างบัญชี Member |
| `POST /api/auth/login` | รับอีเมลและรหัสผ่านเป็น JSON หน้าเว็บส่ง `?area=shop` สำหรับ Staff/Admin หรือ `?area=customer` สำหรับ Member คำขอเดิมที่ละ `area` ใช้ได้ตามสิทธิ์เดิม |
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
- เมนู **บัญชีและตั้งค่าร้าน** ให้ Admin สร้างบัญชี Staff เปิดหรือปิดบัญชี และแก้ช่องทางติดต่อร้าน กล่อง **ลิงก์ธุรกิจสำหรับลูกค้า** ใช้ URL `/customer` บนโดเมนของแอป ลูกค้าใช้ลิงก์เดียวเพื่อเข้าสู่ระบบหรือไปสมัครได้ Staff และ Admin คัดลอกลิงก์หรือแสดง QR Code ได้จากหลังบ้าน

`point_transactions` เป็นประวัติแบบเพิ่มรายการและใช้ trigger อัปเดต `members.points` ภายในคำสั่งเขียนเดียวกัน D1 batch ครอบคลุมกรณีซักพร้อมอบ คีย์เดิมที่ส่งข้อมูลเดิมจะได้ผลเดิม หากการตอบกลับไม่แน่ชัด ให้ยืนยันจากรายการเดิมอีกครั้งหรือเปิดดูประวัติก่อนทำรายการใหม่ ตาราง `settings` เก็บช่องทางติดต่อร้านหนึ่งแถว กติกาแต้มถูกกำหนดไว้ในโค้ด

## หน้าสมาชิก

สมาชิกใหม่ได้รหัส `RWMYYYYXXXX` เช่น `RWM20260001` ตัวเลขสี่หลักหลังเริ่มที่ `0001` ทุกปี ค.ศ. ตามเวลาไทย และออกได้ถึง `9999` ต่อปี รหัส `RW-…` ของสมาชิกเดิมใช้ต่อได้ ระบบออกเลขพร้อมกับการสร้างบัญชีใน D1 จึงไม่ใช้เลขเพิ่มเมื่อสมัครไม่สำเร็จ

[หน้าสมาชิก](http://127.0.0.1:5173/member) แสดงยอดแต้มปัจจุบัน จำนวนครั้งที่แลกได้ แต้มคงเหลือเมื่อแลกครบ และความคืบหน้าสู่สิทธิ์ถัดไป ตัวอย่าง 23 แต้มจะแสดงแลกได้ 2 ครั้ง เหลือ 3 แต้มหลังแลกครบ ยอดจริงจะเปลี่ยนเมื่อพนักงานยืนยันรายการที่ร้าน หน้าเดียวกันมีรหัสสมาชิก ประวัติแบบแบ่งหน้า โปรไฟล์ และช่องทางติดต่อร้าน

การเปลี่ยนรหัสผ่านต้องยืนยันรหัสผ่านปัจจุบัน ระบบอัปเดตแฮชของ Better Auth และเพิกถอน session ทุกอุปกรณ์พร้อมกันใน D1 จากนั้นให้เข้าสู่ระบบด้วยรหัสผ่านใหม่

## ตั้งค่าและ deploy production

ระบบใช้งานจริงใช้ D1 `rabbit-wash-member-production` เพียงฐานเดียว ข้อมูลทดสอบใช้ D1 จำลองในเครื่อง

1. ใช้ `npx wrangler login` หรือโปรไฟล์ Cloudflare ที่ได้รับสิทธิ์กับบัญชีปลายทาง ใช้ D1 production ที่มีอยู่ หากติดตั้งใหม่ให้สร้างฐานด้วย `npx wrangler d1 create rabbit-wash-member-production` แล้วบันทึก `database_id`
2. คัดลอก [ไฟล์ตั้งค่า](deploy/wrangler.example.jsonc) ไปที่ `deploy/production/wrangler.jsonc` กรอกชื่อ Worker, บัญชีและ D1 ID ของปลายทาง ตั้ง `APP_ORIGIN` ให้ตรงกับ URL HTTPS ที่เปิดใช้จริง สำหรับ production ระยะแรกให้ใช้ URL `workers.dev` ของ Worker ตามรูปแบบ `<ชื่อ-worker>.<subdomain-บัญชี>.workers.dev` แล้วอัปเดต route และ `APP_ORIGIN` พร้อมกันเมื่อตั้งโดเมนของร้าน
3. สร้าง `BETTER_AUTH_SECRET` แบบสุ่มอย่างน้อย 32 ไบต์สำหรับแต่ละสภาพแวดล้อม เก็บไฟล์ secrets แบบ JSON นอก workspace ในตำแหน่งที่มีสิทธิ์เข้าถึงเฉพาะผู้ดูแลระหว่าง deploy อย่าใช้ secret ของ local ซ้ำ

เก็บไฟล์ `migrations/` ทั้งหมดไว้ใน Git ฐาน production ใหม่เริ่มจาก migrations ตามลำดับ เพื่อสร้างโครงสร้างบัญชี สิทธิ์ ledger และการยืนยันอีเมล โดยไม่ import ฐาน staging หรือเพิ่มบัญชีทดสอบ

```powershell
npx wrangler d1 migrations list DB --remote --config deploy/production/wrangler.jsonc
npx wrangler d1 migrations apply DB --remote --config deploy/production/wrangler.jsonc
$env:CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH = "deploy/production/wrangler.jsonc"
npm run build
npx wrangler deploy --dry-run
# ใช้ไฟล์ secrets จริงที่จัดเก็บไว้นอก workspace และรันเมื่อได้รับอนุมัติให้ deploy
npx wrangler deploy --secrets-file C:/private/rabbit-production-secrets.json
Remove-Item Env:CLOUDFLARE_VITE_WRANGLER_CONFIG_PATH
```

ตรวจชื่อ Worker และ D1 ID ที่ build ใช้ก่อน deploy และทำ build ใหม่ก่อนสลับสภาพแวดล้อม เพราะ Wrangler จะอ่าน config ของผล build ล่าสุด ทดสอบสมัครและทำรายการแต้มด้วยข้อมูลสมมติในเครื่อง ส่วน production ตรวจ HTTPS, `/api/health` และให้เจ้าของร้านเข้าสู่ระบบด้วยบัญชีจริง [Cloudflare Vite + Wrangler](https://developers.cloudflare.com/workers/local-development/wrangler-vs-vite/), [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/), [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)

ไฟล์ตั้งค่าระบุ Durable Object แบบ SQLite พร้อม migration tag `password-hasher-v1` และใช้ binding `API_RUNTIME` สำหรับเส้นทาง API เท่านั้น ระบบคงชื่อ class ที่ Cloudflare ใช้ใน migration เพื่อรองรับการอัปเดตจาก staging รุ่นเดิม API กระจายตาม IP ไปยัง Durable Object ใน APAC โดยใช้ D1 สำหรับข้อมูลทั้งหมด โควตา Durable Objects บน Free คือ 100,000 คำขอและ 13,000 GB-s ต่อวัน ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/))

สร้าง Admin คนแรกบนฐานปลายทางก่อนเปิด production ผ่านเทอร์มินัลของผู้ดูแล คัดลอก config ของสภาพแวดล้อมเดียวกันเป็น `wrangler.bootstrap.jsonc` ในโฟลเดอร์เดียวกัน เพิ่ม `"remote": true` เฉพาะใน binding `DB` แล้วรัน `npm run admin:bootstrap:remote -- deploy/production/wrangler.bootstrap.jsonc` ตรวจชื่อและ ID บนหน้าคำสั่งก่อนกรอกอีเมล เบอร์โทรส่วนตัว และรหัสผ่านใหม่ที่ยังไม่เคยแชร์ คำสั่งใช้ remote binding ของ Wrangler และรองรับ bootstrap ครั้งเดียว ส่วนคำสั่ง `admin:bootstrap:local` ใช้ฐานจำลอง [Wrangler API](https://developers.cloudflare.com/workers/wrangler/api/)

## สำรองและกู้คืน

ก่อน migration หรือการเปลี่ยนแปลงที่กระทบข้อมูล ให้บันทึกเวลา UTC หรือ bookmark ของ D1 และ export เก็บไว้ในพื้นที่เข้ารหัสที่จำกัดสิทธิ์ เพราะไฟล์มีข้อมูลลูกค้าและแฮชรหัสผ่าน ตัวอย่าง export หลังตรวจว่า config ชี้ฐานที่ต้องการแล้ว

```powershell
npx wrangler d1 export DB --remote --config deploy/production/wrangler.jsonc --output C:/private/rabbit-production-backup.sql
```

- **ซ้อมกู้จากไฟล์** สร้างฐานจำลองที่ยังว่างแยกไว้ แล้วรัน `npx wrangler d1 execute DB --local --persist-to <private-restore-dir> --file <backup.sql>` กับไฟล์ของข้อมูลสมมติ ตรวจ schema ประวัติ migration จำนวนสมาชิก ยอดคงเหลือเทียบผลรวม ledger และการสมัคร เข้าสู่ระบบ รับแต้ม และแลกแต้มด้วยข้อมูลสมมติ ปิด session ที่มากับข้อมูลสำรองก่อนให้ผู้ใช้เข้า หรือหมุน secret ของสภาพแวดล้อมที่กู้
- **Time Travel** หยุดการเขียนและเก็บสำเนาปัจจุบันก่อนกลับเวลา ขออนุมัติเวลาที่จะย้อนและตรวจ D1 ID ใช้ `npx wrangler d1 time-travel restore DB --config <target-config> --bookmark <bookmark>` การย้อนเวลาเปลี่ยนข้อมูลทั้งฐานและตัดรายการหลังจุดกู้คืน จด bookmark ล่าสุดไว้และตรวจยอดกับ ledger ก่อนเปิดระบบอีกครั้ง Free เก็บ Time Travel ได้ 7 วัน

[D1 Export และ Import](https://developers.cloudflare.com/d1/best-practices/import-export-data/), [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## ข้อจำกัดและตรวจรับก่อนเปิดจริง

- Workers Free จำกัด 100,000 คำขอต่อวันและ CPU 10 ms ต่อคำขอ D1 Free อ่านได้ 5 ล้านแถวและเขียนได้ 100,000 แถวต่อวัน สูงสุด 500 MB ต่อฐาน [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- ระยะแรกเปิดใช้งานระบบสมาชิกและแต้มโดยเว้น `RESEND_FROM_EMAIL` ว่างและไม่ตั้ง `RESEND_API_KEY` สมาชิกสมัคร เข้าสู่ระบบ และใช้แต้มได้ อีเมลจะแสดงว่ายังไม่ได้ยืนยัน และหน้าลืมรหัสผ่านจะแสดงช่องทางติดต่อร้าน การติดต่อร้านในระยะนี้ใช้ขอความช่วยเหลือเท่านั้น การยืนยันและกู้บัญชีด้วยตนเองเริ่มใช้ได้หลังตั้ง `RESEND_API_KEY` และ `RESEND_FROM_EMAIL` จากโดเมนผู้ส่งที่ยืนยันแล้วและทดสอบการส่งจริงแล้ว โดเมนผู้ส่งของ Resend ตั้งแยกจาก URL `workers.dev` ของแอป [Resend Pricing](https://resend.com/pricing), [Verified Domains](https://resend.com/docs/dashboard/domains/introduction)
- ตรวจประกาศความเป็นส่วนตัวและกรอกช่องทางติดต่อจริง ตรวจ HTTPS, คุกกี้ Secure, สิทธิ์สามบทบาท, เลขอ้างอิงซ้ำ, การแลกพร้อมกัน และการตรวจยอดจากฐานที่กู้คืนแล้ว ก่อนรับข้อมูลลูกค้าจริง
