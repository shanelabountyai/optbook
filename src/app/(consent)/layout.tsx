// public: the scope banner and footer; renders no data
import { ScopeBlock } from '@/app/_optbook/public-ui';

// The public consent pages (D-091): no session, no navigation, the scope block from README.md and the footer.
export default function ConsentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <aside aria-label="About optbook">
        <ScopeBlock />
      </aside>
      <footer>
        <p>optbook, a build-log project by Lab Intelligence. Synthetic data only; every send is a mock.</p>
      </footer>
    </>
  );
}
