"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export type TrendPoint = { at: string; pct: number; scenario: string; href: string; passMark: number };

const H = 220;
const PAD = { top: 16, right: 64, bottom: 28, left: 40 };

// In UTC, like the server: the same date on the server and in the browser, whatever its time zone.
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * One person's overall scores over time (one line, oldest to newest) with the pass mark as a
 * dashed rule (when every point shares one; each point's tooltip uses its own scenario's mark).
 * Hover or focus shows the attempt; clicking a point opens its scorecard. Each point is a link,
 * so Tab reaches it and Enter opens it.
 */
export function ScoreTrend({ points, passMark }: { points: TrendPoint[]; passMark: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const router = useRouter();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (points.length === 0) return null;
  const times = points.map((p) => Date.parse(p.at));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + (t1 === t0 ? plotW / 2 : ((t - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => PAD.top + (1 - v / 100) * plotH;
  const xy = points.map((p, i) => ({ ...p, cx: x(times[i]), cy: y(p.pct) }));
  const path = xy.map((p, i) => `${i ? "L" : "M"}${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(" ");

  function nearest(clientX: number) {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    const mx = clientX - left;
    let best = 0;
    for (let i = 1; i < xy.length; i++) if (Math.abs(xy[i].cx - mx) < Math.abs(xy[best].cx - mx)) best = i;
    return best;
  }

  const a = active === null ? null : xy[active];

  return (
    <div ref={box} className="relative w-full text-[#191919] dark:text-[#efefef]">
      <svg
        width={width}
        height={H}
        role="group"
        aria-label={`Overall score over time: ${points.length} attempts, latest ${points.at(-1)?.pct}%.${passMark === null ? "" : ` Pass mark ${passMark}%.`}`}
        onPointerMove={(e) => setActive(nearest(e.clientX))}
        onPointerLeave={() => setActive(null)}
        onClick={(e) => router.push(xy[nearest(e.clientX)].href)}
        className="cursor-pointer touch-pan-y"
      >
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(v)}
              y2={y(v)}
              className={v === 0 ? "stroke-[#c2c2c2] dark:stroke-[#474747]" : "stroke-[#e7e7e7] dark:stroke-[#303030]"}
              strokeWidth={1}
            />
            <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-[#666666] text-[11px] tabular-nums dark:fill-[#9c9c9c]">
              {v}%
            </text>
          </g>
        ))}
        {passMark === null ? null : (
          <>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(passMark)}
              y2={y(passMark)}
              strokeDasharray="4 4"
              strokeWidth={1}
              className="stroke-[#666666] dark:stroke-[#9c9c9c]"
            />
            <text x={width - PAD.right + 6} y={y(passMark)} dy="0.32em" className="fill-[#666666] text-[11px] dark:fill-[#9c9c9c]">
              Pass {passMark}%
            </text>
          </>
        )}
        <text x={PAD.left} y={H - 8} className="fill-[#666666] text-[11px] dark:fill-[#9c9c9c]">
          {day(points[0].at)}
        </text>
        {points.length > 1 ? (
          <text x={width - PAD.right} y={H - 8} textAnchor="end" className="fill-[#666666] text-[11px] dark:fill-[#9c9c9c]">
            {day(points.at(-1)!.at)}
          </text>
        ) : null}
        {a ? (
          <line x1={a.cx} x2={a.cx} y1={PAD.top} y2={PAD.top + plotH} strokeWidth={1} className="stroke-[#c2c2c2] dark:stroke-[#474747]" />
        ) : null}
        <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-[#257de0] dark:stroke-[#338ced]" />
        {xy.map((p, i) => (
          <a
            key={p.href}
            href={p.href}
            aria-label={`${p.scenario}, ${day(p.at)}: ${p.pct}%. Open the scorecard.`}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              router.push(p.href);
            }}
            className="group outline-none"
          >
            {/* A bigger, invisible target, and a ring when focused from the keyboard. */}
            <circle cx={p.cx} cy={p.cy} r={12} className="fill-transparent" />
            <circle
              cx={p.cx}
              cy={p.cy}
              r={9}
              strokeWidth={2}
              className="hidden fill-none stroke-[#191919] group-focus-visible:block dark:stroke-[#efefef]"
            />
            <circle
              cx={p.cx}
              cy={p.cy}
              r={active === i ? 6 : 4}
              strokeWidth={2}
              className="fill-[#257de0] stroke-white dark:fill-[#338ced] dark:stroke-[#191919]"
            />
          </a>
        ))}
      </svg>
      {a ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-max max-w-60 rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
          style={{
            left: Math.min(Math.max(a.cx - 60, 0), width - 200),
            top: Math.max(a.cy - 64, 0),
          }}
        >
          <p className="font-medium">
            {a.pct}% · {a.pct >= a.passMark ? "reached the pass mark" : "below the pass mark"} ({a.passMark}%)
          </p>
          <p className="text-muted-foreground">
            {a.scenario} · {day(a.at)}
          </p>
        </div>
      ) : null}
    </div>
  );
}
