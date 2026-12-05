// Words for catalog names on the pages. A name with no entry is shown as it is.
export const CHANNEL_LABEL: Record<string, string> = { email: 'Email', sms: 'Text messages (SMS)' };
export const PURPOSE_LABEL: Record<string, string> = { newsletter: 'Newsletter', product_updates: 'Product updates', promotional: 'Offers and promotions', transactional: 'Transactional' };
export const label = (m: Record<string, string>, k: string) => m[k] ?? k;
export const STATUS_WORDS: Record<string, string> = { on: 'on', pending: 'waiting for confirmation', off: 'off' };
