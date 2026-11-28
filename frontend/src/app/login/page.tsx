"use client";

import * as React from "react";
import { useAuth, DEMO_USERS } from "@/lib/auth/AuthContext";
import { Role } from "../../../types/contract";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Blocks, ShieldAlert, Building2, Lock, User, ArrowRight } from "lucide-react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const loginSchema = z.object({
  email: z.string().email("Please enter a valid official email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const { login } = useAuth();
  const [selectedRole, setSelectedRole] = React.useState<Role>("HOSPITAL");

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: DEMO_USERS.HOSPITAL.email,
      password: "password123",
    },
  });

  const handleSelectDemoRole = (role: Role) => {
    setSelectedRole(role);
    setValue("email", DEMO_USERS[role].email);
    setValue("password", "password123");
  };

  const onSubmit = () => {
    login(selectedRole);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-600 text-white shadow-lg shadow-emerald-500/30 mb-4">
          <Blocks className="w-7 h-7" />
        </div>
        <h1 className="text-3xl font-black tracking-tight text-slate-900">
          SehatChain <span className="text-emerald-600">AI</span>
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Khyber Pakhtunkhwa Sehat Card Claims Audit & Avalanche Ledger
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <Card className="shadow-xl border-slate-200">
          <CardHeader className="pb-4">
            <CardTitle>Sign In</CardTitle>
            <CardDescription>
              Select a demo role for one-click authentication, or enter credentials.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Quick Demo Role Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider font-mono">
                Select Hackathon Demo Role
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectDemoRole("HOSPITAL")}
                  className={`flex flex-col items-center p-3 rounded-lg border text-center transition ${
                    selectedRole === "HOSPITAL"
                      ? "border-emerald-500 bg-emerald-50/60 text-emerald-800 font-semibold ring-1 ring-emerald-500"
                      : "border-slate-200 hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <Building2 className="w-5 h-5 mb-1 text-emerald-600" />
                  <span className="text-xs">Hospital</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectDemoRole("AUDITOR")}
                  className={`flex flex-col items-center p-3 rounded-lg border text-center transition ${
                    selectedRole === "AUDITOR"
                      ? "border-purple-500 bg-purple-50/60 text-purple-800 font-semibold ring-1 ring-purple-500"
                      : "border-slate-200 hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <ShieldAlert className="w-5 h-5 mb-1 text-purple-600" />
                  <span className="text-xs">Auditor</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectDemoRole("ADMIN")}
                  className={`flex flex-col items-center p-3 rounded-lg border text-center transition ${
                    selectedRole === "ADMIN"
                      ? "border-blue-500 bg-blue-50/60 text-blue-800 font-semibold ring-1 ring-blue-500"
                      : "border-slate-200 hover:bg-slate-50 text-slate-700"
                  }`}
                >
                  <Lock className="w-5 h-5 mb-1 text-blue-600" />
                  <span className="text-xs">Admin</span>
                </button>
              </div>
            </div>

            {/* Login Form */}
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input
                label="Official Email Address"
                type="email"
                {...register("email")}
                error={errors.email?.message}
                placeholder="name@sehatchain.gov.pk"
              />

              <Input
                label="Password"
                type="password"
                {...register("password")}
                error={errors.password?.message}
                placeholder="••••••••"
              />

              <Button
                type="submit"
                className="w-full mt-2"
                size="lg"
                isLoading={isSubmitting}
              >
                Sign In as {selectedRole}
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </form>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Patient verifying a claim?</span>
              <a href="/patient" className="font-semibold text-emerald-600 hover:underline">
                Open Patient Portal →
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
