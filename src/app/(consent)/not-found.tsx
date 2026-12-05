// public: the neutral page for every public link that allows nothing (D-092); renders no data
import { NeutralMain } from '@/app/_optbook/public-ui';

export const metadata = { title: 'Link not usable', robots: { index: false, follow: false } };

export default function NeutralNotFound() {
  return <NeutralMain />;
}
