
import { NextResponse } from "next/server";
import { sheets, spreadsheetId } from "@/lib/google-sheets";

export async function GET() {
  try {
    // Retrieve data from both worksheets
    const response = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: [
        "cleaned_data!A:Z",
        "facility!A:Z",
      ],
      majorDimension: "ROWS",
    });

    const valueRanges = response.data.valueRanges || [];

    const cleanedRows = valueRanges[0]?.values || [];
    const facilityRows = valueRanges[1]?.values || [];

    // Separate headers from records
    const cleanedHeaders = cleanedRows[0] || [];
    const facilityHeaders = facilityRows[0] || [];

    const cleanedData = cleanedRows.slice(1).map((row) => {
      return Object.fromEntries(
        cleanedHeaders.map((header, index) => [
          String(header).trim(),
          row[index] ?? "",
        ])
      );
    });

    const facilityData = facilityRows.slice(1).map((row) => {
      return Object.fromEntries(
        facilityHeaders.map((header, index) => [
          String(header).trim(),
          row[index] ?? "",
        ])
      );
    });

    return NextResponse.json({
      success: true,
      spreadsheet: "central",
      summary: {
        cleanedDataRecords: cleanedData.length,
        facilityRecords: facilityData.length,
      },
      cleanedData,
      facilityData,
    });

  } catch (error) {
    console.error("Source data error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve source data.",
        error:
          error instanceof Error
            ? error.message
            : "Unknown error",
      },
      { status: 500 }
    );
  }
}

