"use client";

import { useEffect, useState } from "react";

/** startedAt（Date.now()）からの経過秒数を表示する */
export function ElapsedTimer({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{((now - startedAt) / 1000).toFixed(1)}秒</span>;
}
