"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { formatCurrency, formatDate, getLoanStatusColor, getCollectionStatusColor } from "@/lib/utils";
import { Search, Plus, X, DollarSign, FileDown } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/lib/supabase/types";

type Loan = Tables<"loans">;

function RecordPaymentModal({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  const mutation = useMutation({
    mutationFn: async () => {
      const amt = parseFloat(amount);
      if (!amt || amt <= 0) throw new Error("Enter a valid amount");
      const { error } = await supabase.from("repayments").insert({
        loan_id: loan.id,
        amount: amt,
        method,
        reference: reference || null,
        notes: notes || null,
        payment_date: new Date().toISOString().slice(0, 10),
      });
      if (error) throw error;
      // Update loan
      const newPaid = loan.amount_paid + amt;
      const newBalance = Math.max(0, loan.outstanding_balance - amt);
      await supabase.from("loans").update({
        amount_paid: newPaid,
        outstanding_balance: newBalance,
        status: newBalance === 0 ? "completed" : loan.status,
        collection_status: newBalance === 0 ? "fully_paid" : "partially_paid",
      }).eq("id", loan.id);
    },
    onSuccess: () => {
      toast.success("Payment recorded successfully");
      queryClient.invalidateQueries({ queryKey: ["loans"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-loan-stats"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card rounded-xl shadow-xl w-full max-w-md border border-border">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div>
            <h2 className="font-semibold text-foreground">Record Payment</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{loan.loan_number} · {loan.customer_name}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="bg-muted/40 rounded-lg p-3 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Outstanding</span>
            <span className="font-bold text-destructive">{formatCurrency(loan.outstanding_balance)}</span>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Amount (₦)</label>
            <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
              placeholder="0.00" max={loan.outstanding_balance}
              className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Payment Method</label>
            <select value={method} onChange={e => setMethod(e.target.value)}
              className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
              <option value="cash">Cash</option>
              <option value="transfer">Bank Transfer</option>
              <option value="pos">POS</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Reference (optional)</label>
            <input type="text" value={reference} onChange={e => setReference(e.target.value)}
              placeholder="Transaction reference"
              className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Notes (optional)</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
              className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none" />
          </div>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-border">
          <button onClick={onClose} className="flex-1 py-2.5 border border-border rounded-lg text-sm font-medium hover:bg-muted/40 transition-colors">Cancel</button>
          <button onClick={() => mutation.mutate()} disabled={mutation.isPending}
            className="flex-1 py-2.5 brand-gradient text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-60 transition-opacity">
            {mutation.isPending ? "Saving..." : "Record Payment"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LoansPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);

  const { data: loans = [], isLoading } = useQuery({
    queryKey: ["loans"],
    queryFn: async () => {
      const { data } = await supabase.from("loans").select("*").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const filtered = loans.filter(l => {
    const matchSearch = l.customer_name.toLowerCase().includes(search.toLowerCase()) ||
      l.loan_number.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all" || l.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="p-6">
      <PageHeader title="Loans" description={`${loans.length} total loans`}>
        <button className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm font-medium hover:bg-muted/40 transition-colors">
          <FileDown className="w-4 h-4" /> Export
        </button>
        <button className="flex items-center gap-2 px-4 py-2 brand-gradient text-white rounded-lg text-sm font-medium hover:opacity-90 transition-opacity">
          <Plus className="w-4 h-4" /> Add Loan
        </button>
      </PageHeader>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by name or loan number..."
            className="w-full pl-9 pr-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-card"
          />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-card min-w-36">
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="due_today">Due Today</option>
          <option value="due_tomorrow">Due Tomorrow</option>
          <option value="overdue">Overdue</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Loan #</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Principal</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Outstanding</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Due Date</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Status</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Collection</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-muted-foreground">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 8 }).map((_, j) => (
                      <td key={j} className="px-5 py-3"><div className="h-4 bg-muted animate-pulse rounded" /></td>
                    ))}
                  </tr>
                ))
              ) : filtered.map(loan => (
                <tr key={loan.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-5 py-3 font-mono text-xs text-foreground font-medium">{loan.loan_number}</td>
                  <td className="px-5 py-3">
                    <div>
                      <p className="font-medium text-foreground">{loan.customer_name}</p>
                      {loan.customer_phone && <p className="text-xs text-muted-foreground">{loan.customer_phone}</p>}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right text-foreground">{formatCurrency(loan.principal_amount)}</td>
                  <td className="px-5 py-3 text-right font-semibold text-foreground">{formatCurrency(loan.outstanding_balance)}</td>
                  <td className="px-5 py-3 text-muted-foreground">{formatDate(loan.due_date)}</td>
                  <td className="px-5 py-3"><StatusBadge status={loan.status} colorClass={getLoanStatusColor(loan.status)} /></td>
                  <td className="px-5 py-3"><StatusBadge status={loan.collection_status} colorClass={getCollectionStatusColor(loan.collection_status)} /></td>
                  <td className="px-5 py-3 text-center">
                    {loan.status !== "completed" && (
                      <button onClick={() => setSelectedLoan(loan)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-primary/10 text-primary text-xs font-medium hover:bg-primary/20 transition-colors">
                        <DollarSign className="w-3 h-3" /> Pay
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-muted-foreground">No loans found</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-border text-xs text-muted-foreground">
          Showing {filtered.length} of {loans.length} loans
        </div>
      </div>

      {selectedLoan && <RecordPaymentModal loan={selectedLoan} onClose={() => setSelectedLoan(null)} />}
    </div>
  );
}
