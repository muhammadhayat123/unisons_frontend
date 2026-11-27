"use client";
import React from 'react';
import { INQUIRY_STATUSES, getStatusOptionLabel } from './StatusBadge';

export interface InquiryFilters {
  status: string;
  product_name: string;
  start_date: string;
  end_date: string;
  search?: string;
  sort?: string;
}

interface InquiryFilterBarProps {
  filters: InquiryFilters;
  onChange: (updated: InquiryFilters) => void;
  onApply: () => void;
  onClear: () => void;
  showSearchAndSort?: boolean;
  isLoading?: boolean;
  className?: string;
}

export function InquiryFilterBar({
  filters,
  onChange,
  onApply,
  onClear,
  showSearchAndSort = false,
  isLoading = false,
  className = '',
}: InquiryFilterBarProps) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onApply();
    }
  };

  const hasActiveFilters = Boolean(
    filters.status ||
      filters.product_name?.trim() ||
      filters.start_date ||
      filters.end_date ||
      (showSearchAndSort && filters.search?.trim())
  );

  return (
    <div className={`bg-white rounded-xl border border-gray-200 shadow-sm p-4 ${className}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        {showSearchAndSort && (
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
              Search Inquiry / Customer
            </label>
            <input
              type="text"
              placeholder="ID, Customer, Email, Phone..."
              value={filters.search || ''}
              onChange={(e) => onChange({ ...filters, search: e.target.value })}
              onKeyDown={handleKeyDown}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
            />
          </div>
        )}

        {/* Status Dropdown */}
        <div className={showSearchAndSort ? 'lg:col-span-2' : 'lg:col-span-3'}>
          <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
            Status
          </label>
          <select
            value={filters.status}
            onChange={(e) => onChange({ ...filters, status: e.target.value })}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
          >
            <option value="">All Statuses</option>
            {INQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {getStatusOptionLabel(s)}
              </option>
            ))}
          </select>
        </div>

        {/* Product Name Search */}
        <div className={showSearchAndSort ? 'lg:col-span-2' : 'lg:col-span-3'}>
          <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
            Product Name
          </label>
          <input
            type="text"
            placeholder="Search by product name..."
            value={filters.product_name}
            onChange={(e) => onChange({ ...filters, product_name: e.target.value })}
            onKeyDown={handleKeyDown}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
          />
        </div>

        {/* Start Date */}
        <div className={showSearchAndSort ? 'lg:col-span-2' : 'lg:col-span-2'}>
          <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
            Start Date
          </label>
          <input
            type="date"
            value={filters.start_date}
            max={filters.end_date || undefined}
            onChange={(e) => onChange({ ...filters, start_date: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
          />
        </div>

        {/* End Date */}
        <div className={showSearchAndSort ? 'lg:col-span-2' : 'lg:col-span-2'}>
          <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
            End Date
          </label>
          <input
            type="date"
            value={filters.end_date}
            min={filters.start_date || undefined}
            onChange={(e) => onChange({ ...filters, end_date: e.target.value })}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
          />
        </div>

        {/* Action Buttons (+ optional Sort) */}
        {!showSearchAndSort && (
          <div className="sm:col-span-2 lg:col-span-2 flex items-center gap-2">
            <button
              type="button"
              onClick={onApply}
              disabled={isLoading}
              className="flex-1 inline-flex items-center justify-center rounded-lg bg-orange-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              Apply Filters
            </button>
            <button
              type="button"
              onClick={onClear}
              disabled={isLoading && !hasActiveFilters}
              className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-200 transition-colors whitespace-nowrap"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {showSearchAndSort && (
        <div className="mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Sort By:
            </label>
            <select
              value={filters.sort || 'newest'}
              onChange={(e) => onChange({ ...filters, sort: e.target.value })}
              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="recently_updated">Recently Updated</option>
            </select>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClear}
              disabled={isLoading && !hasActiveFilters}
              className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-200 transition-colors"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={onApply}
              disabled={isLoading}
              className="inline-flex items-center justify-center rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:opacity-50 transition-colors"
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
