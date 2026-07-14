/**
 * migrate.js - แปลงข้อมูลจากไฟล์ Excel เดิมสู่โครงสร้างใหม่ 2 ชีต
 * (Registry และ History)
 * - สำรองไฟล์เดิมไว้ที่ _backup.xlsx ก่อนเสมอ
 */
const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

const DIR = __dirname;
const EXCEL_FILE = path.join(DIR, "690611 บันทึกวัสดุสโตร์ Son.xlsx");
const BACKUP_FILE = path.join(DIR, "690611 บันทึกวัสดุสโตร์ Son_backup.xlsx");
const NEW_FILE = path.join(DIR, "store_data.xlsx");

// ชีต ทะเบียน: Row 3=ประเภทสถานที่, Row 5=ชื่อสถานที่, Row 6=data เริ่มต้น
// คอลัมน์: B=หมวดหมู่, C=รายการวัสดุ, E=หน่วย, F ขึ้นไป=สถานที่
const LOCATION_START_COL = 6; // col F
const LOCATION_END_COL = 18;  // col R

async function migrate() {
  console.log("📋 เริ่มกระบวนการ Migration...\n");

  // Step 1: สำรองไฟล์เดิม
  console.log("1️⃣  สำรองไฟล์เดิม...");
  if (!fs.existsSync(EXCEL_FILE)) {
    console.error("❌ ไม่พบไฟล์ Excel ต้นทาง:", EXCEL_FILE);
    process.exit(1);
  }
  fs.copyFileSync(EXCEL_FILE, BACKUP_FILE);
  console.log("   ✅ สำรองแล้วที่:", BACKUP_FILE);

  // Step 2: อ่านข้อมูลเดิม
  console.log("\n2️⃣  อ่านข้อมูลจากไฟล์เดิม...");
  const srcWb = new ExcelJS.Workbook();
  await srcWb.xlsx.readFile(EXCEL_FILE);

  const summarySheet = srcWb.getWorksheet('ทะเบียน');
  const logSheet = srcWb.getWorksheet('ประวัติ');

  if (!summarySheet) {
    console.error("❌ ไม่พบชีต 'ทะเบียน' ในไฟล์ Excel");
    process.exit(1);
  }

  // ดึงรายชื่อสถานที่จาก row 5, ประเภทจาก row 3
  const row3 = summarySheet.getRow(3);
  const row5 = summarySheet.getRow(5);
  const locations = [];

  // สแกนหาคอลัมน์สถานที่โดยดูว่า row 5 มีชื่อ และ row 3 มี สโตร์/ไซต์งาน/อื่นๆ
  for (let c = LOCATION_START_COL; c <= 30; c++) { // สแกนจนถึงคอลัมน์ 30
    const locName = row5.getCell(c).value;
    const locType = row3.getCell(c).value;
    if (!locName || typeof locName !== 'string' || locName.trim() === '') break;
    // หยุดถ้าเจอคอลัมน์ที่ไม่ใช่สถานที่
    if (locName === 'หมายเหตุ' || locName === 'ร้านค้า' || locName === 'Column1') break;
    locations.push({ col: c, name: locName.trim(), type: typeof locType === 'string' ? locType.trim() : 'อื่นๆ' });
  }

  // ถ้าไม่พบ ลองสแกนแบบ brute-force จนถึง col 25
  if (locations.length === 0) {
    for (let c = LOCATION_START_COL; c <= 25; c++) {
      const locName = row5.getCell(c).value;
      if (!locName || typeof locName !== 'string') continue;
      const locType = row3.getCell(c).value;
      locations.push({ col: c, name: String(locName).trim(), type: typeof locType === 'string' ? locType.trim() : 'อื่นๆ' });
    }
  }

  console.log(`   📍 พบสถานที่ ${locations.length} แห่ง:`, locations.map(l => `${l.name}(${l.type})`).join(', '));

  // ดึงรายการสิ่งของจาก row 6 เป็นต้นไป
  // Structure: col B=หมวดหมู่, col C=รายการวัสดุ, col E=หน่วย, col F+=สถานที่
  const items = [];
  for (let r = 6; r <= summarySheet.rowCount; r++) {
    const row = summarySheet.getRow(r);
    const category = row.getCell(2).value;  // col B
    const itemName = row.getCell(3).value;  // col C
    const unit = row.getCell(5).value;      // col E

    if (!itemName || typeof itemName !== 'string' || itemName.trim() === '') continue;

    // อ่านยอดคงเหลือ (คำนวณจาก result ของสูตร หรือค่าตัวเลข)
    const quantities = {};
    locations.forEach(loc => {
      const cell = row.getCell(loc.col);
      let qty = 0;
      if (cell.value !== null && cell.value !== undefined) {
        if (typeof cell.value === 'object' && cell.value.result !== undefined) {
          qty = Number(cell.value.result) || 0;
        } else if (typeof cell.value === 'number') {
          qty = cell.value;
        }
      }
      quantities[loc.name] = qty;
    });

    // อ่านหมายเหตุ - หาคอลัมน์ถัดจากสถานที่สุดท้าย
    const noteCol = locations.length > 0 ? locations[locations.length - 1].col + 1 : 19;
    const note = row.getCell(noteCol).value || '';

    items.push({ category: category || '', name: itemName.trim(), unit: unit || '', quantities, note });
  }
  console.log(`   📦 พบรายการสิ่งของ ${items.length} รายการ`);

  // ดึงประวัติจาก sheet ประวัติ
  // Structure: col B=รายการวัสดุ, col C=หน่วย, col D=วันที่ขาออก, col E=จำนวนออก,
  //            col F=ออกจากที่, col G=ไปยังที่, col H=ผู้ขนของ
  //            col I=วันที่ขาเข้า, col J=จำนวนเข้า, col K=รับมาจาก, col L=รับมาที่,
  //            col M=ผู้รับของ, col N=ผู้รายงาน, col O=หมายเหตุ
  const history = [];
  if (logSheet) {
    for (let r = 4; r <= logSheet.rowCount; r++) {
      const row = logSheet.getRow(r);
      const itemName = row.getCell(2).value; // col B
      if (!itemName || typeof itemName !== 'string') continue;

      // ขาออก
      const outDate = row.getCell(4).value;   // col D
      const outQty = row.getCell(5).value;    // col E
      const outFrom = row.getCell(6).value;   // col F
      const outTo = row.getCell(7).value;     // col G
      const carrier = row.getCell(8).value;   // col H
      // ขาเข้า
      const inDate = row.getCell(9).value;    // col I
      const inQty = row.getCell(10).value;    // col J
      const inFrom = row.getCell(11).value;   // col K
      const inTo = row.getCell(12).value;     // col L
      const receiver = row.getCell(13).value; // col M
      const reporter = row.getCell(14).value; // col N
      const remark = row.getCell(15).value;   // col O

      // ถ้ามีทั้งขาออกและขาเข้า ถือว่าเป็นรายการขนย้าย (1 รายการ)
      if (outDate || inDate) {
        history.push({
          date: outDate || inDate,
          type: 'ขนย้าย',
          itemName: itemName.trim(),
          quantity: Number(outQty || inQty) || 0,
          fromLocation: (outFrom || inFrom || '').toString(),
          toLocation: (outTo || inTo || '').toString(),
          carrier: (carrier || '').toString(),
          receiver: (receiver || '').toString(),
          reporter: (reporter || '').toString(),
          remark: (remark || '').toString()
        });
      }
    }
    console.log(`   📜 พบประวัติรายการ ${history.length} รายการ`);
  }

  // Step 3: สร้างไฟล์ Excel ใหม่
  console.log("\n3️⃣  สร้างไฟล์ Excel ใหม่ (store_data.xlsx)...");
  const newWb = new ExcelJS.Workbook();

  // --- Sheet: ทะเบียน (Registry) ---
  const registrySheet = newWb.addWorksheet('ทะเบียน');

  // สร้าง Headers
  const registryHeaders = ['หมวดหมู่', 'รายการวัสดุ-อุปกรณ์', 'หน่วย', ...locations.map(l => l.name), 'หมายเหตุ'];
  const locationTypes = ['', '', '', ...locations.map(l => l.type), ''];

  // Row 1: ประเภทสถานที่
  const typeRow = registrySheet.addRow(locationTypes);
  typeRow.font = { bold: true, color: { argb: 'FF888888' }, size: 9 };

  // Row 2: Headers
  const headerRow = registrySheet.addRow(registryHeaders);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  headerRow.height = 28;
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

  // Row 3+: ข้อมูลสิ่งของ
  items.forEach(item => {
    const rowData = [
      item.category,
      item.name,
      item.unit,
      ...locations.map(loc => item.quantities[loc.name] || 0),
      item.note
    ];
    const row = registrySheet.addRow(rowData);
    row.alignment = { vertical: 'middle' };
  });

  // ปรับความกว้างคอลัมน์
  registrySheet.getColumn(1).width = 16;
  registrySheet.getColumn(2).width = 38;
  registrySheet.getColumn(3).width = 8;
  for (let i = 4; i <= 3 + locations.length; i++) {
    registrySheet.getColumn(i).width = 14;
  }
  registrySheet.getColumn(4 + locations.length).width = 28; // หมายเหตุ

  // Freeze panes
  registrySheet.views = [{ state: 'frozen', xSplit: 3, ySplit: 2 }];

  console.log("   ✅ สร้างชีต Registry เรียบร้อย");

  // เก็บ metadata ของสถานที่เป็น Custom Property ใน Sheet
  // (จะใช้ใน server.js เพื่อรู้ว่า column ไหนเป็น สโตร์ / ไซต์งาน)
  const metaSheet = newWb.addWorksheet('_meta');
  metaSheet.addRow(['location_name', 'location_type', 'col_index']);
  locations.forEach((loc, i) => {
    metaSheet.addRow([loc.name, loc.type, i + 4]); // col_index เริ่มที่ 4 (A=1,B=2,C=3 สำหรับ หมวด/ชื่อ/หน่วย)
  });
  metaSheet.state = 'veryHidden';

  // --- Sheet: ประวัติ (History) ---
  const historySheet = newWb.addWorksheet('ประวัติ');
  const historyHeaders = ['วัน-เวลา', 'ประเภท', 'รายการวัสดุ-อุปกรณ์', 'จำนวน', 'จากสถานที่', 'ไปสถานที่', 'ผู้ขน', 'ผู้รับ', 'ผู้รายงาน', 'หมายเหตุ'];
  const histHeaderRow = historySheet.addRow(historyHeaders);
  histHeaderRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  histHeaderRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2D6A4F' } };
  histHeaderRow.height = 28;
  histHeaderRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };

  // นำเข้าประวัติเดิม (เรียงจากเก่าสุด)
  history.forEach(h => {
    const dateVal = h.date instanceof Date ? h.date : (h.date ? new Date(h.date) : new Date());
    historySheet.addRow([
      dateVal,
      h.type,
      h.itemName,
      h.quantity,
      h.fromLocation,
      h.toLocation,
      h.carrier,
      h.receiver,
      h.reporter,
      h.remark
    ]);
  });

  // ปรับความกว้างคอลัมน์ History
  [20, 12, 38, 8, 18, 18, 14, 14, 14, 30].forEach((w, i) => {
    historySheet.getColumn(i + 1).width = w;
  });
  historySheet.views = [{ state: 'frozen', xSplit: 0, ySplit: 1 }];

  console.log("   ✅ สร้างชีต History เรียบร้อย");

  // Step 4: บันทึกไฟล์ใหม่
  await newWb.xlsx.writeFile(NEW_FILE);
  console.log("\n✅ Migration สำเร็จ! ไฟล์ใหม่บันทึกที่:", NEW_FILE);
  console.log("\n📊 สรุปผล:");
  console.log(`   - สถานที่ทั้งหมด: ${locations.length} แห่ง`);
  console.log(`   - รายการสิ่งของ: ${items.length} รายการ`);
  console.log(`   - ประวัติรายการ: ${history.length} รายการ`);
}

migrate().catch(err => {
  console.error("❌ Migration ล้มเหลว:", err);
  process.exit(1);
});
