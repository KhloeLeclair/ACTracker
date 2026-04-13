import { readFileSync } from 'fs'
import * as XLSX from 'xlsx'

const buf = readFileSync('Data.xlsx')
const workbook = XLSX.read(buf)

console.log(`Sheets (${workbook.SheetNames.length}):`)
for (const name of workbook.SheetNames) {
  const sheet = workbook.Sheets[name]
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as unknown[][]
  const headers = rows[0] as string[]
  const rowCount = rows.length - 1
  console.log(`\n--- ${name} (${rowCount} rows) ---`)
  console.log(`Columns: ${headers?.join(' | ')}`)
  // Print first data row as sample
  if (rows[1]) {
    const sample: Record<string, unknown> = {}
    for (let i = 0; i < headers.length && i < 15; i++) {
      sample[headers[i]] = (rows[1] as unknown[])[i]
    }
    console.log(`Sample: ${JSON.stringify(sample)}`)
  }
}
