"use client";

import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateTime, formatCurrency } from "@/lib/utils";
import { Upload, FileText, CheckCircle, XCircle, Loader2, Download, CreditCard, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import Papa from "papaparse";

const getImportStatusColor = (s: string) => ({
  processing: "bg-blue-100 text-blue-800",
  completed: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
}[s] ?? "bg-gray-100 text-gray-700");

type CSVRow = Record<string, string>;
type ImportType = "loans" | "investments";

// ── Helper: pick first truthy value from a list of possible column names ──
const col = (row: CSVRow, ...keys: string[]) =>
  keys.map(k => row[k]).find(v => v && v.trim() !== "") ?? "";

const num = (row: CSVRow, ...keys: string[]) =>
  parseFloat(col(row, ...keys) || "0") || 0;

const dateCol = (row: CSVRow, ...keys: string[]) => {
  const raw = col(row, ...keys);
  if (!raw) return new Date().toISOString().slice(0, 10);
  // handle DD/MM/YYYY
  if (raw.includes("/")) {
    const parts = raw.split("/");
    if (parts.length === 3 && parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
  }
  return raw.slice(0, 10);
};

// ── CSV template downloads ──
const LOAN_TEMPLATE_HEADERS = [
  "loan_number", "customer_name", "customer_phone",
  "principal_amount", "interest_amount", "total_amount",
  "amount_paid", "outstanding_balance",
  "start_date", "due_date", "repayment_frequency"
].join(",");

const INVESTMENT_TEMPLATE_HEADERS = [
  "investment_number", "customer_name", "customer_phone",
  "amount", "interest_rate", "duration_days",
  "start_date", "maturity_date"
].join(",");

const downloadTemplate = (type: ImportType) => {
  const headers = type === "loans" ? LOAN_TEMPLATE_HEADERS : INVESTMENT_TEMPLATE_HEADERS;
  const example = type === "loans"
    ? "\nLN-001,John Adeyemi,08012345678,500000,50000,550000,0,550000,2024-01-01,2024-12-31,monthly"
    : "\nINV-001,Mary Okonkwo,08098765432,1000000,12.5,365,2024-01-01,2024-12-31";
  const blob = new Blob([headers + example], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${type}_import_template.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

export default function ImportsPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<ImportType>("loans");
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<CSVRow[]>([]);
  const [allRows, setAllRows] = useState<CSVRow[]>([]);
  const [fileName, setFileName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: batches = [], isLoading, refetch } = useQuery({
    queryKey: ["import-batches"],
    queryFn: async () => {
      const { data } = await supabase
        .from("loan_import_batches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);
      return data ?? [];
    },
  });

  const resetFile = () => {
    setPreview([]);
    setAllRows([]);
    setFileName("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleFile = (file: File) => {
    if (!file.name.endsWith(".csv")) {
      toast.error("Please upload a CSV file");
      return;
    }
    setFileName(file.name);
    Papa.parse<CSVRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setAllRows(results.data);
        setPreview(results.data.slice(0, 5));
      },
    });
  };

  // ── LOAN IMPORT ──
  const importLoans = async (rows: CSVRow[]) => {
    const batchId = crypto.randomUUID();
    let success = 0, failed = 0;
    const errors: { row: number; error: string }[] = [];

    await supabase.from("loan_import_batches").insert({
      id: batchId,
      filename: `[LOANS] ${fileName}`,
      total_records: rows.length,
      status: "processing",
      successful_records: 0,
      failed_records: 0,
    });

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        const loanNumber = col(row, "loan_number", "Loan Number", "LOAN_NUMBER", "Loan No", "loan_no");
        if (!loanNumber) throw new Error("Missing loan_number");

        const principal = num(row, "principal_amount", "Principal", "PRINCIPAL", "Principal Amount");
        const interest = num(row, "interest_amount", "Interest", "INTEREST", "Interest Amount");
        const total = num(row, "total_amount", "Total Amount", "TOTAL", "Total") || (principal + interest);
        const outstanding = num(row, "outstanding_balance", "Outstanding Balance", "OUTSTANDING", "Balance");
        const amountPaid = num(row, "amount_paid", "Amount Paid", "PAID");

        const freq = (col(row, "repayment_frequency", "Frequency", "FREQUENCY") || "monthly")
          .toLowerCase().replace(/\s+/g, "_");
        const validFreqs = ["daily","weekly","biweekly","monthly","quarterly","bullet"];
        const repaymentFreq = validFreqs.includes(freq) ? freq : "monthly";

        const { error } = await supabase.from("loans").insert({
          loan_number: loanNumber,
          customer_name: col(row, "customer_name", "Customer Name", "CUSTOMER_NAME", "Name", "Borrower"),
          customer_phone: col(row, "customer_phone", "Phone", "PHONE", "Mobile", "phone_number") || null,
          principal_amount: principal,
          interest_amount: interest,
          total_amount: total,
          amount_paid: amountPaid,
          outstanding_balance: outstanding || (total - amountPaid),
          start_date: dateCol(row, "start_date", "Start Date", "START_DATE", "Disbursement Date"),
          due_date: dateCol(row, "due_date", "Due Date", "DUE_DATE", "Maturity Date", "End Date"),
          status: outstanding <= 0 ? "completed" : "active",
          collection_status: amountPaid > 0 && outstanding > 0 ? "partially_paid" : "current",
          repayment_frequency: repaymentFreq as "daily"|"weekly"|"biweekly"|"monthly"|"quarterly"|"bullet",
          import_batch_id: batchId,
        });
        if (error) { failed++; errors.push({ row: i + 2, error: error.message }); }
        else success++;
      } catch (e) {
        failed++;
        errors.push({ row: i + 2, error: String(e) });
      }
    }

    await supabase.from("loan_import_batches").update({
      status: failed === rows.length ? "failed" : "completed",
      successful_records: success,
      failed_records: failed,
      errors_json: errors.length ? errors : null,
    }).eq("id", batchId);

    return { success, failed, errors };
  };

  // ── INVESTMENT IMPORT ──
  const importInvestments = async (rows: CSVRow[]) => {
    const batchId = crypto.randomUUID();
    let success = 0, failed = 0;
    const errors: { row: number; error: string }[] = [];

    await supabase.from("loan_import_batches").insert({
      id: batchId,
      filename: `[INVESTMENTS] ${fileName}`,
      total_records: rows.length,
      status: "processing",
      successful_records: 0,
      failed_records: 0,
    });

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        const invNumber = col(row, "investment_number", "Investment Number", "INV_NUMBER", "Inv No", "inv_no", "Reference");
        if (!invNumber) throw new Error("Missing investment_number");

        const customerName = col(row, "customer_name", "Customer Name", "CUSTOMER", "Name", "Investor");
        const customerPhone = col(row, "customer_phone", "Phone", "PHONE", "Mobile");

        // Try to find existing customer, or create one
        let customerId: string | null = null;
        if (customerName) {
          const { data: existing } = await supabase
            .from("customers")
            .select("id")
            .ilike("full_name", customerName.trim())
            .limit(1)
            .single();

          if (existing) {
            customerId = existing.id;
          } else {
            // Auto-create customer
            const { data: newCust } = await supabase.from("customers").insert({
              customer_code: `CUS-${Date.now()}-${i}`,
              full_name: customerName.trim(),
              phone: customerPhone || "N/A",
              date_joined: new Date().toISOString().slice(0, 10),
              status: "active",
            }).select("id").single();
            customerId = newCust?.id ?? null;
          }
        }

        if (!customerId) throw new Error("Could not resolve customer");

        const amount = num(row, "amount", "Amount", "AMOUNT", "Principal", "Investment Amount");
        const rate = num(row, "interest_rate", "Interest Rate", "RATE", "Rate", "interest", "%");
        const duration = num(row, "duration_days", "Duration Days", "DURATION", "Days", "Tenor");
        const startDate = dateCol(row, "start_date", "Start Date", "START_DATE", "Value Date");
        const maturityDate = dateCol(row, "maturity_date", "Maturity Date", "MATURITY_DATE", "End Date", "Due Date");

        const today = new Date().toISOString().slice(0, 10);
        const daysToMaturity = Math.ceil(
          (new Date(maturityDate).getTime() - new Date(today).getTime()) / 86400000
        );
        const status = daysToMaturity < 0
          ? "matured"
          : daysToMaturity <= 7
          ? "maturing_soon"
          : "active";

        const { error } = await supabase.from("investments").insert({
          investment_number: invNumber,
          customer_id: customerId,
          amount,
          interest_rate: rate,
          duration_days: duration || Math.ceil((new Date(maturityDate).getTime() - new Date(startDate).getTime()) / 86400000),
          start_date: startDate,
          maturity_date: maturityDate,
          status: status as "active"|"maturing_soon"|"matured"|"renewed"|"closed",
          notes: col(row, "notes", "Notes", "NOTES", "Remarks") || null,
        });

        if (error) { failed++; errors.push({ row: i + 2, error: error.message }); }
        else success++;
      } catch (e) {
        failed++;
        errors.push({ row: i + 2, error: String(e) });
      }
    }

    await supabase.from("loan_import_batches").update({
      status: failed === rows.length ? "failed" : "completed",
      successful_records: success,
      failed_records: failed,
      errors_json: errors.length ? errors : null,
    }).eq("id", batchId);

    return { success, failed, errors };
  };

  const handleImport = async () => {
    if (!allRows.length) return;
    setImporting(true);
    try {
      const result = activeTab === "loans"
        ? await importLoans(allRows)
        : await importInvestments(allRows);

      if (result.errors.length > 0 && result.failed > 0) {
        toast.warning(`${result.success} imported, ${result.failed} failed. Check history for details.`);
      } else {
        toast.success(`✅ ${result.success} ${activeTab} imported successfully`);
      }
      queryClient.invalidateQueries({ queryKey: ["loans"] });
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-loan-stats"] });
      resetFile();
      refetch();
    } catch (e) {
      toast.error(String(e));
    } finally {
      setImporting(false);
    }
  };

  const loanBatches = batches.filter(b => b.filename.startsWith("[LOANS]") || !b.filename.startsWith("["));
  const invBatches = batches.filter(b => b.filename.startsWith("[INVESTMENTS]"));

  return (
    <div className="p-6 space-y-6">
      <PageHeader title="Data Imports" description="Bulk import loan and investment records from your core banking system" />

      {/* Info banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-4 text-sm text-blue-800">
        <p className="font-semibold mb-1">📋 How imports work</p>
        <p>Export records from your CBS (core banking system) as CSV, then upload here. Records are matched by loan/investment number — duplicates will be flagged. Download the template below to see the expected column format.</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {(["loans", "investments"] as ImportType[]).map(tab => (
          <button key={tab} onClick={() => { setActiveTab(tab); resetFile(); }}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-all border ${activeTab === tab ? "brand-gradient text-white border-transparent" : "border-border bg-card hover:bg-muted/40"}`}>
            {tab === "loans" ? <CreditCard className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
            {tab === "loans" ? "Loan Records" : "Investment Records"}
          </button>
        ))}
      </div>

      {/* Template download */}
      <div className="flex items-center justify-between px-5 py-3 bg-card border border-border rounded-xl">
        <div>
          <p className="text-sm font-medium text-foreground">
            {activeTab === "loans" ? "Loan Import Template" : "Investment Import Template"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {activeTab === "loans"
              ? "loan_number, customer_name, phone, principal_amount, interest_amount, total_amount, amount_paid, outstanding_balance, start_date, due_date, repayment_frequency"
              : "investment_number, customer_name, phone, amount, interest_rate, duration_days, start_date, maturity_date"}
          </p>
        </div>
        <button onClick={() => downloadTemplate(activeTab)}
          className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm font-medium hover:bg-muted/40 transition-colors flex-shrink-0 ml-4">
          <Download className="w-4 h-4" /> Download Template
        </button>
      </div>

      {/* Upload zone */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
        onClick={() => fileRef.current?.click()}
        className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-all ${dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/40 hover:bg-muted/30"}`}
      >
        <input ref={fileRef} type="file" accept=".csv" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
        <p className="font-medium text-foreground">
          Drop your {activeTab === "loans" ? "loan" : "investment"} CSV file here or click to browse
        </p>
        <p className="text-sm text-muted-foreground mt-1">Only .csv files accepted</p>
      </div>

      {/* Preview */}
      {preview.length > 0 && (
        <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">{fileName}</span>
              <span className="text-xs text-muted-foreground">— {allRows.length} rows · preview shows first 5</span>
            </div>
            <div className="flex gap-2">
              <button onClick={resetFile} className="px-3 py-1.5 border border-border rounded-lg text-xs font-medium hover:bg-muted/40">
                Cancel
              </button>
              <button onClick={handleImport} disabled={importing}
                className="flex items-center gap-2 px-4 py-2 brand-gradient text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-60">
                {importing
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Importing {allRows.length} records...</>
                  : <><Upload className="w-4 h-4" /> Import {allRows.length} Records</>}
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  {Object.keys(preview[0]).map(k => (
                    <th key={k} className="text-left px-4 py-2.5 font-medium text-muted-foreground whitespace-nowrap">{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {preview.map((row, i) => (
                  <tr key={i} className="hover:bg-muted/20">
                    {Object.values(row).map((v, j) => (
                      <td key={j} className="px-4 py-2.5 text-foreground max-w-32 truncate">{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import history */}
      {[
        { label: "Loan Import History", data: activeTab === "loans" ? loanBatches : invBatches }
      ].map(({ label, data }) => (
        <div key={label}>
          <h2 className="text-sm font-semibold text-foreground mb-4">{label}</h2>
          <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Filename</th>
                    <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Total</th>
                    <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Success</th>
                    <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Failed</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Date</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <tr key={i}>{Array.from({ length: 6 }).map((_, j) => (
                        <td key={j} className="px-5 py-3"><div className="h-4 bg-muted animate-pulse rounded" /></td>
                      ))}</tr>
                    ))
                  ) : data.map(b => (
                    <tr key={b.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                          <span className="font-medium text-foreground">
                            {b.filename.replace(/^\[(LOANS|INVESTMENTS)\] /, "")}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-right text-foreground">{b.total_records}</td>
                      <td className="px-5 py-3 text-right">
                        <span className="flex items-center justify-end gap-1 text-success">
                          <CheckCircle className="w-3.5 h-3.5" /> {b.successful_records}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <span className="flex items-center justify-end gap-1 text-destructive">
                          <XCircle className="w-3.5 h-3.5" /> {b.failed_records}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{formatDateTime(b.created_at)}</td>
                      <td className="px-5 py-3">
                        <StatusBadge status={b.status} colorClass={getImportStatusColor(b.status)} />
                      </td>
                    </tr>
                  ))}
                  {!isLoading && data.length === 0 && (
                    <tr><td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">No imports yet</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
