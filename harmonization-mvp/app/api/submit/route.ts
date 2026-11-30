import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Payload = {
  reporting_month: string;
  lga_name: string;
  ctw_name: string;

  total_screened: number;
  total_presumptive: number;
  total_presumptive_evaluated: number;
  total_cases: number;

  harm_presumptive: number;
  notify: number;
  diagnose: number;

  prepared_by_name: string;
  submitted_by_name: string;

  status: "draft" | "submitted";
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Payload;

    if (!body.reporting_month || !body.lga_name || !body.ctw_name) {
      return NextResponse.json(
        { error: "Reporting month, LGA and CTW are required." },
        { status: 400 }
      );
    }

    if (!["draft", "submitted"].includes(body.status)) {
      return NextResponse.json(
        { error: "Invalid submission status." },
        { status: 400 }
      );
    }

    const figures = [
      body.harm_presumptive,
      body.notify,
      body.diagnose,
    ];

    if (
      figures.some(
        (value) => !Number.isInteger(value) || value < 0
      )
    ) {
      return NextResponse.json(
        { error: "Physical register figures must be non-negative whole numbers." },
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

    const onlineFigures = [
      body.total_screened,
      body.total_presumptive,
      body.total_presumptive_evaluated,
      body.total_cases,
    ];

    if (
      onlineFigures.some(
        (value) => !Number.isInteger(value) || value < 0
      )
    ) {
      return NextResponse.json(
        { error: "Online reporting figures are invalid." },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin.rpc(
      "save_harmonization_submission",
      {
        p_reporting_month: `${body.reporting_month}-01`,
        p_lga_name: body.lga_name,
        p_ctw_name: body.ctw_name,

        p_total_screened: body.total_screened,
        p_total_presumptive: body.total_presumptive,
        p_total_presumptive_evaluated: body.total_presumptive_evaluated,
        p_total_cases: body.total_cases,

        p_harm_presumptive: body.harm_presumptive,
        p_notify: body.notify,
        p_diagnose: body.diagnose,

        p_status: body.status,
        p_prepared_by_name: body.prepared_by_name || "",
        p_submitted_by_name: body.submitted_by_name || "",

        // Individual records remain in the Google Sheets source.
        p_cases: [],
      }
    );

    if (error) throw error;

    return NextResponse.json({
      success: true,
      session_id: data,
      harmonized_cases: body.notify + body.diagnose,
    });
  } catch (error:any) {
    console.error("Submission failed:", error);

    return NextResponse.json(
      {
        error: error?.message || "Submission failed.",
        details: error?.details || null,
        hint: error?.hint || null,
        code: error?.code || null,
      },
      { status: 500 }
    );
  }
}