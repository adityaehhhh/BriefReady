"use client";
import LocalizedError from "./LocalizedError";
export default function ErrorView({ reset }: { reset: () => void }) {
  return <LocalizedError reset={reset} />;
}
