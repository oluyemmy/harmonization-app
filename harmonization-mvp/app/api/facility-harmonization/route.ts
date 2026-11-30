
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

type FacilityPayload = {
  action: "save_facility" | "save_session";
  reporting_month: string;
  lga_name: string;
  ctw_name: string;
  facility_name?: string;
  ward_name?: string;
  total_presumptive?: number;
  total_cases?: number;
  prepared_by_name?: string;
  submitted_by_name?: string;
  status?: "draft" | "submitted";
};

function validFigure(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const month = searchParams.get("month");
    const lga = searchParams.get("lga");
    const ctw = searchParams.get("ctw");

    if (!month || !lga || !ctw) {
      return NextResponse.json(
        { error: "Reporting month, LGA and CTW are required." },
        { status: 400 }
      );
    }

    const reportingMonth = `${month}-01`;

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("facility_harmonization_sessions")
      .select("*")
      .eq("reporting_month", reportingMonth)
      .eq("lga_name", lga)
      .eq("ctw_name", ctw)
      .maybeSingle();

    if (sessionError) throw sessionError;

    if (!session) {
      return NextResponse.json({
        success: true,
        session: null,
        records: [],
        totals: { presumptive: 0, cases: 0 },
      });
    }

    const { data: records, error: recordsError } = await supabaseAdmin
      .from("facility_harmonization_records")
      .select("*")
      .eq("session_id", session.session_id)
      .order("facility_name");

    if (recordsError) throw recordsError;

    const facilityRecords = records || [];

    return NextResponse.json({
      success: true,
      session,
      records: facilityRecords,
      totals: {
        presumptive: facilityRecords.reduce(
          (sum, item) => sum + item.total_presumptive, 0
        ),
        cases: facilityRecords.reduce(
          (sum, item) => sum + item.total_cases, 0
        ),
      },
    });
  } catch (error) {
    console.error("Facility harmonization fetch error:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to load facility records." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as FacilityPayload;

    if (!body.reporting_month || !body.lga_name || !body.ctw_name) {
      return NextResponse.json(
        { error: "Reporting month, LGA and CTW are required." },
        { status: 400 }
      );
    }

    if (!["save_facility", "save_session"].includes(body.action)) {
      return NextResponse.json(
        { error: "Invalid action." },
        { status: 400 }
      );
    }

    const reportingMonth = `${body.reporting_month}-01`;

    // Save or retrieve the session.
    const { data: existingSession, error: lookupError } = await supabaseAdmin
      .from("facility_harmonization_sessions")
      .select("session_id")
      .eq("reporting_month", reportingMonth)
      .eq("lga_name", body.lga_name)
      .eq("ctw_name", body.ctw_name)
      .maybeSingle();

    if (lookupError) throw lookupError;

    let sessionId = existingSession?.session_id;

    if (!sessionId) {
      const { data: newSession, error: createError } = await supabaseAdmin
        .from("facility_harmonization_sessions")
        .insert({
          reporting_month: reportingMonth,
          lga_name: body.lga_name,
          ctw_name: body.ctw_name,
          status: "draft",
        })
        .select("session_id")
        .single();

      if (createError) throw createError;
      sessionId = newSession.session_id;
    }

    if (body.action === "save_facility") {
      if (!body.facility_name?.trim() || !body.ward_name?.trim()) {
        return NextResponse.json(
          { error: "Please select a facility and ward." },
          { status: 400 }
        );
      }

      if (
        !validFigure(body.total_presumptive) ||
        !validFigure(body.total_cases)
      ) {
        return NextResponse.json(
          { error: "Presumptive and cases must be non-negative whole numbers." },
          { status: 400 }
        );
      }

      const { data: record, error: recordError } = await supabaseAdmin
        .from("facility_harmonization_records")
        .upsert(
          {
            session_id: sessionId,
            facility_name: body.facility_name.trim(),
            ward_name: body.ward_name.trim(),
            total_presumptive: body.total_presumptive,
            total_cases: body.total_cases,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "session_id,facility_name" }
        )
        .select()
        .single();

      if (recordError) throw recordError;

      const { error: auditError } = await supabaseAdmin
        .from("facility_submission_audit")
        .insert({
          session_id: sessionId,
          action: "facility_record_saved",
          details: {
            facility_name: body.facility_name,
            ward_name: body.ward_name,
            total_presumptive: body.total_presumptive,
            total_cases: body.total_cases,
          },
        });

      if (auditError) throw auditError;

      return NextResponse.json({
        success: true,
        message: "Facility record saved successfully.",
        session_id: sessionId,
        record,
      });
    }

    // Save draft or submit the complete facility session.
    if (!["draft", "submitted"].includes(body.status || "")) {
      return NextResponse.json(
        { error: "Invalid session status." },
        { status: 400 }
      );
    }

    if (
      body.status === "submitted" &&
      (!body.prepared_by_name?.trim() || !body.submitted_by_name?.trim())
    ) {
      return NextResponse.json(
        { error: "Prepared by and Submitted by names are required." },
        { status: 400 }
      );
    }

    const { error: updateError } = await supabaseAdmin
      .from("facility_harmonization_sessions")
      .update({
        prepared_by_name: body.prepared_by_name?.trim() || "",
        submitted_by_name: body.submitted_by_name?.trim() || "",
        status: body.status,
        submitted_at: body.status === "submitted"
          ? new Date().toISOString()
          : null,
        updated_at: new Date().toISOString(),
      })
      .eq("session_id", sessionId);

    if (updateError) throw updateError;

    const { error: auditError } = await supabaseAdmin
      .from("facility_submission_audit")
      .insert({
        session_id: sessionId,
        action: body.status === "submitted" ? "submitted" : "draft_saved",
        details: {
          prepared_by: body.prepared_by_name || "",
          submitted_by: body.submitted_by_name || "",
        },
      });

    if (auditError) throw auditError;

    return NextResponse.json({
      success: true,
      session_id: sessionId,
      status: body.status,
    });
  } catch (error) {
    console.error("Facility harmonization save error:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to save facility harmonization." },
      { status: 500 }
    );
  }
}
