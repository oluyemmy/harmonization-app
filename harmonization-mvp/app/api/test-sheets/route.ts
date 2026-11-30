import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
    serviceAccountEmail: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    privateKeyExists: !!process.env.GOOGLE_PRIVATE_KEY,
  });
}