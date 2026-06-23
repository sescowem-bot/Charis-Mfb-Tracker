"use client";

import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateTime } from "@/lib/utils";
import { Upload, FileText, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import Papa from "papaparse";

const getImportStatusColor = (s: string) => ({
  processing: "bg-blue-100 text-blue-800",
  completed: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
}[s] ?? "bg-gray-100 text-gray-700");

type CSVRow = Record<string, string>;

export default function ImportsPage() {
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<CSVRow[]>([]);
  const [fileName, setFileName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: batches = [], isLoading, refetch } = useQuery({
    queryKey: ["import-batches"],
    queryFn: async () => {
      const { data } = await supabase
        .from("loan_import_batches")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20);
      return data ?? [];
    },
  });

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
        setPreview(results.data.slice(0, 5));
      },
    });
  };

  const handleImport = async () => {
    if (!fileRef.current?.files?.[0]) return;
    const file = fileRef.current.files[0];
    setImporting(true);

    Papa.parse<CSVRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data;
        const batchId = crypto.randomUUID();
        let success = 0;
        let failed = 0;
        const errors: { row: number; error: string }[] = [];

        // Insert batch record
        await supabase.from("loan_import_batches").insert({
          id: batchId,
          filename: file.name,
          total_records: rows.length,
          status: "processing",
          successful_records: 0,
          failed_records: 0,
        });

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          try {
            const { error } = await supabase.from("loans").insert({
              loan_number: row.loan_number || row["Loan Number"] || `LN-${Date.now()}-${i}`,
              customer_name: row.customer_name || row["Customer Name"] || "",
              customer_phone: row.phone || row.customer_phone || row["Phone"] || null,
              principal_amount: parseFloat(row.principal_amount || row["Principal"] || "0"),
              interest_amount: parseFloat(row.interest_amount || row["Interest"] || "0"),
              total_amount: parseFloat(row.total_amount || row["Total Amount"] || "0"),
              outstanding_balance: parseFloat(row.outstanding_balance || row["Outstanding Balance"] || "0"),
              amount_paid: parseFloat(row.amount_paid || row["Amount Paid"] || "0"),
              start_date: row.start_date || row["Start Date"] || new Date().toISOString().slice(0, 10),
              due_date: row.due_date || row["Due Date"] || new Date().toISOString().slice(0, 10),
              status: "active",
              collection_status: "current",
              repayment_frequency: "monthly",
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

        toast.success(`Import complete: ${success} records imported, ${failed} failed`);
        setImporting(false);
        setPreview([]);
        setFileName("");
        if (fileRef.current) fileRef.current.value = "";
        refetch();
      },
    });
  };

  return (
    <div className="p-6 space-y-6">
      <PageHeader title="Loan Imports" description="Upload CSV files to bulk-import loan records" />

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
        <p className="font-medium text-foreground">Drop your CSV file here or click to browse</p>
        <p className="text-sm text-muted-foreground mt-1">Supports CSV with headers: loan_number, customer_name, phone, principal_amount, due_date, etc.</p>
      </div>

      {/* Preview */}
      {preview.length > 0 && (
        <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm font-medium text-foreground">{fileName}</span>
              <span className="text-xs text-muted-foreground">— preview (first 5 rows)</span>
            </div>
            <button onClick={handleImport} disabled={importing}
              className="flex items-center gap-2 px-4 py-2 brand-gradient text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-60 transition-opacity">
              {importing ? <><Loader2 className="w-4 h-4 animate-spin" /> Importing...</> : <><Upload className="w-4 h-4" /> Import Now</>}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  {Object.keys(preview[0]).map(k => (
                    <th key={k} className="text-left px-4 py-2.5 font-medium text-muted-foreground">{k}</th>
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

      {/* Batch history */}
      <div>
        <h2 className="text-sm font-semibold text-foreground mb-4">Import History</h2>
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
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>{Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="px-5 py-3"><div className="h-4 bg-muted animate-pulse rounded" /></td>
                    ))}</tr>
                  ))
                ) : batches.map(b => (
                  <tr key={b.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                        <span className="font-medium text-foreground">{b.filename}</span>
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
                    <td className="px-5 py-3"><StatusBadge status={b.status} colorClass={getImportStatusColor(b.status)} /></td>
                  </tr>
                ))}
                {!isLoading && batches.length === 0 && (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">No imports yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
