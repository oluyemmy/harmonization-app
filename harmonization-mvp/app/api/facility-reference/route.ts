
import { NextResponse } from "next/server";
import { sheets, spreadsheetId } from "@/lib/google-sheets";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const selectedLGA = searchParams.get("lga")?.trim();

    if (!selectedLGA) {
      return NextResponse.json(
        { error: "LGA is required." },
        { status: 400 }
      );
    }

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "facility!A:D",
    });

    const rows = response.data.values || [];

    if (rows.length < 2) {
      return NextResponse.json({
        success: true,
        lga: selectedLGA,
        facilities: [],
      });
    }

    const headers = rows[0].map((header) =>
      String(header).trim().toLowerCase()
    );

    const facilityIndex = headers.indexOf("facility name");
    const lgaIndex = headers.indexOf("lga");
    const stateIndex = headers.indexOf("state name");
    const wardIndex = headers.indexOf("ward");

    if (
      facilityIndex === -1 ||
      lgaIndex === -1 ||
      wardIndex === -1
    ) {
      return NextResponse.json(
        { error: "Required facility worksheet columns were not found." },
        { status: 500 }
      );
    }

    const facilities = rows
      .slice(1)
      .filter((row) =>
        String(row[lgaIndex] || "").trim().toLowerCase() ===
        selectedLGA.toLowerCase()
      )
      .map((row) => ({
        facility_name: String(row[facilityIndex] || "").trim(),
        lga: String(row[lgaIndex] || "").trim(),
        state: stateIndex >= 0
          ? String(row[stateIndex] || "").trim()
          : "",
        ward: String(row[wardIndex] || "").trim(),
      }))
      .filter((facility) =>
        facility.facility_name && facility.ward
      );

    const uniqueFacilities = Array.from(
      new Map(
        facilities.map((facility) => [
          facility.facility_name.toLowerCase(),
          facility,
        ])
      ).values()
    );

    return NextResponse.json({
      success: true,
      lga: selectedLGA,
      count: uniqueFacilities.length,
      facilities: uniqueFacilities,
    });

  } catch (error) {
    console.error("Facility reference error:", error);

    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : "Unable to retrieve facilities.",
      },
      { status: 500 }
    );
  }
}
