import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './Pagination.module.css';

/**
 * Pagination Component
 * Displays pagination controls below tables.
 */
function Pagination({
  currentPage,
  totalItems,
  itemsPerPage,
  onPageChange,
  label = 'companies',
  alwaysShow = false
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));

  if (!alwaysShow && totalPages <= 1) return null;

  const startIdx = (currentPage - 1) * itemsPerPage + 1;
  const endIdx = Math.min(currentPage * itemsPerPage, totalItems);

  const getPages = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    if (currentPage > 3) pages.push('ellipsis-start');
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    if (currentPage < totalPages - 2) pages.push('ellipsis-end');
    pages.push(totalPages);
    return pages;
  };

  return (
    <div className={styles.paginationContainer}>
      <div className={styles.info}>
        Showing <span className={styles.highlight}>{startIdx}</span>–
        <span className={styles.highlight}>{endIdx}</span> of{' '}
        <span className={styles.highlight}>{totalItems}</span> {label}
      </div>
      
      <div className={styles.controls}>
        <button
          className={styles.pageBtn}
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={16} />
          <span>Previous</span>
        </button>

        {getPages().map((page) =>
          typeof page === 'string' ? (
            <span key={page} className={styles.ellipsis} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={page}
              className={`${styles.pageNumber} ${
                page === currentPage ? styles.active : ''
              }`}
              onClick={() => onPageChange(page)}
            >
              {page}
            </button>
          )
        )}

        <button
          className={styles.pageBtn}
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          aria-label="Next page"
        >
          <span>Next</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export default Pagination;
