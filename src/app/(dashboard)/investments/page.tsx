"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { formatCurrency, formatDate, getInvestmentStatusColor } from "@/lib/utils";
import { Search, Plus, X, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { Tables } from "@/lib/supabase/types";

type Investment = Tables<"investments">;

function RenewModal({ inv, onClose }: { inv: Investment; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(String(inv.amount));
  const [rate, setRate] = useState(String(inv.interest_rate));
  const [duration, setDuration] = useState(String(inv.duration_days));

  const mutation = useMutation({
    mutationFn: async () => {
      const startDate = new Date().toISOString().slice(0, 10);
      const maturityDate = new Date(Date.now() + parseInt(duration) * 86400000).toISOString().slice(0, 10);
      const invNumber = `INV-${Date.now()}`;
      const { error: e1 } = await supabase.from("investments").update({ status: "renewed" }).eq("id", inv.id);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from("investments").insert({
        customer_id: inv.customer_id,
        investment_number: invNumber,
        amount: parseFloat(amount),
        interest_rate: parseFloat(rate),
        duration_days: parseInt(duration),
        start_date: startDate,
        maturity_date: maturityDate,
        status: "active",
        renewed_from: inv.id,
        branch_id: inv.branch_id,
      });
      if (e2) throw e2;
    },
    onSuccess: () => {
      toast.success("Investment renewed successfully");
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card rounded-xl shadow-xl w-full max-w-md border border-border">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div>
            <h2 className="font-semibold text-foreground">Renew Investment</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{inv.investment_number}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">Amount (₦)</label>
            <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
              className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1.5">Interest Rate (%)</label>
              <input type="number" value={rate} onChange={e => setRate(e.target.value)} step="0.1"
                className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Duration (days)</label>
              <input type="number" value={duration} onChange={e => setDuration(e.target.value)}
                className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>
          </div>
        </div>
        <div className="flex gap-3 px-6 py-4 border-t border-border">
          <button onClick={onClose} className="flex-1 py-2.5 border border-border rounded-lg text-sm font-medium hover:bg-muted/40 transition-colors">Cancel</button>
          <button onClick={() => mutation.mutate()} disabled={mutation.isPending}
            className="flex-1 py-2.5 brand-gradient text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-60">
            {mutation.isPending ? "Renewing..." : "Renew"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function InvestmentsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [renewTarget, setRenewTarget] = useState<Investment | null>(null);

  const { data: investments = [], isLoading } = useQuery({
    queryKey: ["investments"],
    queryFn: async () => {
      const { data } = await supabase
        .from("investments")
        .select("*, customers:customer_id(full_name, phone)")
        .order("created_at", { ascending: false });
      return (data ?? []) as unknown as (Investment & { customers: { full_name: string; phone: string } | null })[];
    },
  });

  const filtered = investments.filter(i => {
    const name = (i as { customers?: { full_name: string } | null }).customers?.full_name ?? "";
    const matchSearch = name.toLowerCase().includes(search.toLowerCase()) ||
      i.investment_number.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "all" || i.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const totalActive = investments.filter(i => i.status === "active").reduce((s, i) => s + i.amount, 0);
  const maturingSoon = investments.filter(i => i.status === "maturing_soon").length;

  return (
    <div className="p-6">
      <PageHeader title="Investments" description={`${investments.length} total · ${formatCurrency(totalActive)} active`}>
        <button className="flex items-center gap-2 px-4 py-2 brand-gradient text-white rounded-lg text-sm font-medium hover:opacity-90">
          <Plus className="w-4 h-4" /> New Investment
        </button>
      </PageHeader>

      {maturingSoon > 0 && (
        <div className="mb-5 flex items-center gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-sm">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse flex-shrink-0" />
          <p className="text-amber-800"><span className="font-semibold">{maturingSoon} investment{maturingSoon > 1 ? "s" : ""}</span> maturing soon — consider renewal.</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search investments..."
            className="w-full pl-9 pr-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-card" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="border border-border rounded-lg px-3 py-2.5 text-sm bg-card min-w-36 focus:outline-none focus:ring-2 focus:ring-primary/30">
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="maturing_soon">Maturing Soon</option>
          <option value="matured">Matured</option>
          <option value="renewed">Renewed</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Inv #</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Amount</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Rate</th>
                <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground">Interest</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Start</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Matures</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Status</th>
                <th className="text-center px-5 py-3 text-xs font-medium text-muted-foreground">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>{Array.from({ length: 9 }).map((_, j) => (
                    <td key={j} className="px-5 py-3"><div className="h-4 bg-muted animate-pulse rounded" /></td>
                  ))}</tr>
                ))
              ) : filtered.map(inv => {
                const customer = (inv as { customers?: { full_name: string } | null }).customers;
                const interest = (inv.amount * inv.interest_rate / 100) * (inv.duration_days / 365);
                return (
                  <tr key={inv.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 font-mono text-xs font-medium text-foreground">{inv.investment_number}</td>
                    <td className="px-5 py-3 font-medium text-foreground">{customer?.full_name ?? "—"}</td>
                    <td className="px-5 py-3 text-right font-semibold text-foreground">{formatCurrency(inv.amount)}</td>
                    <td className="px-5 py-3 text-right text-foreground">{inv.interest_rate}%</td>
                    <td className="px-5 py-3 text-right text-success font-medium">{formatCurrency(interest)}</td>
                    <td className="px-5 py-3 text-muted-foreground">{formatDate(inv.start_date)}</td>
                    <td className="px-5 py-3 text-muted-foreground">{formatDate(inv.maturity_date)}</td>
                    <td className="px-5 py-3"><StatusBadge status={inv.status} colorClass={getInvestmentStatusColor(inv.status)} /></td>
                    <td className="px-5 py-3 text-center">
                      {(inv.status === "matured" || inv.status === "active") && (
                        <button onClick={() => setRenewTarget(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-primary/10 text-primary text-xs font-medium hover:bg-primary/20 transition-colors">
                          <RefreshCw className="w-3 h-3" /> Renew
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={9} className="px-5 py-10 text-center text-muted-foreground">No investments found</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-border text-xs text-muted-foreground">
          Showing {filtered.length} of {investments.length} investments
        </div>
      </div>

      {renewTarget && <RenewModal inv={renewTarget} onClose={() => setRenewTarget(null)} />}
    </div>
  );
}
