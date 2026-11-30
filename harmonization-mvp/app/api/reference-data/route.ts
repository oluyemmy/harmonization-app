
import { NextRequest, NextResponse } from "next/server";
import { sheets, spreadsheetId } from "@/lib/google-sheets";

type DataRecord = Record<string, string>;

function rowsToRecords(rows: string[][]): DataRecord[] {
  if (rows.length < 2) return [];

  const headers = rows[0].map((header) => String(header).trim());

  return rows.slice(1).map((row) => {
    const record: DataRecord = {};

    headers.forEach((header, index) => {
      record[header] = String(row[index] ?? "").trim();
    });

    return record;
  });
}

function getField(record: DataRecord, field: string): string {
  const key = Object.keys(record).find(
    (item) =>
      item.trim().toLowerCase().replace(/[_\s]+/g, "") ===
      field.toLowerCase().replace(/[_\s]+/g, "")
  );

  return key ? String(record[key] ?? "").trim() : "";
}

function uniqueSorted(values: string[]): string[] {
  const unique = new Map<string, string>();

  values.forEach((value) => {
    const cleaned = value.trim();

    if (cleaned && !unique.has(cleaned.toLowerCase())) {
      unique.set(cleaned.toLowerCase(), cleaned);
    }
  });

  return Array.from(unique.values()).sort((a, b) =>
    a.localeCompare(b)
  );
}

export async function GET(request: NextRequest) {
  try {
    const selectedLGA =
      request.nextUrl.searchParams.get("lga")?.trim() || "";

    // Retrieve the two source worksheets
    const response = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: ["cleaned_data!A:Z", "facility!A:Z"],
      majorDimension: "ROWS",
    });

    const valueRanges = response.data.valueRanges || [];

    const cleanedRows = (valueRanges[0]?.values || []) as string[][];
    const facilityRows = (valueRanges[1]?.values || []) as string[][];

    const clientRecords = rowsToRecords(cleanedRows);
    const facilityRecords = rowsToRecords(facilityRows);

    // Get all available LGAs from both worksheets
    const lgas = uniqueSorted([
      ...clientRecords.map((record) => getField(record, "LGA")),
      ...facilityRecords.map((record) => getField(record, "LGA")),
    ]);

    // Filter CTWs using the selected LGA
    const filteredClientRecords = selectedLGA
      ? clientRecords.filter(
          (record) =>
            getField(record, "LGA").toLowerCase() ===
            selectedLGA.toLowerCase()
        )
      : [];

    const ctws = uniqueSorted(
      filteredClientRecords.map((record) => getField(record, "CTW"))
    );

    // Filter facilities using the selected LGA
    const filteredFacilityRecords = selectedLGA
      ? facilityRecords.filter(
          (record) =>
            getField(record, "LGA").toLowerCase() ===
            selectedLGA.toLowerCase()
        )
      : [];

    // Return facility details without duplicates
    const facilityMap = new Map<string, {
      facilityName: string;
      lga: string;
      ward: string;
    }>();

    filteredFacilityRecords.forEach((record) => {
      const facilityName = getField(record, "FACILITY NAME");
      const lga = getField(record, "LGA");
      const ward = getField(record, "WARD");

      if (!facilityName) return;

      const key = `${facilityName.toLowerCase()}|||${lga.toLowerCase()}|||${ward.toLowerCase()}`;

      if (!facilityMap.has(key)) {
        facilityMap.set(key, {
          facilityName,
          lga,
          ward,
        });
      }
    });

    const facilities = Array.from(facilityMap.values()).sort(
      (a, b) => a.facilityName.localeCompare(b.facilityName)
    );

    return NextResponse.json({
      success: true,
      selectedLGA: selectedLGA || null,
      counts: {
        totalLGAs: lgas.length,
        totalCTWs: ctws.length,
        totalFacilities: facilities.length,
      },
      lgas,
      ctws,
      facilities,
    });
  } catch (error) {
    console.error("Reference data API error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve reference data.",
        error:
          error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
