import Link from 'next/link';
import { requireOrg } from '@/core/authz/guards';
import { can } from '@/core/authz/permissions';
import { ActionForm } from '@/core/ui/action-form';
import { CHANNEL_LABEL, label } from '@/app/_optbook/labels';
import { OPTBOOK } from '@/lib/optbook/config';
import { contactList } from '@/lib/optbook/views';
import { addContact, findContact } from './actions';

export const metadata = { title: 'Contacts' };

export default async function ContactsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg((await params).org);
  const q = await searchParams;
  const page = typeof q.page === 'string' && /^\d{1,6}$/.test(q.page) ? Number(q.page) : 0;
  const list = await contactList(ctx, page);
  const base = `/o/${ctx.slug}/contacts`;
  const channels = OPTBOOK.config.catalog.channels;
  return (
    <main>
      <h1>Contacts</h1>
      <section aria-labelledby="find-h">
        <h2 id="find-h">Find a contact</h2>
        <ActionForm action={findContact.bind(null, ctx.slug)}>
          <label htmlFor="find-channel">Channel</label>{' '}
          <select id="find-channel" name="channel">
            {channels.map((c) => (
              <option key={c} value={c}>
                {label(CHANNEL_LABEL, c)}
              </option>
            ))}
          </select>{' '}
          <label htmlFor="find-identifier">Address or number</label> <input id="find-identifier" name="identifier" autoComplete="off" required />{' '}
          <button type="submit">Find</button>
        </ActionForm>
      </section>
      <section aria-labelledby="list-h">
        <h2 id="list-h">All contacts, newest first</h2>
        {list.rows.length === 0 ? (
          <p>No contacts yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Contact</th>
                <th scope="col">Channels on file</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link href={`${base}/${r.id}`}>{r.displayName ?? r.id}</Link>
                  </td>
                  <td>{r.channels.length ? r.channels.map((c) => label(CHANNEL_LABEL, c)).join(', ') : 'none'}</td>
                  <td>{r.createdAt.toISOString().slice(0, 19)}Z</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p>
          {page > 0 && <Link href={`${base}?page=${page - 1}`}>Newer</Link>} {list.more && <Link href={`${base}?page=${page + 1}`}>Older</Link>}
        </p>
      </section>
      {can(ctx.role, 'org.update') && (
        <section aria-labelledby="add-h">
          <h2 id="add-h">Add a contact</h2>
          <p>Synthetic data only: addresses on example.com, numbers +1555010xxxx. No opt-in is recorded here; consent comes from the contact, an import or a held-row approval.</p>
          <ActionForm action={addContact.bind(null, ctx.slug)}>
            <p>
              <label htmlFor="add-name">Display name</label> <input id="add-name" name="displayName" />
            </p>
            <p>
              <label htmlFor="add-email">Email address</label> <input id="add-email" name="email" type="email" />
            </p>
            <p>
              <label htmlFor="add-sms">Mobile number</label> <input id="add-sms" name="sms" />
            </p>
            <p>
              <label htmlFor="add-region">Region (fact)</label>{' '}
              <select id="add-region" name="region" defaultValue="">
                <option value="">none</option>
                {Object.keys(OPTBOOK.config.region_map.map).map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </p>
            <p>
              <label htmlFor="add-offset">UTC offset in minutes (fact)</label> <input id="add-offset" name="utcOffsetMinutes" inputMode="numeric" />
            </p>
            <button type="submit">Add contact</button>
          </ActionForm>
        </section>
      )}
    </main>
  );
}
