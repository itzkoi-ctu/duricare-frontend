import { useId, useState } from 'react';
import { t } from '../../i18n';
import type { CitationGroup } from '../../types/citation';

interface CitationVerificationDisclosureProps {
  groups: CitationGroup[];
}

export default function CitationVerificationDisclosure({
  groups,
}: CitationVerificationDisclosureProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();

  if (!groups || groups.length === 0) return null;

  return (
    <div className="mt-2 pt-2 border-t border-border/50">
      <button
        type="button"
        data-testid="citation-verification-toggle"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen(prev => !prev)}
        className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border border-border/80 bg-bg/70 hover:bg-surface-hover/80 dark:bg-bg/40 dark:hover:bg-surface-hover/60 flex items-center justify-between gap-2 text-xs font-medium text-gray hover:text-text transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/40 dark:focus-visible:ring-blue/40"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-navy dark:text-blue shrink-0">
            info
          </span>
          <span className="truncate">
            {t('Thông tin kiểm chứng')} ({groups.length})
          </span>
        </span>
        <span
          aria-hidden="true"
          className={`material-symbols-outlined text-[18px] text-gray shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        >
          expand_more
        </span>
      </button>

      {isOpen && (
        <div
          id={panelId}
          data-testid="citation-verification-panel"
          role="region"
          aria-label={t('Thông tin kiểm chứng')}
          className="mt-2 space-y-2.5 rounded-xl border border-border bg-bg/80 dark:bg-bg/50 p-3 text-xs text-text min-w-0"
        >
          {groups.map((group, index) => (
            <div
              key={group.citationId || group.id}
              data-testid="verification-source-item"
              className="rounded-lg border border-border/80 bg-surface p-2.5 space-y-1.5 min-w-0"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <span className="font-semibold text-text break-words min-w-0">
                  [{index + 1}] {group.sourceTitle}
                </span>
                <span className="text-[11px] text-gray shrink-0">
                  {t('Phiên bản {0}', [group.revisionNumber])}
                  {group.tier ? ` · ${t('Tầng {0}', [group.tier])}` : ''}
                  {group.year ? ` · ${t('Năm {0}', [group.year])}` : ''}
                </span>
              </div>

              <dl className="space-y-1 text-[11px] text-gray min-w-0">
                <div className="flex flex-col sm:flex-row sm:gap-1.5 min-w-0">
                  <dt className="font-semibold text-text shrink-0">{t('Mã nguồn')}:</dt>
                  <dd className="font-mono [overflow-wrap:anywhere] break-all select-all min-w-0">
                    {group.sourceId}
                  </dd>
                </div>

                <div className="flex flex-col sm:flex-row sm:gap-1.5 min-w-0">
                  <dt className="font-semibold text-text shrink-0">{t('Mã phiên bản')}:</dt>
                  <dd className="font-mono [overflow-wrap:anywhere] break-all select-all min-w-0">
                    {group.revisionId}
                  </dd>
                </div>

                <div className="flex flex-col sm:flex-row sm:gap-1.5 min-w-0">
                  <dt className="font-semibold text-text shrink-0">{t('Mã xuất bản')}:</dt>
                  <dd className="font-mono [overflow-wrap:anywhere] break-all select-all min-w-0">
                    {group.publicationId}
                  </dd>
                </div>

                {group.sourceUrl && (
                  <div className="flex flex-col sm:flex-row sm:gap-1.5 min-w-0">
                    <dt className="font-semibold text-text shrink-0">{t('URL nguồn')}:</dt>
                    <dd className="min-w-0">
                      <a
                        href={group.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-[#1f5ca9] dark:text-[#60A5FA] underline [overflow-wrap:anywhere] break-all hover:text-[#184a88] dark:hover:text-sky-300"
                      >
                        {group.sourceUrl}
                      </a>
                    </dd>
                  </div>
                )}

                <div className="pt-1 border-t border-border/60 space-y-1 min-w-0">
                  <dt className="font-semibold text-text">{t('Mã đoạn')}:</dt>
                  <dd className="space-y-1 min-w-0">
                    <ul className="space-y-1">
                      {group.chunks.map((chunk, chunkIdx) => (
                        <li
                          key={`${chunk.chunkId}:${chunkIdx}`}
                          className="flex flex-col gap-0.5 pl-2 border-l-2 border-border min-w-0"
                        >
                          <div className="flex flex-wrap items-baseline gap-1.5 min-w-0">
                            <span className="text-[10px] text-gray shrink-0">[{chunkIdx + 1}]</span>
                            <span className="font-mono [overflow-wrap:anywhere] break-all select-all min-w-0">
                              {chunk.chunkId}
                            </span>
                          </div>
                          {chunk.locator && (
                            <span className="text-[11px] text-gray break-words pl-5">
                              {chunk.locator}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
