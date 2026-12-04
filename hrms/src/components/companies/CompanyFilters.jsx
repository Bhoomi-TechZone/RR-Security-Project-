import React from 'react';
import { Search, RotateCcw } from 'lucide-react';
import styles from './CompanyFilters.module.css';

/**
 * CompanyFilters Component
 * Handles searching by name/GSTIN/contact person, filtering by status, and resetting filters.
 */
function CompanyFilters({
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  onResetFilters
}) {
  const hasActiveFilters = Boolean(searchTerm) || statusFilter !== 'all';

  return (
    <div className={styles.filtersContainer}>
      <div className={styles.controlsRow}>
        <div className={styles.fieldGroup}>
          <label className={styles.fieldLabel} htmlFor="cli-status-filter">Status</label>
          <select
            id="cli-status-filter"
            className={styles.statusSelect}
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label="Filter by Status"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div className={styles.searchFieldGroup}>
          <label className={styles.fieldLabel} htmlFor="cli-search-input">Search Client</label>
          <div className={styles.searchBoxGroup}>
            <input
              id="cli-search-input"
              type="text"
              className={styles.searchInput}
              placeholder="Search client, GSTIN or contact..."
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
            />
            <span className={styles.searchIconBtn} aria-hidden="true">
              <Search size={15} />
            </span>
          </div>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            className={styles.resetBtn}
            onClick={onResetFilters}
            aria-label="Reset all search and status filters"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default CompanyFilters;
