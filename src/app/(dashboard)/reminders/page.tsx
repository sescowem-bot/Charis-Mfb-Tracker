"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateTime } from "@/lib/utils";
import { Search, Mail, MessageCircle, Phone } from "lucide-react";

const getStatusColor = (s: string) => ({
  queued: "bg-blue-100 text-blue-800",
  sent: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
}[s] ?? "bg-gray-100 text-gray-700");

const channelIcon = (ch: string) => ({
  email: <Mail className="w-3.5 h-3.5" />,
  whatsapp: <MessageCircle className="w-3.5 h-3.5" />,
  sms: <Phone className="w-3.5 h-3.5" />,
}[ch] ?? <Mail className="w-3.5 h-3.5" />);

export default function RemindersPage() {
  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const { data: reminders = [], isLoading } = useQuery({
    queryKey: ["reminders"],
    queryFn: async () => {
      const { data } = await supabase
        .from("reminders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      return data ?? [];
    },
  });

  const { data: templates = [] } = useQuery({
    queryKey: ["reminder-templates"],
    queryFn: async () => {
      const { data } = await supabase.from("reminder_templates").select("*").eq("active", true);
      return data ?? [];
    },
  });

  const filtered = reminders.filter(r => {
    const matchSearch = r.recipient.toLowerCase().includes(search.toLowerCase()) ||
      r.message.toLowerCase().includes(search.toLowerCase());
    const matchChannel = channelFilter === "all" || r.channel === channelFilter;
    const matchStatus = statusFilter === "all" || r.status === statusFilter;
    return matchSearch && matchChannel && matchStatus;
  });

  const sent = reminders.filter(r => r.status === "sent").length;
  const failed = reminders.filter(r => r.status === "failed").length;

  return (
    <div className="p-6 space-y-6">
      <PageHeader title="Reminders" description={`${sent} sent · ${failed} failed`} />

      {/* Templates */}
      {templates.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-foreground mb-3">Active Templates</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {templates.map(t => (
              <div key={t.id} className="bg-card border border-border rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${t.channel === "email" ? "bg-blue-100 text-blue-800" : t.channel === "whatsapp" ? "bg-green-100 text-green-800" : "bg-purple-100 text-purple-800"}`}>
                    {channelIcon(t.channel)} {t.channel}
                  </span>
                  <span className="text-xs font-medium text-foreground">{t.name}</span>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">{t.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* History */}
      <div>
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search reminders..."
              className="w-full pl-9 pr-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-card" />
          </div>
          <select value={channelFilter} onChange={e => setChannelFilter(e.target.value)}
            className="border border-border rounded-lg px-3 py-2.5 text-sm bg-card min-w-32 focus:outline-none focus:ring-2 focus:ring-primary/30">
            <option value="all">All Channels</option>
            <option value="sms">SMS</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
            className="border border-border rounded-lg px-3 py-2.5 text-sm bg-card min-w-32 focus:outline-none focus:ring-2 focus:ring-primary/30">
            <option value="all">All Status</option>
            <option value="queued">Queued</option>
            <option value="sent">Sent</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Recipient</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Channel</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Message</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Sent At</th>
                  <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>{Array.from({ length: 5 }).map((_, j) => (
                      <td key={j} className="px-5 py-3"><div className="h-4 bg-muted animate-pulse rounded" /></td>
                    ))}</tr>
                  ))
                ) : filtered.map(r => (
                  <tr key={r.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 font-medium text-foreground">{r.recipient}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${r.channel === "email" ? "bg-blue-100 text-blue-800" : r.channel === "whatsapp" ? "bg-green-100 text-green-800" : "bg-purple-100 text-purple-800"}`}>
                        {channelIcon(r.channel)} {r.channel}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground max-w-xs truncate">{r.message}</td>
                    <td className="px-5 py-3 text-muted-foreground">{r.sent_at ? formatDateTime(r.sent_at) : "—"}</td>
                    <td className="px-5 py-3"><StatusBadge status={r.status} colorClass={getStatusColor(r.status)} /></td>
                  </tr>
                ))}
                {!isLoading && filtered.length === 0 && (
                  <tr><td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">No reminders found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
