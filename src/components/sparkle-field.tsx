import React from "react";

interface SparkleSpec {
  id: number;
  top: string;
  left: string;
  size: number;
  delay: string;
  duration: string;
  color: string;
  kind: "star" | "dot";
}

const SPARKLES: SparkleSpec[] = [
  { id: 1, top: "7%", left: "12%", size: 10, delay: "0s", duration: "4.2s", color: "#60A5FA", kind: "star" },
  { id: 2, top: "14%", left: "28%", size: 4, delay: "1.1s", duration: "3.5s", color: "#E0F2FE", kind: "dot" },
  { id: 3, top: "9%", left: "54%", size: 12, delay: "0.6s", duration: "5.0s", color: "#93C5FD", kind: "star" },
  { id: 4, top: "18%", left: "78%", size: 5, delay: "2.0s", duration: "4.4s", color: "#FFFFFF", kind: "dot" },
  { id: 5, top: "11%", left: "91%", size: 11, delay: "1.4s", duration: "4.8s", color: "#38BDF8", kind: "star" },
  { id: 6, top: "27%", left: "6%", size: 4, delay: "0.3s", duration: "3.8s", color: "#BFDBFE", kind: "dot" },
  { id: 7, top: "33%", left: "41%", size: 9, delay: "2.3s", duration: "5.2s", color: "#60A5FA", kind: "star" },
  { id: 8, top: "29%", left: "67%", size: 4, delay: "1.7s", duration: "4.1s", color: "#FFFFFF", kind: "dot" },
  { id: 9, top: "38%", left: "86%", size: 12, delay: "0.9s", duration: "4.6s", color: "#93C5FD", kind: "star" },
  { id: 10, top: "47%", left: "19%", size: 11, delay: "1.8s", duration: "5.4s", color: "#38BDF8", kind: "star" },
  { id: 11, top: "52%", left: "48%", size: 4, delay: "0.4s", duration: "3.9s", color: "#E0F2FE", kind: "dot" },
  { id: 12, top: "49%", left: "73%", size: 9, delay: "2.7s", duration: "4.5s", color: "#60A5FA", kind: "star" },
  { id: 13, top: "61%", left: "9%", size: 5, delay: "1.2s", duration: "4.3s", color: "#FFFFFF", kind: "dot" },
  { id: 14, top: "64%", left: "34%", size: 10, delay: "0.2s", duration: "5.1s", color: "#93C5FD", kind: "star" },
  { id: 15, top: "59%", left: "93%", size: 4, delay: "2.1s", duration: "3.7s", color: "#38BDF8", kind: "dot" },
  { id: 16, top: "74%", left: "22%", size: 4, delay: "1.5s", duration: "4.0s", color: "#BFDBFE", kind: "dot" },
  { id: 17, top: "77%", left: "58%", size: 12, delay: "0.8s", duration: "4.9s", color: "#60A5FA", kind: "star" },
  { id: 18, top: "71%", left: "82%", size: 5, delay: "2.5s", duration: "4.2s", color: "#FFFFFF", kind: "dot" },
  { id: 19, top: "86%", left: "14%", size: 11, delay: "1.9s", duration: "5.3s", color: "#38BDF8", kind: "star" },
  { id: 20, top: "89%", left: "44%", size: 4, delay: "0.7s", duration: "3.6s", color: "#E0F2FE", kind: "dot" },
  { id: 21, top: "84%", left: "69%", size: 10, delay: "2.9s", duration: "4.7s", color: "#93C5FD", kind: "star" },
  { id: 22, top: "92%", left: "90%", size: 4, delay: "1.0s", duration: "4.1s", color: "#FFFFFF", kind: "dot" },
  { id: 23, top: "22%", left: "18%", size: 8, delay: "3.1s", duration: "5.5s", color: "#E0F2FE", kind: "star" },
  { id: 24, top: "43%", left: "62%", size: 8, delay: "1.6s", duration: "4.8s", color: "#38BDF8", kind: "star" },
];

export function SparkleField() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none"
    >
      {SPARKLES.map((s) => (
        <span
          key={s.id}
          className="tv-sparkle absolute"
          style={{
            top: s.top,
            left: s.left,
            animationDelay: s.delay,
            animationDuration: s.duration,
          }}
        >
          {s.kind === "star" ? (
            <svg
              width={s.size}
              height={s.size}
              viewBox="0 0 24 24"
              fill="none"
              style={{ filter: `drop-shadow(0 0 6px ${s.color})` }}
            >
              <path
                d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4L12 0Z"
                fill={s.color}
              />
            </svg>
          ) : (
            <span
              className="block rounded-full"
              style={{
                width: `${s.size}px`,
                height: `${s.size}px`,
                backgroundColor: s.color,
                boxShadow: `0 0 8px 1px ${s.color}`,
              }}
            />
          )}
        </span>
      ))}
    </div>
  );
}
