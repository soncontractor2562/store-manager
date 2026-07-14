# วิธี Deploy ขึ้นเว็บ (Render.com + Google Drive)

> **หมายเหตุ Vercel:** Vercel ไม่เหมาะสำหรับโปรเจกต์นี้ เนื่องจากเป็น Serverless ที่ไม่รองรับ Express.js แบบ persistent และการอ่าน/เขียนไฟล์ไบนารี (.xlsx) ต้องใช้ Render.com แทน ซึ่งเป็น Node.js server แบบปกติ

---

## ขั้นตอนที่ 1: ตั้งค่า Google Cloud

### 1.1 สร้าง Google Cloud Project
1. ไปที่ [console.cloud.google.com](https://console.cloud.google.com) ด้วยบัญชี **Soncontractor.2562@gmail.com**
2. คลิก **"Select a project"** → **"New Project"**
3. ตั้งชื่อ: `store-manager` แล้วคลิก **Create**

### 1.2 เปิด Google Drive API
1. ในเมนูซ้าย ไปที่ **"APIs & Services"** → **"Enable APIs and Services"**
2. ค้นหา **"Google Drive API"** → คลิก **Enable**

### 1.3 สร้าง Service Account
1. ไปที่ **"APIs & Services"** → **"Credentials"**
2. คลิก **"+ Create Credentials"** → **"Service Account"**
3. ตั้งชื่อ: `store-manager-sa` แล้วคลิก **Create and Continue** → **Done**
4. คลิกที่ Service Account ที่สร้าง → ไปที่ Tab **"Keys"**
5. คลิก **"Add Key"** → **"Create new key"** → เลือก **JSON** → **Create**
6. ไฟล์ `.json` จะถูก Download — **เก็บไว้อย่างปลอดภัย!**
7. จด **client_email** ของ Service Account (เช่น `store-manager-sa@store-manager.iam.gserviceaccount.com`)

---

## ขั้นตอนที่ 2: ตั้งค่า Google Drive

### 2.1 Upload ไฟล์ Excel ไปยัง Google Drive
1. เปิด [drive.google.com](https://drive.google.com) ด้วยบัญชีเดียวกัน
2. สร้างโฟลเดอร์ที่ต้องการ (เช่น `StoreManager`)
3. Upload ไฟล์ `store_data.xlsx` ไปยังโฟลเดอร์นั้น

### 2.2 Share ไฟล์กับ Service Account
1. คลิกขวาที่ `store_data.xlsx` → **"Share"**
2. ใส่ **client_email** ของ Service Account ลงไปในช่อง email
3. เลือกสิทธิ์ **"Editor"** → คลิก **Send**

### 2.3 คัดลอก File ID
1. เปิดไฟล์ Excel บน Drive → URL จะเป็น:
   ```
   https://drive.google.com/file/d/FILE_ID_HERE/view
   ```
2. คัดลอก **FILE_ID_HERE** ไว้

---

## ขั้นตอนที่ 3: Push โค้ดขึ้น GitHub

1. ติดตั้ง Git ถ้ายังไม่มี: [git-scm.com](https://git-scm.com)
2. สร้าง Repository ใหม่บน [github.com](https://github.com)
3. รันคำสั่งในโฟลเดอร์โปรเจกต์:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/YOUR_USERNAME/store-manager.git
   git push -u origin main
   ```

> ⚠️ **สำคัญ:** สร้างไฟล์ `.gitignore` ก่อน เพื่อไม่ให้ push ไฟล์ที่ไม่ควร:
```
node_modules/
*.xlsx
.env
*.json.key
```

---

## ขั้นตอนที่ 4: Deploy บน Render.com

1. ไปที่ [render.com](https://render.com) → Sign up ด้วย GitHub
2. คลิก **"New"** → **"Web Service"**
3. เชื่อมต่อกับ Repository ที่สร้าง
4. ตั้งค่า:
   - **Name:** `store-manager`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `node server.js`
   - **Free Plan** ✓
5. ไปที่ Tab **"Environment"** แล้วเพิ่ม Environment Variables:

| Key | Value |
|---|---|
| `DRIVE_FILE_ID` | File ID จาก Step 2.3 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | เนื้อหาทั้งหมดของไฟล์ `.json` (วางเป็น 1 บรรทัด) |

6. คลิก **"Create Web Service"** → รอประมาณ 2-3 นาที

---

## ผลลัพธ์

หลัง Deploy สำเร็จ คุณจะได้ URL เช่น:
```
https://store-manager-xxxx.onrender.com
```

สามารถเปิดจากมือถือหรือคอมพิวเตอร์ที่ไหนก็ได้ทั่วโลก!

> **หมายเหตุ Free Tier:** Render.com Free plan จะ "หลับ" หลังไม่มีผู้ใช้งาน 15 นาที และ "ตื่น" เมื่อมีคนเข้าใช้ (รอ ~30 วินาที) หากต้องการ Always-on แนะนำ Starter plan ($7/เดือน)

---

## แก้ไขปัญหาเบื้องต้น

| ปัญหา | วิธีแก้ |
|---|---|
| Server ไม่ start | ตรวจสอบ Environment Variables ว่าครบหรือไม่ |
| ไม่สามารถอ่าน Excel | ตรวจสอบว่า Share ไฟล์ให้ Service Account แล้ว |
| ข้อมูลไม่อัปเดต | กด 🔄 รีเฟรช บนหน้าเว็บ |
| หน้าเว็บช้า | เป็นปกติสำหรับ Free tier (cold start) |
