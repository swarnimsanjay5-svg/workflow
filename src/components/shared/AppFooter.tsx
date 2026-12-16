interface AppFooterProps {
  className?: string;
}

export function AppFooter({ className = '' }: AppFooterProps) {
  return (
    <footer
      className={`border-t border-slate-200/80 bg-white/80 px-4 py-3 text-center text-xs text-slate-500 backdrop-blur-xs dark:border-[#16241D] dark:bg-[#040706]/85 dark:text-zinc-400 ${className}`}
    >
      <p>
        Made with love by{' '}
        <span className="font-semibold text-slate-900 dark:text-[#00E599]">Swarnim</span> ❤️
      </p>
    </footer>
  );
}
