
import { NextRequest, NextResponse } from "next/server";
import { sheets, spreadsheetId } from "@/lib/google-sheets";

type SourceRecord = Record<string, string>;

type Aggregation = {
  lga: string;
  ctw: string;
  screened: number;
  presumptive: number;
  presumptive_evaluated: number;
  cases: number;
};

function getField(record: SourceRecord, field: string): string {
  const key = Object.keys(record).find(
    (item) =>
      item.trim().toLowerCase().replace(/[_\s]+/g, "") ===
      field.toLowerCase().replace(/[_\s]+/g, "")
  );

  return key ? String(record[key] ?? "").trim() : "";
}

function getReportingMonth(dateValue: string): string | null {
  if (!dateValue) return null;

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return null;

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");

  return `${year}-${month}`;
}

export async function GET(request: NextRequest) {
  try {
    // Read the cleaned_data worksheet
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "cleaned_data!A:Z",
    });

    const rows = response.data.values || [];

    if (rows.length < 2) {
      return NextResponse.json({
        success: true,
        availableMonths: [],
        selectedMonth: null,
        totals: {
          screened: 0,
          presumptive: 0,
          presumptive_evaluated: 0,
          cases: 0,
        },
        data: [],
      });
    }

    // Convert worksheet rows into objects using the first row as headers
    const headers = rows[0].map((header) => String(header).trim());

    const records: SourceRecord[] = rows.slice(1).map((row) => {
      const record: SourceRecord = {};

      headers.forEach((header, index) => {
        record[header] = String(row[index] ?? "").trim();
      });

      return record;
    });

    // Identify available reporting months
    const availableMonths = Array.from(
      new Set(
        records
          .map((record) =>
            getReportingMonth(getField(record, "Date Created"))
          )
          .filter((month): month is string => month !== null)
      )
    ).sort((a, b) => b.localeCompare(a));

    // Read requested month from URL, e.g. ?month=2026-10
    const requestedMonth = request.nextUrl.searchParams.get("month");

    const selectedMonth =
      requestedMonth || availableMonths[0] || null;

    // Filter records for the selected reporting month
    const monthlyRecords = selectedMonth
      ? records.filter(
          (record) =>
            getReportingMonth(getField(record, "Date Created")) ===
            selectedMonth
        )
      : [];

    // Aggregate records by LGA and CTW
    const aggregationMap = new Map<string, Aggregation>();

    for (const record of monthlyRecords) {
      const lga = getField(record, "LGA");
      const ctw = getField(record, "CTW");

      if (!lga || !ctw) continue;

      const key = `${lga.toLowerCase()}|||${ctw.toLowerCase()}`;

      if (!aggregationMap.has(key)) {
        aggregationMap.set(key, {
          lga,
          ctw,
          screened: 0,
          presumptive: 0,
          presumptive_evaluated: 0,
          cases: 0,
        });
      }

      const item = aggregationMap.get(key)!;

      item.screened += 1;

      if (getField(record, "Presumptive").toUpperCase() === "YES") {
        item.presumptive += 1;
      }

      if (getField(record, "Test Method") !== "") {
        item.presumptive_evaluated += 1;
      }

      if (getField(record, "Test Result").toUpperCase() === "POSITIVE") {
        item.cases += 1;
      }
    }

    const data = Array.from(aggregationMap.values()).sort(
      (a, b) =>
        a.lga.localeCompare(b.lga) || a.ctw.localeCompare(b.ctw)
    );

    // Calculate totals for the selected month
    const totals = data.reduce(
      (result, item) => ({
        screened: result.screened + item.screened,
        presumptive: result.presumptive + item.presumptive,
        presumptive_evaluated:
          result.presumptive_evaluated + item.presumptive_evaluated,
        cases: result.cases + item.cases,
      }),
      {
        screened: 0,
        presumptive: 0,
        presumptive_evaluated: 0,
        cases: 0,
      }
    );

    return NextResponse.json({
      success: true,
      selectedMonth,
      availableMonths,
      summary: {
        totalLGAs: new Set(data.map((item) => item.lga)).size,
        totalCTWs: new Set(data.map((item) => item.ctw)).size,
        totalCombinations: data.length,
      },
      totals,
      data,
    });
  } catch (error) {
    console.error("Aggregation API error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to aggregate source data.",
        error:
          error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
