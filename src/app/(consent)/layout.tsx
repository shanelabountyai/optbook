// public: the scope banner and footer; renders no data
import { ScopeBlock } from '@/app/_optbook/public-ui';

// The public consent pages (D-091): no session, no navigation, and the scope block from README.md. The Lab
// Intelligence footer comes from the root layout.
export default function ConsentLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="public">
      {children}
      <aside aria-label="About optbook">
        <ScopeBlock />
      </aside>
    </div>
  );
}
