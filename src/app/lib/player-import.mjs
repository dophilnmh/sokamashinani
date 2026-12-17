import * as XLSX from "xlsx";
import { validatePlayerDetails } from "./competition-validation.mjs";

const PLAYER_COLUMNS = [
  "full_name",
  "date_of_birth",
  "gender",
  "identification_type",
  "identification_number",
  "jersey_number",
  "playing_position",
  "phone",
  "email",
];

function excelDate(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return "";
    return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }
  return String(value || "").trim();
}

export function readPlayerWorkbook(buffer, { requireIdentification = false } = {}) {
  let workbook;
  try {
    workbook = XLSX.read(buffer, {
      type: "buffer",
      cellDates: true,
      sheetRows: 502,
    });
  } catch {
    return { rows: [], errors: [{ row: 1, field: "file", message: "The workbook could not be read." }] };
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { rows: [], errors: [{ row: 1, field: "file", message: "The workbook has no worksheets." }] };
  }
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: false,
  });
  if (matrix.length > 501) {
    return {
      rows: [],
      errors: [{ row: 1, field: "file", message: "A workbook may contain at most 500 player rows." }],
    };
  }
  if (!matrix.length) {
    return { rows: [], errors: [{ row: 1, field: "file", message: "The workbook is empty." }] };
  }

  const headers = matrix[0].map((header) =>
    String(header || "").trim().toLowerCase().replace(/[\s-]+/g, "_")
  );
  const missing = PLAYER_COLUMNS.filter((column) =>
    ["full_name", "date_of_birth", "jersey_number"].includes(column) &&
    !headers.includes(column)
  );
  if (missing.length) {
    return {
      rows: [],
      errors: [{
        row: 1,
        field: "headers",
        message: `Missing required columns: ${missing.join(", ")}.`,
      }],
    };
  }

  const rows = [];
  const errors = [];
  for (let index = 1; index < matrix.length; index += 1) {
    const cells = matrix[index] || [];
    if (cells.every((cell) => cell === "" || cell === null || cell === undefined)) continue;
    const excelRow = index + 1;
    const valuesByColumn = Object.fromEntries(
      headers.map((header, columnIndex) => [header, cells[columnIndex] ?? ""])
    );
    const rawGender = String(valuesByColumn.gender || "prefer_not_to_say")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");
    const rawDateOfBirth = valuesByColumn.date_of_birth;
    const dateOfBirth = excelDate(rawDateOfBirth);
    const input = {
      fullName: String(valuesByColumn.full_name || ""),
      dateOfBirth,
      gender: rawGender,
      identificationType: String(valuesByColumn.identification_type || ""),
      identificationNumber: String(valuesByColumn.identification_number || ""),
      jerseyNumber: valuesByColumn.jersey_number,
      playingPosition: String(valuesByColumn.playing_position || ""),
      phone: String(valuesByColumn.phone || ""),
      email: String(valuesByColumn.email || ""),
    };

    let hasFormula = false;
    for (let columnIndex = 0; columnIndex < headers.length; columnIndex += 1) {
      const cellAddress = XLSX.utils.encode_cell({ r: index, c: columnIndex });
      if (sheet[cellAddress]?.f) hasFormula = true;
    }
    if (hasFormula) {
      errors.push({ row: excelRow, field: "row", message: "Formulas are not allowed in player records." });
      continue;
    }

    const invalidDateFormat =
      typeof rawDateOfBirth === "string" &&
      !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth);
    if (invalidDateFormat) {
      errors.push({
        row: excelRow,
        field: "dateOfBirth",
        message: "Use YYYY-MM-DD for the date of birth.",
      });
    }

    const { values, errors: fieldErrors } = validatePlayerDetails(input, {
      requireIdentification,
    });
    for (const [field, message] of Object.entries(fieldErrors)) {
      if (field === "dateOfBirth" && invalidDateFormat) continue;
      errors.push({ row: excelRow, field, message });
    }
    rows.push({ row: excelRow, values });
  }

  if (!rows.length && !errors.length) {
    errors.push({ row: 2, field: "rows", message: "Add at least one player row." });
  }
  return { rows, errors };
}

export function createPlayerWorkbook() {
  const workbook = XLSX.utils.book_new();
  const playersSheet = XLSX.utils.aoa_to_sheet([PLAYER_COLUMNS]);
  playersSheet["!cols"] = PLAYER_COLUMNS.map((column) => ({ wch: Math.max(column.length + 2, 18) }));
  XLSX.utils.book_append_sheet(workbook, playersSheet, "Players");
  const instructions = XLSX.utils.aoa_to_sheet([
    ["Player registration import"],
    ["Required columns: full_name, date_of_birth (YYYY-MM-DD), jersey_number."],
    ["Optional columns: gender, identification_type, identification_number, playing_position, phone, email."],
    ["Use one player per row. Do not add formulas. Maximum: 500 players per upload."],
  ]);
  XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

export { PLAYER_COLUMNS };
