"use client";

import React, { useEffect, useState } from "react";
import { getInquiryEditHistory } from "@/app/lib/api";

type FieldChange = {
  field: string;
  old_value: string;
  new_value: string;
};

type EditLog = {
  id: number;
  edited_by_name: string;
  edited_at: string;
  changes: FieldChange[];
};

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function displayValue(value: string) {
  return value === "" || value == null ? "—" : value;
}

export function EditedBadge({ editCount }: { editCount?: number }) {
  const count = editCount || 0;
  if (count <= 0) return null;
  return (
    <span className="ml-2 inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">
      Edited · {count}
    </span>
  );
}

export function TrackEditsButton({
  inquiryId,
  inquiryRef,
  editCount,
}: {
  inquiryId: number | string;
  inquiryRef?: string;
  editCount?: number;
}) {
  const [open, setOpen] = useState(false);
  if (!editCount || editCount <= 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-700 hover:bg-orange-100"
      >
        Track Edits
      </button>
      <InquiryEditHistoryModal
        inquiryId={inquiryId}
        inquiryRef={inquiryRef}
        isOpen={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

export function InquiryEditHistoryModal({
  inquiryId,
  inquiryRef,
  isOpen,
  onClose,
}: {
  inquiryId: number | string;
  inquiryRef?: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  const [logs, setLogs] = useState<EditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    getInquiryEditHistory(inquiryId)
      .then((res) => {
        if (!cancelled) setLogs(res?.history || []);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || "Failed to load edit history");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, inquiryId]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-200 px-6 py-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Edit history</h3>
            <p className="mt-0.5 text-sm text-gray-500">
              {inquiryRef ? `Inquiry ${inquiryRef}` : `Inquiry #${inquiryId}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
          >
            Close
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5">
          {loading ? (
            <p className="text-sm text-gray-500">Loading edit history…</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : logs.length === 0 ? (
            <p className="text-sm text-gray-500">No edits have been recorded for this inquiry.</p>
          ) : (
            <ol className="relative space-y-6 border-l border-orange-200 pl-6">
              {logs.map((log) => (
                <li key={log.id} className="relative">
                  <span className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-orange-500" />
                  <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-900">{log.edited_by_name}</p>
                      <p className="text-xs text-gray-500">{formatWhen(log.edited_at)}</p>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {(log.changes || []).map((change, index) => (
                        <li key={`${log.id}-${index}`} className="text-sm text-gray-700">
                          <span className="font-medium text-gray-900">{change.field}</span>
                          <span className="mx-2 text-gray-400">·</span>
                          <span className="text-red-600 line-through">{displayValue(change.old_value)}</span>
                          <span className="mx-2 text-gray-400">→</span>
                          <span className="rounded bg-green-50 px-1.5 py-0.5 font-medium text-green-700">
                            {displayValue(change.new_value)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
