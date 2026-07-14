const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

const FILE = path.join(__dirname, 'store_data.xlsx');
const OLD_NAME = 'เช่า';
const NEW_NAME = 'ร้านค้า/เช่า';

async function migrate() {
  console.log('📋 Running Migration v2...\n');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);

  const regSheet = wb.getWorksheet('ทะเบียน');
  const histSheet = wb.getWorksheet('ประวัติ');

  // 1. Rename in Registry type row (row 1) and header row (row 2)
  const typeRow = regSheet.getRow(1);
  const headerRow = regSheet.getRow(2);
  let renamedCol = null;

  headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
    if (cell.value === OLD_NAME) {
      cell.value = NEW_NAME;
      renamedCol = col;
      console.log(`✅ Renamed col ${col} in ทะเบียน: "${OLD_NAME}" → "${NEW_NAME}"`);
    }
  });

  if (renamedCol) {
    const oldType = typeRow.getCell(renamedCol).value;
    typeRow.getCell(renamedCol).value = 'อื่นๆ';
    console.log(`✅ Updated type for col ${renamedCol}: "${oldType}" → "อื่นๆ"`);
  } else {
    console.log(`ℹ️  "${OLD_NAME}" not found in Registry (may already be renamed)`);
  }

  // 2. Rename in History: fromLocation (col5), toLocation (col6)
  let histCount = 0;
  for (let r = 2; r <= histSheet.rowCount; r++) {
    const row = histSheet.getRow(r);
    let changed = false;
    if (row.getCell(5).value === OLD_NAME) { row.getCell(5).value = NEW_NAME; changed = true; }
    if (row.getCell(6).value === OLD_NAME) { row.getCell(6).value = NEW_NAME; changed = true; }
    if (changed) histCount++;
  }
  console.log(`✅ Updated ${histCount} history entries with new location name`);

  // 3. Add balance columns (11 & 12) to History header if not present
  const histHeader = histSheet.getRow(1);
  if (!histHeader.getCell(11).value) {
    histHeader.getCell(11).value = 'ยอดต้นทางหลัง';
    histHeader.getCell(12).value = 'ยอดปลายทางหลัง';
    [11, 12].forEach(c => {
      const cell = histHeader.getCell(c);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2D6A4F' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      histSheet.getColumn(c).width = 16;
    });
    console.log('✅ Added "ยอดต้นทางหลัง" and "ยอดปลายทางหลัง" columns to History');
  } else {
    console.log('ℹ️  Balance columns already exist in History');
  }

  await wb.xlsx.writeFile(FILE);
  console.log('\n✅ Migration v2 complete!');
}

migrate().catch(e => { console.error('❌', e.message); process.exit(1); });
