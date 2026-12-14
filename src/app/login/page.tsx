import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div
          aria-busy="true"
          className="min-h-dvh bg-[#F8FAFC] flex items-center justify-center text-slate-600 text-sm"
        >
          Memuat halaman akses...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
