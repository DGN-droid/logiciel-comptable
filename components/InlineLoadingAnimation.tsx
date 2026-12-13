"use client";

import { Database, History, UsersRound } from "lucide-react";

type LoadingKind = "accounts" | "history" | "data";

export default function InlineLoadingAnimation({ kind }: { kind: LoadingKind }) {
  if (kind === "history") {
    return (
      <span className="fipa-inline-loader fipa-inline-loader-history" aria-hidden="true">
        <History className="h-4 w-4" />
        <span className="fipa-inline-loader-spark fipa-inline-loader-spark-one" />
        <span className="fipa-inline-loader-spark fipa-inline-loader-spark-two" />
      </span>
    );
  }

  if (kind === "data") {
    return (
      <span className="fipa-inline-loader fipa-inline-loader-data" aria-hidden="true">
        <Database className="h-4 w-4" />
        <span className="fipa-inline-loader-bar fipa-inline-loader-bar-one" />
        <span className="fipa-inline-loader-bar fipa-inline-loader-bar-two" />
        <span className="fipa-inline-loader-bar fipa-inline-loader-bar-three" />
      </span>
    );
  }

  return (
    <span className="fipa-inline-loader fipa-inline-loader-accounts" aria-hidden="true">
      <UsersRound className="h-4 w-4" />
      <span className="fipa-inline-loader-dot fipa-inline-loader-dot-one" />
      <span className="fipa-inline-loader-dot fipa-inline-loader-dot-two" />
      <span className="fipa-inline-loader-dot fipa-inline-loader-dot-three" />
    </span>
  );
}
