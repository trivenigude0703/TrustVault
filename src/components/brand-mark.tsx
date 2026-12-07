import React from "react";

export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="8" fill="#1D4ED8" />
      <path
        d="M18 7L27 10.8V17.6C27 23.1 23.15 27.95 18 29.4C12.85 27.95 9 23.1 9 17.6V10.8L18 7Z"
        stroke="white"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="17.2" r="2.6" fill="white" />
      <path d="M18 19.8V23.2" stroke="white" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
