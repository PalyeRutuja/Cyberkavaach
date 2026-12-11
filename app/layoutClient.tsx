"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Header from "./components/header";

const HIDE_HEADER_PATHS: string[] = [];

export default function LayoutClient({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const hideHeader = HIDE_HEADER_PATHS.some((path) =>
    pathname.startsWith(path)
  );

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);

  return (
    <>
      {!hideHeader && <Header />}
      <main className="relative pt-20">{children}</main>
    </>
  );
}
