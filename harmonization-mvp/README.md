# Harmonization MVP (starter)

A Next.js starter for the CommTB Harmonization workflow:
- reads CTW summary, CommTB line list and facility reference data from Google Sheets;
- displays CTW totals and individual cases;
- allows corrected names, facility assignment and verification;
- saves drafts/submissions through a Supabase RPC.

## Important status

This is a development starter, not yet production-ready. It is **not connected** to your Google Sheet or Supabase until you configure credentials and run the SQL. Do not use real health/case data until authentication, officer-to-LGA authorisation, access logging, privacy review, backups and deployment secrets have been configured.

## 1. Requirements

- Node.js 20 or later
- A Google Cloud project with Google Sheets API enabled
- A Google service account with read-only access to the source spreadsheet
- A Supabase project

## 2. Configure Google Sheets

1. Enable the Google Sheets API in Google Cloud.
2. Create a service account and private key.
3. Share the source spreadsheet with the service account email as a Viewer.
4. Copy `.env.example` to `.env.local`.
5. Set `GOOGLE_SHEET_ID`, the service account credentials and the exact tab names/ranges.

Expected headers:
- Summary: `CTW`, `LGA`, `total_screened`, `total_presumptive`, `total_cases`
- Line list: `CommTB ID`, `Surname`, `Othernames`, `Age`, `Gender`, `State`, `LGA`, `Ward`, `Presumptive`, `Test Method`, `Test Result`, `Intervention Type`, `CTW`, `Date Created`
- Facilities: `FACILITY NAME`, `FACILITY TYPE`, `LGA`, `STATE NAME`, `WARD`

Adjust the range variables to your actual tab names. Range names containing spaces should be quoted as required by Google Sheets A1 notation, e.g. `'CTW Summary'!A1:E`.

## 3. Configure Supabase

1. Create a Supabase project.
2. Open SQL Editor and run `supabase/schema.sql`.
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to `.env.local`.
4. Keep the service-role key server-only. Never prefix it with `NEXT_PUBLIC_`.

## 4. Run locally

```bash
npm install
cp .env.example .env.local
# Edit .env.local with your own credentials
npm run dev
```

Open http://localhost:3000.

## 5. Known items to complete before production

- Add Supabase Auth login and server-side verification.
- Add user profiles and permitted LGA assignments; reject unauthorised LGA access on the server.
- Add a source sync job that persists snapshots to `source_cases`, `ctw_monthly_summary`, and `facilities`. The current `/api/source-data` endpoint reads Sheets live and is a first integration test, not a durable sync pipeline.
- Change the interface to query the database rather than expose source data through an unauthenticated endpoint.
- Confirm the reporting-month business rule. Current UI filters line-list records by selected LGA and CTW and does not yet filter cases by `Date Created` month; confirm whether the monthly source sheet is already scoped to the desired month.
- Add robust facility ID resolution and handle facilities whose names are duplicated across LGAs.
- Add duplicate-submit and concurrent-edit handling; preserve submission revision history.
- Verify that the `CommTB ID` is unique in the complete current source snapshot.
- Add import job status, retries, monitoring, and safe handling of partial/empty source refreshes.
- Add data-retention, audit, backup, consent/authorisation and privacy controls appropriate for health data.
- Do not deploy with real case data until the above security work is completed.

## 6. Architecture

Google Sheets (read-only source) -> server-side import/sync -> Supabase PostgreSQL -> authenticated Next.js UI -> atomic submission RPC -> optional reporting export.

The first development step is to configure a test copy of the workbook and verify that all three tabs load with the expected headers.
