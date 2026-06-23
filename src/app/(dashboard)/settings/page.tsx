"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/components/AuthProvider";
import { toast } from "sonner";
import { Building2, User, RefreshCw, Shield } from "lucide-react";

export default function SettingsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const { data: profile } = useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
      return data;
    },
  });

  const { data: roles = [] } = useQuery({
    queryKey: ["user-roles"],
    queryFn: async () => {
      if (!user) return [];
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
      return (data ?? []).map(r => r.role);
    },
  });

  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: async () => {
      const { data } = await supabase.from("branches").select("*").eq("active", true).order("name");
      return data ?? [];
    },
  });

  const changePassword = useMutation({
    mutationFn: async () => {
      if (!newPassword || newPassword !== confirmPassword) throw new Error("Passwords do not match");
      if (newPassword.length < 8) throw new Error("Password must be at least 8 characters");
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Password changed successfully");
      setNewPassword("");
      setConfirmPassword("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const refreshStatuses = async () => {
    setRefreshing(true);
    try {
      await supabase.rpc("refresh_loan_statuses");
      await supabase.rpc("refresh_investment_statuses");
      queryClient.invalidateQueries();
      toast.success("Statuses refreshed successfully");
    } catch {
      toast.error("Failed to refresh statuses");
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <PageHeader title="Settings" description="Account and system configuration" />

      {/* Profile */}
      <div className="bg-card border border-border rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 mb-1">
          <User className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-foreground">My Profile</h2>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-muted-foreground mb-1">Full Name</p>
            <p className="text-sm font-medium text-foreground">{profile?.full_name ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Email</p>
            <p className="text-sm font-medium text-foreground">{profile?.email ?? user?.email ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Phone</p>
            <p className="text-sm font-medium text-foreground">{profile?.phone ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Status</p>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${profile?.active ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-700"}`}>
              {profile?.active ? "Active" : "Inactive"}
            </span>
          </div>
        </div>
      </div>

      {/* Roles */}
      <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-foreground">Roles & Permissions</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {roles.map(role => (
            <span key={role} className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
              {role.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}
            </span>
          ))}
          {roles.length === 0 && <p className="text-sm text-muted-foreground">No roles assigned</p>}
        </div>
      </div>

      {/* Branches */}
      {branches.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Building2 className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground">Branches</h2>
          </div>
          <div className="space-y-2">
            {branches.map(b => (
              <div key={b.id} className="flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium text-foreground">{b.name}</span>
                  <span className="text-muted-foreground ml-2 font-mono text-xs">{b.code}</span>
                </div>
                {b.address && <span className="text-xs text-muted-foreground">{b.address}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Change password */}
      <div className="bg-card border border-border rounded-xl p-5 shadow-sm space-y-4">
        <h2 className="font-semibold text-foreground">Change Password</h2>
        <div>
          <label className="block text-sm font-medium mb-1.5">New Password</label>
          <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)}
            placeholder="Min 8 characters"
            className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1.5">Confirm Password</label>
          <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
            placeholder="Repeat new password"
            className="w-full border border-border rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
        </div>
        <button onClick={() => changePassword.mutate()} disabled={changePassword.isPending || !newPassword}
          className="px-4 py-2.5 brand-gradient text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-60 transition-opacity">
          {changePassword.isPending ? "Updating..." : "Update Password"}
        </button>
      </div>

      {/* System */}
      <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
        <h2 className="font-semibold text-foreground mb-3">System Maintenance</h2>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Refresh Loan & Investment Statuses</p>
            <p className="text-xs text-muted-foreground mt-0.5">Recalculates overdue, maturing soon, and due today statuses</p>
          </div>
          <button onClick={refreshStatuses} disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm font-medium hover:bg-muted/40 disabled:opacity-60 transition-all">
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Refreshing..." : "Refresh Now"}
          </button>
        </div>
      </div>
    </div>
  );
}
