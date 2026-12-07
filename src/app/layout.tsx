// public: the root shell; renders no data
import './optbook.css';

// optbook (work item 3.9): page titles carry optbook and Lab Intelligence; one footer names Lab Intelligence.
export const metadata = { title: { template: '%s · optbook · Lab Intelligence', default: 'optbook · Lab Intelligence' } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <footer>
          <p>optbook: a learning and portfolio build-log project by Lab Intelligence. Synthetic data only; not deployed; every send is a mock.</p>
        </footer>
      </body>
    </html>
  );
}
