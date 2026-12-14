import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import { t } from '../i18n';
import { useLanguage } from '../i18n/useLanguage';
import homeHeroDurian from '../assets/home-hero-durian.jpg';
import homeHeroOrchard from '../assets/home-hero-orchard.jpg';
import homeWorkflowOrchard from '../assets/home-workflow-orchard.jpg';
import './PublicHomepage.css';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }
  mq.addListener(onChange);
  return () => mq.removeListener(onChange);
}

export default function PublicHomepage() {
  useLanguage();
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const [motionPausedOverride, setMotionPausedOverride] = useState<boolean | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isMotionPaused =
    motionPausedOverride !== null ? motionPausedOverride : prefersReducedMotion;
  const isUserMotionEnabled = motionPausedOverride === false;

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const scrollToSection = (sectionId: 'tinh-nang' | 'cach-hoat-dong') => (
    event: React.MouseEvent<HTMLAnchorElement>
  ) => {
    event.preventDefault();
    setMobileMenuOpen(false);
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({
        behavior: prefersReducedMotion || isMotionPaused ? 'auto' : 'smooth',
        block: 'start',
      });
    }
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(null, '', `#${sectionId}`);
    }
  };

  const toggleMotion = () => {
    setMotionPausedOverride(!isMotionPaused);
  };

  return (
    <div
      className={`public-homepage min-h-dvh bg-bg text-text antialiased selection:bg-[#00AFEF]/20 overflow-x-hidden ${
        isMotionPaused ? 'motion-paused' : ''
      } ${isUserMotionEnabled ? 'motion-user-enabled' : ''}`}
    >
      {/* Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:items-center focus:min-h-[44px] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-[#1F5CA9] focus:text-white focus:text-sm focus:font-medium focus:outline-none focus:ring-2 focus:ring-[#00AFEF]"
      >
        {t('Bỏ qua đến nội dung chính')}
      </a>

      {/* Top Header */}
      <header className="sticky top-0 z-40 w-full bg-surface/95 backdrop-blur-sm border-b border-border">
        <div className="flex justify-between items-center w-full max-w-7xl mx-auto px-4 md:px-8 h-16">
          <Link
            to="/"
            aria-label={t('DuriCare — Trang chủ')}
            className="inline-flex items-center min-h-[44px] py-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <BrandLogo size="md" />
          </Link>

          <nav aria-label={t('Điều hướng chính')} className="hidden md:flex items-center gap-8">
            <a
              href="#tinh-nang"
              onClick={scrollToSection('tinh-nang')}
              className="inline-flex items-center min-h-[44px] px-2 text-text-secondary text-sm font-medium hover:text-[#1F5CA9] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-lg"
            >
              {t('Tính năng')}
            </a>
            <a
              href="#cach-hoat-dong"
              onClick={scrollToSection('cach-hoat-dong')}
              className="inline-flex items-center min-h-[44px] px-2 text-text-secondary text-sm font-medium hover:text-[#1F5CA9] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-lg"
            >
              {t('Cách hoạt động')}
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              data-testid="home-header-login"
              className="hidden md:inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl text-sm font-medium public-homepage-btn-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {t('Đăng nhập')}
            </Link>
            <button
              type="button"
              id="mobile-menu-toggle"
              aria-controls="public-mobile-menu"
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? t('Đóng menu điều hướng') : t('Mở menu điều hướng')}
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="md:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl text-text hover:bg-surface-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              {mobileMenuOpen ? (
                <svg aria-hidden="true" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg aria-hidden="true" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Panel */}
        {mobileMenuOpen && (
          <nav
            id="public-mobile-menu"
            aria-label={t('Điều hướng di động')}
            className="md:hidden border-t border-border bg-surface px-4 py-4"
          >
            <div className="flex flex-col gap-2">
              <a
                href="#tinh-nang"
                onClick={scrollToSection('tinh-nang')}
                className="flex items-center min-h-[44px] px-3 rounded-xl text-text text-sm font-medium hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                {t('Tính năng')}
              </a>
              <a
                href="#cach-hoat-dong"
                onClick={scrollToSection('cach-hoat-dong')}
                className="flex items-center min-h-[44px] px-3 rounded-xl text-text text-sm font-medium hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                {t('Cách hoạt động')}
              </a>
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                data-testid="home-mobile-login"
                className="mt-2 flex items-center justify-center min-h-[44px] px-4 rounded-xl text-sm font-medium public-homepage-btn-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                {t('Đăng nhập')}
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content">
        {/* Hero Section */}
        <section
          id="hero-section"
          className="relative w-full min-h-[650px] flex items-center overflow-hidden bg-[#0F172A]"
        >
          {/* Background orchard photograph (natural colors preserved) */}
          <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
            <img
              src={homeHeroOrchard}
              alt=""
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0F172A]/90 via-[#1F5CA9]/55 to-[#0F172A]/20" />
          </div>

          <div className="relative z-10 w-full max-w-7xl mx-auto px-4 md:px-8 py-14 md:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Editorial Copy */}
            <div className="lg:col-span-7 text-white">
              <p className="text-xs font-medium tracking-widest uppercase text-[#00AFEF] mb-4">
                {t('Chăm sóc vườn sầu riêng')}
              </p>
              <h1 className="public-homepage-display text-[32px] leading-[40px] md:text-[48px] md:leading-[56px] font-semibold tracking-[-0.02em] text-white mb-6">
                {t('Hiểu khu vườn.')}
                <br />
                {t('Chủ động chăm sóc.')}
              </h1>
              <p className="text-base leading-[26px] text-[#F8FAFC]/90 max-w-xl mb-8">
                {t(
                  'Theo dõi từng khu vực, tra cứu tài liệu và lên lịch chăm sóc trên cùng một hệ thống.'
                )}
              </p>

              {/* Hero Actions */}
              <div className="flex flex-wrap items-center gap-4 mb-8">
                <a
                  href="#tinh-nang"
                  onClick={scrollToSection('tinh-nang')}
                  className="inline-flex items-center justify-center min-h-[44px] px-6 py-3 rounded-xl text-sm font-medium public-homepage-btn-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AFEF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F172A]"
                >
                  {t('Khám phá tính năng')}
                </a>
                <Link
                  to="/login"
                  data-testid="home-hero-login"
                  className="inline-flex items-center justify-center min-h-[44px] px-5 py-3 rounded-xl text-white text-sm font-medium border border-white/35 hover:bg-white/10 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AFEF]"
                >
                  {t('Đăng nhập')}
                </Link>
              </div>

              {/* Accessible Motion Control */}
              <div>
                <button
                  type="button"
                  id="motion-toggle-btn"
                  data-testid="home-motion-toggle"
                  aria-pressed={isMotionPaused}
                  onClick={toggleMotion}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0F172A]/75 text-[#F8FAFC] text-xs font-medium tracking-wide border border-white/25 hover:bg-[#0F172A]/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AFEF]"
                >
                  {isMotionPaused ? (
                    <svg aria-hidden="true" className="w-[18px] h-[18px] text-[#00AFEF] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <circle cx="12" cy="12" r="9" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 8.75l5.5 3.25-5.5 3.25V8.75z" />
                    </svg>
                  ) : (
                    <svg aria-hidden="true" className="w-[18px] h-[18px] text-[#00AFEF] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <circle cx="12" cy="12" r="9" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6M14 9v6" />
                    </svg>
                  )}
                  <span>{isMotionPaused ? t('Bật chuyển động') : t('Tạm dừng chuyển động')}</span>
                </button>
              </div>
            </div>

            {/* Hanging Durian Layer (Right on wide desktop, below copy on mobile) */}
            <div className="lg:col-span-5 flex justify-center lg:justify-end items-start">
              <div className="public-homepage-durian-backdrop relative w-64 sm:w-72 lg:w-80 xl:w-96">
                <img
                  src={homeHeroDurian}
                  alt={t('Trái sầu riêng chín treo tự nhiên trên cành')}
                  data-testid="home-hero-durian"
                  className="w-full h-auto object-contain public-homepage-durian-sway"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Features Section (#tinh-nang) */}
        <section id="tinh-nang" className="scroll-mt-16 w-full bg-bg py-16 md:py-24">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <div className="max-w-2xl mb-12 md:mb-16">
              <h2 className="public-homepage-display text-[28px] leading-[36px] md:text-[36px] md:leading-[44px] font-semibold tracking-[-0.015em] text-text">
                {t('Một nơi cho công việc chăm sóc vườn')}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {/* Feature 1: Quản lý vườn */}
              <article className="flex flex-col justify-between bg-surface border border-border rounded-xl p-6 md:p-8">
                <div>
                  <div className="w-11 h-11 rounded-xl bg-surface-hover flex items-center justify-center border border-border-strong text-brand-accent-control mb-6">
                    <svg aria-hidden="true" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 19h16M7 19V9a5 5 0 0110 0v10M12 19V7" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 11c2.5 0 4-1.5 4-4-2.5 0-4 1.5-4 4z" />
                    </svg>
                  </div>
                  <h3 className="public-homepage-display text-[20px] leading-[28px] font-semibold text-text mb-3">
                    {t('Quản lý vườn')}
                  </h3>
                  <p className="text-sm leading-[22px] text-text-secondary mb-6">
                    {t('Theo dõi số đo và lịch sử chăm sóc theo khu vực. Nhận cảnh báo theo đăng ký.')}
                  </p>
                </div>

                {/* Illustrative Excerpt */}
                <div className="bg-surface-hover border border-border rounded-xl p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-medium tracking-[0.02em] text-text">
                      {t('Khu vực minh hoạ')}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-status-warning-bg text-status-warning text-[11px] font-medium tracking-[0.03em]">
                      {t('Cần kiểm tra')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-text-secondary text-sm">
                    <div className="bg-surface rounded-lg p-2.5 border border-border">
                      <span className="block text-[11px] font-medium text-text-muted">
                        {t('Độ ẩm đất')}
                      </span>
                      <span className="text-base md:text-lg font-semibold text-text">
                        {t('Xem số đo')}
                      </span>
                    </div>
                    <div className="bg-surface rounded-lg p-2.5 border border-border">
                      <span className="block text-[11px] font-medium text-text-muted">
                        {t('Nhật ký chăm sóc')}
                      </span>
                      <span className="text-base md:text-lg font-semibold text-text">
                        {t('Xem lịch sử')}
                      </span>
                    </div>
                  </div>
                </div>
              </article>

              {/* Feature 2: Quản lý tài liệu */}
              <article className="flex flex-col justify-between bg-surface border border-border rounded-xl p-6 md:p-8">
                <div>
                  <div className="w-11 h-11 rounded-xl bg-surface-hover flex items-center justify-center border border-border-strong text-brand-accent-control mb-6">
                    <svg aria-hidden="true" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.25V19.25M12 6.25C10.5 5 8 4.5 5 4.75v13.5c3-.25 5.5.25 7 1M12 6.25c1.5-1.25 4-1.75 7-1.5v13.5c-3-.25-5.5.25-7 1" />
                    </svg>
                  </div>
                  <h3 className="public-homepage-display text-[20px] leading-[28px] font-semibold text-text mb-3">
                    {t('Quản lý tài liệu')}
                  </h3>
                  <p className="text-sm leading-[22px] text-text-secondary mb-6">
                    {t('Nhập tài liệu, đối chiếu trích đoạn và xuất bản nguồn đã qua thẩm định.')}
                  </p>
                </div>

                {/* Illustrative Excerpt */}
                <div className="bg-surface-hover border border-border rounded-xl p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-medium tracking-[0.02em] text-text">
                      {t('Tài liệu minh hoạ')}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-status-success-bg text-status-success text-[11px] font-medium tracking-[0.03em]">
                      {t('Đã thẩm định')}
                    </span>
                  </div>
                  <p className="text-sm leading-[22px] text-text-secondary bg-surface rounded-lg p-3 border border-border">
                    {t('Xem trích đoạn, vị trí trang và thông tin xuất xứ.')}
                  </p>
                </div>
              </article>

              {/* Feature 3: Trợ lý AI */}
              <article className="flex flex-col justify-between bg-surface border border-border rounded-xl p-6 md:p-8">
                <div>
                  <div className="w-11 h-11 rounded-xl bg-surface-hover flex items-center justify-center border border-border-strong text-brand-accent-control mb-6">
                    <svg aria-hidden="true" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 20v-7M12 13c0-3.5-2.5-6-6-6 0 3.5 2.5 6 6 6zM12 11c0-3.5 2.5-6 6-6 0 3.5-2.5 6-6 6z" />
                    </svg>
                  </div>
                  <h3 className="public-homepage-display text-[20px] leading-[28px] font-semibold text-text mb-3">
                    {t('Trợ lý AI')}
                  </h3>
                  <p className="text-sm leading-[22px] text-text-secondary mb-6">
                    {t('Hỏi theo ngữ cảnh vườn, mở nguồn trích dẫn và rà soát đề xuất chăm sóc.')}
                  </p>
                </div>

                {/* Illustrative Excerpt */}
                <div className="bg-surface-hover border border-border rounded-xl p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-medium tracking-[0.02em] text-text">
                      {t('Đề xuất minh hoạ')}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-status-info-bg text-status-info text-[11px] font-medium tracking-[0.03em]">
                      {t('Chờ rà soát')}
                    </span>
                  </div>
                  <p className="text-sm leading-[22px] text-text-secondary bg-surface rounded-lg p-3 border border-border">
                    {t('Kiểm tra độ ẩm đất và đối chiếu tài liệu trước khi lập lịch.')}
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* How It Works Section (#cach-hoat-dong) */}
        <section
          id="cach-hoat-dong"
          className="scroll-mt-16 w-full bg-surface-hover py-16 md:py-24 border-t border-border"
        >
          <div className="max-w-7xl mx-auto px-4 md:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6">
              <div className="rounded-xl overflow-hidden border border-border-strong bg-surface">
                <img
                  src={homeWorkflowOrchard}
                  alt={t(
                    'Vườn sầu riêng hộ gia đình tại Đồng bằng sông Cửu Long trong ánh sáng ban ngày dịu nhẹ'
                  )}
                  className="w-full h-auto object-cover aspect-[4/3]"
                />
              </div>
            </div>

            <div className="lg:col-span-6">
              <h2 className="public-homepage-display text-[28px] leading-[36px] md:text-[36px] md:leading-[44px] font-semibold tracking-[-0.015em] text-text mb-8">
                {t('Từ quan sát đến lịch chăm sóc')}
              </h2>

              <ol className="divide-y divide-border-strong border-y border-border-strong">
                <li className="py-6 flex gap-5 items-start">
                  <span className="public-homepage-display text-2xl leading-8 font-semibold text-brand-accent-control shrink-0">
                    01.
                  </span>
                  <div>
                    <h3 className="text-lg leading-[26px] font-semibold text-text mb-1">
                      {t('Chọn khu vực')}
                    </h3>
                    <p className="text-sm leading-[22px] text-text-secondary">
                      {t('Xem số đo, cảnh báo và việc đã thực hiện.')}
                    </p>
                  </div>
                </li>
                <li className="py-6 flex gap-5 items-start">
                  <span className="public-homepage-display text-2xl leading-8 font-semibold text-brand-accent-control shrink-0">
                    02.
                  </span>
                  <div>
                    <h3 className="text-lg leading-[26px] font-semibold text-text mb-1">
                      {t('Xem căn cứ')}
                    </h3>
                    <p className="text-sm leading-[22px] text-text-secondary">
                      {t('Đọc tài liệu được trích dẫn cùng dữ liệu của khu.')}
                    </p>
                  </div>
                </li>
                <li className="py-6 flex gap-5 items-start">
                  <span className="public-homepage-display text-2xl leading-8 font-semibold text-brand-accent-control shrink-0">
                    03.
                  </span>
                  <div>
                    <h3 className="text-lg leading-[26px] font-semibold text-text mb-1">
                      {t('Rà soát và xác nhận')}
                    </h3>
                    <p className="text-sm leading-[22px] text-text-secondary">
                      {t('Người dùng kiểm tra đề xuất trước khi đưa công việc vào lịch.')}
                    </p>
                  </div>
                </li>
              </ol>

              <p className="mt-6 text-sm leading-[22px] text-text-muted">
                {t('Bạn rà soát đề xuất và quyết định công việc đưa vào lịch.')}
              </p>
            </div>
          </div>
        </section>

        {/* Closing CTA Block */}
        <section className="w-full bg-[#0F172A] text-white py-14 md:py-16">
          <div className="max-w-7xl mx-auto px-4 md:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <h2 className="public-homepage-display text-[28px] leading-[36px] md:text-[36px] md:leading-[44px] font-semibold tracking-[-0.015em] text-white">
              {t('Bắt đầu với khu vườn của bạn')}
            </h2>
            <Link
              to="/login"
              data-testid="home-closing-login"
              className="inline-flex items-center justify-center min-h-[44px] px-7 py-3 rounded-xl text-sm font-medium public-homepage-btn-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AFEF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F172A] shrink-0"
            >
              {t('Đăng nhập')}
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="w-full bg-[#0F172A] text-white border-t border-white/10">
        <div className="w-full max-w-7xl mx-auto px-4 md:px-8 py-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4 text-center sm:text-left">
            <span className="public-homepage-display text-xl leading-7 font-semibold text-white">
              DuriCare
            </span>
            <span className="text-sm text-[#CBD5E1]">
              {t('Đồ án tốt nghiệp · Trường Đại học Cần Thơ')}
            </span>
          </div>
          <nav aria-label={t('Liên kết chân trang')} className="flex flex-wrap items-center justify-center gap-6">
            <a
              href="#tinh-nang"
              onClick={scrollToSection('tinh-nang')}
              className="inline-flex items-center min-h-[44px] text-[#CBD5E1] text-xs font-medium hover:text-[#00AFEF] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AFEF] rounded-lg px-2"
            >
              {t('Tính năng')}
            </a>
            <a
              href="#cach-hoat-dong"
              onClick={scrollToSection('cach-hoat-dong')}
              className="inline-flex items-center min-h-[44px] text-[#CBD5E1] text-xs font-medium hover:text-[#00AFEF] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AFEF] rounded-lg px-2"
            >
              {t('Cách hoạt động')}
            </a>
            <Link
              to="/login"
              data-testid="home-footer-login"
              className="inline-flex items-center min-h-[44px] text-white text-xs font-medium hover:text-[#00AFEF] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00AFEF] rounded-lg px-2"
            >
              {t('Đăng nhập')}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
