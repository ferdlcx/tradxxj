import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#070b12] flex items-center justify-center text-slate-400 text-sm">
          Memuat halaman autentikasi...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
