"use client";

import { usePathname } from "next/navigation";
import { isImmersivePath } from "@/lib/nav";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const immersive = isImmersivePath(pathname);
  return (
    <main
      className={`min-h-screen overflow-x-hidden px-4 sm:px-7 lg:ml-72 lg:px-10 xl:px-12 ${
        immersive ? "pb-8 pt-5 lg:pb-12 lg:pt-9" : "pb-24 pt-5 lg:pb-12 lg:pt-9"
      }`}
    >
      <div className="mx-auto w-full min-w-0 max-w-[1380px]">{children}</div>
    </main>
  );
}
