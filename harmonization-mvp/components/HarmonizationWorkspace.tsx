"use client";

import { useEffect, useMemo, useState } from "react";

type Summary = {
  lga: string;
  ctw: string;
  screened: number;
  presumptive: number;
  presumptive_evaluated: number;
  cases: number;
};

type CaseRecord = {
  commtb_id: string;
  surname: string;
  othernames: string;
  age: string;
  gender: string;
  state_name: string;
  lga_name: string;
  ward_name: string;
  presumptive: string;
  test_result: string;
  intervention_type: string;
  ctw_name: string;
  date_created: string;
};

type Facility = {
  facility_name: string;
  lga: string;
  state: string;
  ward: string;
};

type FacilityRecord = {
  record_id: string;
  facility_name: string;
  ward_name: string;
  total_presumptive: number;
  total_cases: number;
};

const PAGE_SIZE = 10;

function getMonthKey(value: string): string {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return `${date.getFullYear()}-${String(
    date.getMonth() + 1
  ).padStart(2, "0")}`;
}

function textValue(value: unknown): string {
  return value === null || value === undefined
    ? ""
    : String(value).trim();
}

export default function HarmonizationWorkspace() {
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [lgas, setLgas] = useState<string[]>([]);
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);

  const [lga, setLga] = useState("");
  const [ctw, setCtw] = useState("");
  const [month, setMonth] = useState("");

  const [registerPresumptive, setRegisterPresumptive] = useState("");
  const [notify, setNotify] = useState("");
  const [diagnose, setDiagnose] = useState("");

  const [preparedBy, setPreparedBy] = useState("");
  const [submittedBy, setSubmittedBy] = useState("");

  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Facility harmonization (Page 2)
  const [activePage, setActivePage] = useState<"page1" | "page2">("page1");
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [selectedFacility, setSelectedFacility] = useState("");
  const [facilityPresumptive, setFacilityPresumptive] = useState("");
  const [facilityCases, setFacilityCases] = useState("");
  const [facilityRecords, setFacilityRecords] = useState<FacilityRecord[]>([]);
  const [facilityPreparedBy, setFacilityPreparedBy] = useState("");
  const [facilitySubmittedBy, setFacilitySubmittedBy] = useState("");

  const harmonizedCases =
    (Number(notify) || 0) + (Number(diagnose) || 0);

  async function loadAggregation(selectedMonth: string) {
    const response = await fetch(
      `/api/aggregation?month=${encodeURIComponent(selectedMonth)}`,
      { cache: "no-store" }
    );

    const json = await response.json();

    if (!response.ok || !json.success) {
      throw new Error(json.error || "Unable to load aggregation data.");
    }

    setSummaries(json.data || []);
  }

  async function loadFacilities(selectedLga: string) {
    if (!selectedLga) {
      setFacilities([]);
      setSelectedFacility("");
      return;
    }

    try {
      const response = await fetch(
        `/api/facility-reference?lga=${encodeURIComponent(selectedLga)}`,
        { cache: "no-store" }
      );
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || "Unable to load facilities.");
      }
      setFacilities(json.facilities || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load facilities.");
    }
  }

  async function loadFacilityRecords() {
    if (!month || !lga || !ctw) {
      setFacilityRecords([]);
      setFacilityPreparedBy("");
      setFacilitySubmittedBy("");
      return;
    }

    try {
      const response = await fetch(
        `/api/facility-harmonization?month=${encodeURIComponent(month)}&lga=${encodeURIComponent(lga)}&ctw=${encodeURIComponent(ctw)}`,
        { cache: "no-store" }
      );
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || "Unable to load saved facility records.");
      }
      setFacilityRecords(json.records || []);
      setFacilityPreparedBy(json.session?.prepared_by_name || "");
      setFacilitySubmittedBy(json.session?.submitted_by_name || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load facility records.");
    }
  }

  function chooseFacility(value: string) {
    setSelectedFacility(value);
    const existing = facilityRecords.find((item) => item.facility_name === value);
    setFacilityPresumptive(existing ? String(existing.total_presumptive) : "");
    setFacilityCases(existing ? String(existing.total_cases) : "");
  }

  async function saveFacilityRecord() {
    setError("");
    setMessage("");
    if (!month || !lga || !ctw) {
      setError("Please select a reporting month, LGA and CTW.");
      return;
    }
    if (!selectedFacility) {
      setError("Please select a facility.");
      return;
    }
    if (facilityPresumptive.trim() === "" || facilityCases.trim() === "") {
      setError("Please enter both presumptive and cases figures.");
      return;
    }

    const presumptive = Number(facilityPresumptive);
    const casesCount = Number(facilityCases);
    if (!Number.isInteger(presumptive) || presumptive < 0 ||
        !Number.isInteger(casesCount) || casesCount < 0) {
      setError("Figures must be non-negative whole numbers.");
      return;
    }

    const facility = facilities.find((item) => item.facility_name === selectedFacility);
    if (!facility) {
      setError("The selected facility could not be found in the LGA facility list.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/facility-harmonization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_facility",
          reporting_month: month,
          lga_name: lga,
          ctw_name: ctw,
          facility_name: facility.facility_name,
          ward_name: facility.ward,
          total_presumptive: presumptive,
          total_cases: casesCount,
        }),
      });
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || "Unable to save facility record.");
      }
      await loadFacilityRecords();
      setMessage(`${facility.facility_name} saved successfully.`);
      setSelectedFacility("");
      setFacilityPresumptive("");
      setFacilityCases("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save facility record.");
    } finally {
      setLoading(false);
    }
  }

  async function submitFacilitySession(status: "draft" | "submitted") {
    setError("");
    setMessage("");
    if (!month || !lga || !ctw) {
      setError("Please select a reporting month, LGA and CTW.");
      return;
    }
    if (status === "submitted" && facilityRecords.length === 0) {
      setError("Please save at least one facility record before submitting.");
      return;
    }
    if (status === "submitted" &&
        (!facilityPreparedBy.trim() || !facilitySubmittedBy.trim())) {
      setError("Please enter both Prepared by and Submitted by names.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/facility-harmonization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_session",
          reporting_month: month,
          lga_name: lga,
          ctw_name: ctw,
          prepared_by_name: facilityPreparedBy.trim(),
          submitted_by_name: facilitySubmittedBy.trim(),
          status,
        }),
      });
      const json = await response.json();
      if (!response.ok || !json.success) {
        throw new Error(json.error || "Unable to save facility harmonization.");
      }
      setMessage(status === "draft"
        ? "Facility harmonization draft saved successfully."
        : `Facility harmonization submitted successfully. Reference: ${json.session_id}`);
      await loadFacilityRecords();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to submit facility harmonization.");
    } finally {
      setLoading(false);
    }
  }

  async function loadSource() {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const [sourceResponse, aggregationResponse, referenceResponse] =
        await Promise.all([
          fetch("/api/source-data", { cache: "no-store" }),
          fetch("/api/aggregation", { cache: "no-store" }),
          fetch("/api/reference-data", { cache: "no-store" }),
        ]);

      const sourceJson = await sourceResponse.json();
      const aggregationJson = await aggregationResponse.json();
      const referenceJson = await referenceResponse.json();

      if (!sourceResponse.ok || !sourceJson.success) {
        throw new Error("Unable to load individual source records.");
      }

      if (!aggregationResponse.ok || !aggregationJson.success) {
        throw new Error("Unable to load online reporting figures.");
      }

      if (!referenceResponse.ok || !referenceJson.success) {
        throw new Error("Unable to load LGA reference data.");
      }

      const mappedCases: CaseRecord[] = (
        sourceJson.cleanedData || []
      ).map((row: Record<string, unknown>) => ({
        commtb_id: textValue(row["CommTB ID"]),
        surname: textValue(row["Surname"]),
        othernames: textValue(row["Othernames"]),
        age: textValue(row["Age"]),
        gender: textValue(row["Gender"]),
        state_name: textValue(row["State"]),
        lga_name: textValue(row["LGA"]),
        ward_name: textValue(row["Ward"]),
        presumptive: textValue(row["Presumptive"]),
        test_result: textValue(row["Test Result"]),
        intervention_type: textValue(row["Intervention Type"]),
        ctw_name: textValue(row["CTW"]),
        date_created: textValue(row["Date Created"]),
      }));

      setCases(mappedCases);
      setLgas(referenceJson.lgas || []);
      setAvailableMonths(aggregationJson.availableMonths || []);

      const initialMonth = aggregationJson.selectedMonth || "";

      setMonth(initialMonth);
      setSummaries(aggregationJson.data || []);

      setMessage(
        `Source data loaded successfully. ${mappedCases.length.toLocaleString()} individual records available.`
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to load source data."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSource();
  }, []);

  useEffect(() => {
    void loadFacilities(lga);
  }, [lga]);

  useEffect(() => {
    void loadFacilityRecords();
  }, [month, lga, ctw]);

  const ctwOptions = useMemo(
    () => summaries.filter((item) => item.lga === lga),
    [summaries, lga]
  );

  const summary = ctwOptions.find((item) => item.ctw === ctw);

  const ctwCases = useMemo(
    () =>
      cases.filter(
        (item) =>
          getMonthKey(item.date_created) === month &&
          item.lga_name.toLowerCase() === lga.toLowerCase() &&
          item.ctw_name.toLowerCase() === ctw.toLowerCase()
      ),
    [cases, month, lga, ctw]
  );

  const filteredCases = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return ctwCases;

    return ctwCases.filter((item) =>
      [
        item.commtb_id,
        item.surname,
        item.othernames,
        item.age,
        item.gender,
        item.state_name,
        item.lga_name,
        item.ward_name,
        item.presumptive,
        item.test_result,
        item.intervention_type,
        item.ctw_name,
      ].some((value) => value.toLowerCase().includes(query))
    );
  }, [ctwCases, search]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredCases.length / PAGE_SIZE)
  );

  const paginatedCases = filteredCases.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  function chooseLga(value: string) {
    setLga(value);
    setCtw("");
    setSelectedFacility("");
    setFacilityPresumptive("");
    setFacilityCases("");
    setRegisterPresumptive("");
    setNotify("");
    setDiagnose("");
    setSearch("");
    setCurrentPage(1);
    setMessage("");
    setError("");
  }

  function chooseCtw(value: string) {
    setCtw(value);
    setSelectedFacility("");
    setFacilityPresumptive("");
    setFacilityCases("");
    setRegisterPresumptive("");
    setNotify("");
    setDiagnose("");
    setSearch("");
    setCurrentPage(1);
    setMessage("");
    setError("");
  }

  async function chooseMonth(value: string) {
    setMonth(value);
    setLga("");
    setCtw("");
    setSelectedFacility("");
    setFacilityPresumptive("");
    setFacilityCases("");
    setRegisterPresumptive("");
    setNotify("");
    setDiagnose("");
    setSearch("");
    setCurrentPage(1);
    setMessage("");
    setError("");

    setLoading(true);

    try {
      await loadAggregation(value);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to load selected month."
      );
    } finally {
      setLoading(false);
    }
  }

  async function submit(status: "draft" | "submitted") {
    setError("");
    setMessage("");

    if (!summary) {
      setError("Please select a reporting month, LGA and CTW.");
      return;
    }

    const inputs = [
      registerPresumptive,
      notify,
      diagnose,
    ];

    if (
      status === "submitted" &&
      inputs.some((value) => value.trim() === "")
    ) {
      setError(
        "Please enter Register Presumptive, Notify and Diagnose figures."
      );
      return;
    }

    if (
      inputs.some(
        (value) =>
          value.trim() !== "" &&
          (!Number.isInteger(Number(value)) || Number(value) < 0)
      )
    ) {
      setError("Physical register figures must be non-negative whole numbers.");
      return;
    }

    if (
      status === "submitted" &&
      (!preparedBy.trim() || !submittedBy.trim())
    ) {
      setError("Please enter both Prepared by and Submitted by names.");
      return;
    }

    const payload = {
      reporting_month: month,
      lga_name: lga,
      ctw_name: ctw,

      total_screened: summary.screened,
      total_presumptive: summary.presumptive,
      total_presumptive_evaluated: summary.presumptive_evaluated,
      total_cases: summary.cases,

      harm_presumptive: Number(registerPresumptive) || 0,
      notify: Number(notify) || 0,
      diagnose: Number(diagnose) || 0,

      prepared_by_name: preparedBy.trim(),
      submitted_by_name: submittedBy.trim(),

      status,
    };

    setLoading(true);

    try {
      const response = await fetch("/api/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const json = await response.json();

      if (!response.ok || !json.success) {
        throw new Error(json.error || "Submission failed.");
      }

      setMessage(
        status === "draft"
          ? `Draft saved successfully. Reference: ${json.session_id}`
          : `Harmonization submitted successfully. Reference: ${json.session_id}`
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to save harmonization."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container">
      <header className="topbar">
        <div>
          <div className="brand">Harmonization Workspace</div>
          <div className="subtle">
            CommTB · Monthly field harmonization
          </div>
        </div>

        <button
          className="btn btn-secondary"
          onClick={() => void loadSource()}
          disabled={loading}
        >
          {loading ? "Working..." : "Refresh source data"}
        </button>
      </header>

      <div className="actions" style={{ display: "flex", gap: 10, marginBottom: 16 }}>
        <button
          className={activePage === "page1" ? "btn btn-primary" : "btn btn-secondary"}
          onClick={() => { setActivePage("page1"); setMessage(""); setError(""); }}
        >
          Page 1 · CTW harmonization
        </button>
        <button
          className={activePage === "page2" ? "btn btn-primary" : "btn btn-secondary"}
          onClick={() => { setActivePage("page2"); setMessage(""); setError(""); }}
        >
          Page 2 · Facility harmonization
        </button>
      </div>

      {message && <div className="notice">{message}</div>}
      {error && <div className="notice error">{error}</div>}

      {/* SECTION 1: REPORTING DETAILS */}
      <section className="panel">
        <h2>1. Reporting details</h2>

        <div className="grid">
          <div className="field">
            <label htmlFor="month">Reporting month</label>
            <select
              id="month"
              value={month}
              onChange={(e) => void chooseMonth(e.target.value)}
            >
              <option value="">Select month</option>
              {availableMonths.map((item) => (
                <option key={item} value={item}>
                  {new Date(`${item}-01T00:00:00`).toLocaleDateString(
                    "en-GB",
                    { month: "long", year: "numeric" }
                  )}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="lga">LGA</label>
            <select
              id="lga"
              value={lga}
              onChange={(e) => chooseLga(e.target.value)}
              disabled={!month}
            >
              <option value="">Select LGA</option>
              {lgas.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="ctw">CTW</label>
            <select
              id="ctw"
              value={ctw}
              onChange={(e) => chooseCtw(e.target.value)}
              disabled={!lga}
            >
              <option value="">Select CTW</option>
              {ctwOptions.map((item) => (
                <option key={item.ctw} value={item.ctw}>
                  {item.ctw}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {activePage === "page1" && summary && (
        <>
          {/* SECTION 2: ONLINE FIGURES */}
          <section className="panel">
            <h2>2. Online reporting figures</h2>

            <div className="metrics">
              <div className="metric">
                <div className="subtle">Total screened</div>
                <div className="value">
                  {summary.screened.toLocaleString()}
                </div>
              </div>

              <div className="metric">
                <div className="subtle">Total presumptive</div>
                <div className="value">
                  {summary.presumptive.toLocaleString()}
                </div>
              </div>

              <div className="metric">
                <div className="subtle">Presumptive evaluated</div>
                <div className="value">
                  {summary.presumptive_evaluated.toLocaleString()}
                </div>
              </div>

              <div className="metric">
                <div className="subtle">Positive cases</div>
                <div className="value">
                  {summary.cases.toLocaleString()}
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 3: PHYSICAL REGISTER */}
          <section className="panel">
            <h2>3. Physical register figures</h2>

            <div className="grid">
              <div className="field">
                <label htmlFor="registerPresumptive">
                  Register presumptive
                </label>
                <input
                  id="registerPresumptive"
                  type="number"
                  min="0"
                  step="1"
                  value={registerPresumptive}
                  onChange={(e) =>
                    setRegisterPresumptive(e.target.value)
                  }
                  placeholder="Enter register presumptive"
                />
              </div>

              <div className="field">
                <label htmlFor="notify">Notify</label>
                <input
                  id="notify"
                  type="number"
                  min="0"
                  step="1"
                  value={notify}
                  onChange={(e) => setNotify(e.target.value)}
                  placeholder="Enter notify figure"
                />
              </div>

              <div className="field">
                <label htmlFor="diagnose">Diagnose</label>
                <input
                  id="diagnose"
                  type="number"
                  min="0"
                  step="1"
                  value={diagnose}
                  onChange={(e) => setDiagnose(e.target.value)}
                  placeholder="Enter diagnose figure"
                />
              </div>

              <div className="field">
                <label>Harmonized cases</label>
                <div className="metric">
                  <div className="value">
                    {harmonizedCases.toLocaleString()}
                  </div>
                  <div className="subtle">
                    Automatically calculated: Notify + Diagnose
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 4: INDIVIDUAL CASE RECORDS */}
          <section className="panel">
            <h2>
              4. Individual case review
              <span className="subtle">
                {" "}({ctwCases.length.toLocaleString()} source records)
              </span>
            </h2>

            <p className="subtle">
              These records are automatically retrieved from the online
              reporting line list for the selected month, LGA and CTW.
            </p>

            <div className="field">
              <label htmlFor="caseSearch">Search individual records</label>
              <input
                id="caseSearch"
                type="search"
                placeholder="Search CommTB ID, surname, othernames, ward, result..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>

            {filteredCases.length === 0 ? (
              <p className="subtle">
                {ctwCases.length === 0
                  ? "No individual records were found for this month, LGA and CTW."
                  : "No records match your search."}
              </p>
            ) : (
              <>
                <div
                  style={{
                    overflowX: "auto",
                    width: "100%",
                    marginTop: 16,
                  }}
                >
                  <table
                    style={{
                      width: "100%",
                      minWidth: "1450px",
                      borderCollapse: "collapse",
                      fontSize: "13px",
                    }}
                  >
                    <thead>
                      <tr>
                        {[
                          "CommTB ID",
                          "Surname",
                          "Othernames",
                          "Age",
                          "Gender",
                          "State",
                          "LGA",
                          "Ward",
                          "Presumptive",
                          "Test Result",
                          "Intervention Type",
                          "CTW",
                        ].map((heading) => (
                          <th
                            key={heading}
                            style={{
                              padding: "12px 10px",
                              textAlign: "left",
                              borderBottom: "1px solid #ddd",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {paginatedCases.map((item, index) => (
                        <tr
                          key={`${item.commtb_id}-${index}`}
                          style={{
                            borderBottom: "1px solid #eee",
                          }}
                        >
                          {[
                            item.commtb_id,
                            item.surname,
                            item.othernames,
                            item.age,
                            item.gender,
                            item.state_name,
                            item.lga_name,
                            item.ward_name,
                            item.presumptive,
                            item.test_result,
                            item.intervention_type,
                            item.ctw_name,
                          ].map((value, columnIndex) => (
                            <td
                              key={columnIndex}
                              style={{
                                padding: "11px 10px",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {value || "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div
                  className="actions"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginTop: 16,
                  }}
                >
                  <span className="subtle">
                    Showing{" "}
                    {(currentPage - 1) * PAGE_SIZE + 1}–
                    {Math.min(
                      currentPage * PAGE_SIZE,
                      filteredCases.length
                    )}{" "}
                    of {filteredCases.length.toLocaleString()} records
                  </span>

                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      className="btn btn-secondary"
                      disabled={currentPage === 1}
                      onClick={() =>
                        setCurrentPage((page) => Math.max(1, page - 1))
                      }
                    >
                      Previous
                    </button>

                    <span style={{ alignSelf: "center" }}>
                      {currentPage} / {totalPages}
                    </span>

                    <button
                      className="btn btn-secondary"
                      disabled={currentPage >= totalPages}
                      onClick={() =>
                        setCurrentPage((page) =>
                          Math.min(totalPages, page + 1)
                        )
                      }
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* SECTION 5: SUBMISSION */}
          <section className="panel">
            <h2>5. Submission details</h2>

            <div className="grid">
              <div className="field">
                <label htmlFor="preparedBy">Prepared by</label>
                <input
                  id="preparedBy"
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  placeholder="Enter name of person who prepared the report"
                />
              </div>

              <div className="field">
                <label htmlFor="submittedBy">Submitted by</label>
                <input
                  id="submittedBy"
                  value={submittedBy}
                  onChange={(e) => setSubmittedBy(e.target.value)}
                  placeholder="Enter name of person submitting the report"
                />
              </div>
            </div>

            <div className="actions">
              <button
                className="btn btn-secondary"
                onClick={() => void submit("draft")}
                disabled={loading}
              >
                Save draft
              </button>

              <button
                className="btn btn-primary"
                onClick={() => void submit("submitted")}
                disabled={loading}
              >
                {loading ? "Processing..." : "Submit harmonization"}
              </button>
            </div>
          </section>
        </>
      )}

      {activePage === "page2" && (
        <>
          {!month || !lga || !ctw ? (
            <section className="panel">
              <h2>Facility harmonization</h2>
              <p className="subtle">Select a reporting month, LGA and CTW above to begin facility-level harmonization.</p>
            </section>
          ) : (
            <>
              <section className="panel">
                <h2>1. Facility entry</h2>
                <p className="subtle">Record the physical register figures for each facility used by the selected CTW. The ward is populated from the facility reference list.</p>
                <div className="grid">
                  <div className="field">
                    <label htmlFor="facilitySelect">Facility</label>
                    <select id="facilitySelect" value={selectedFacility} onChange={(e) => chooseFacility(e.target.value)}>
                      <option value="">Select facility</option>
                      {facilities.map((item) => <option key={item.facility_name} value={item.facility_name}>{item.facility_name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>Ward</label>
                    <input value={facilities.find((item) => item.facility_name === selectedFacility)?.ward || ""} readOnly placeholder="Automatically populated from facility" />
                  </div>
                  <div className="field">
                    <label htmlFor="facilityPresumptive">Total presumptive</label>
                    <input id="facilityPresumptive" type="number" min="0" step="1" value={facilityPresumptive} onChange={(e) => setFacilityPresumptive(e.target.value)} placeholder="Enter total presumptive" />
                  </div>
                  <div className="field">
                    <label htmlFor="facilityCases">Total cases</label>
                    <input id="facilityCases" type="number" min="0" step="1" value={facilityCases} onChange={(e) => setFacilityCases(e.target.value)} placeholder="Enter total cases" />
                  </div>
                </div>
                <div className="actions">
                  <button className="btn btn-primary" onClick={() => void saveFacilityRecord()} disabled={loading || facilities.length === 0}>
                    {loading ? "Saving..." : "Save facility record"}
                  </button>
                </div>
                {facilities.length === 0 && <p className="subtle">No facilities were found for this LGA in the facility reference sheet.</p>}
              </section>

              <section className="panel">
                <h2>2. Recorded facilities</h2>
                {facilityRecords.length === 0 ? (
                  <p className="subtle">No facility records have been saved for this CTW and reporting month.</p>
                ) : (
                  <div style={{ overflowX: "auto", width: "100%" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "14px" }}>
                      <thead><tr>{["Facility", "Ward", "Total presumptive", "Total cases", "Action"].map((heading) => <th key={heading} style={{ textAlign: "left", padding: "12px 10px", borderBottom: "1px solid #ddd" }}>{heading}</th>)}</tr></thead>
                      <tbody>
                        {facilityRecords.map((item) => (
                          <tr key={item.record_id} style={{ borderBottom: "1px solid #eee" }}>
                            <td style={{ padding: "11px 10px" }}>{item.facility_name}</td>
                            <td style={{ padding: "11px 10px" }}>{item.ward_name}</td>
                            <td style={{ padding: "11px 10px" }}>{item.total_presumptive.toLocaleString()}</td>
                            <td style={{ padding: "11px 10px" }}>{item.total_cases.toLocaleString()}</td>
                            <td style={{ padding: "11px 10px" }}><button className="btn btn-secondary" onClick={() => chooseFacility(item.facility_name)}>Edit figures</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="metrics" style={{ marginTop: 18 }}>
                  <div className="metric"><div className="subtle">Facilities recorded</div><div className="value">{facilityRecords.length.toLocaleString()}</div></div>
                  <div className="metric"><div className="subtle">Total presumptive</div><div className="value">{facilityRecords.reduce((sum, item) => sum + item.total_presumptive, 0).toLocaleString()}</div></div>
                  <div className="metric"><div className="subtle">Total cases</div><div className="value">{facilityRecords.reduce((sum, item) => sum + item.total_cases, 0).toLocaleString()}</div></div>
                </div>
              </section>

              <section className="panel">
                <h2>3. Submission details</h2>
                <div className="grid">
                  <div className="field">
                    <label htmlFor="facilityPreparedBy">Prepared by</label>
                    <input id="facilityPreparedBy" value={facilityPreparedBy} onChange={(e) => setFacilityPreparedBy(e.target.value)} placeholder="Enter preparer's name" />
                  </div>
                  <div className="field">
                    <label htmlFor="facilitySubmittedBy">Submitted by</label>
                    <input id="facilitySubmittedBy" value={facilitySubmittedBy} onChange={(e) => setFacilitySubmittedBy(e.target.value)} placeholder="Enter submitter's name" />
                  </div>
                </div>
                <div className="actions">
                  <button className="btn btn-secondary" onClick={() => void submitFacilitySession("draft")} disabled={loading}>Save draft</button>
                  <button className="btn btn-primary" onClick={() => void submitFacilitySession("submitted")} disabled={loading}>{loading ? "Processing..." : "Submit facility harmonization"}</button>
                </div>
              </section>
            </>
          )}
        </>
      )}

      <p className="subtle">
        Online figures are retrieved from the source reporting data.
        Differences between online figures and physical register figures
        do not prevent submission.
      </p>
    </main>
  );
}