import { requireOrg } from '@/core/authz/guards';
import { OPTBOOK } from '@/lib/optbook/config';
import { ruleRows, ruleSetVersions } from '@/lib/optbook/rules';

export const metadata = { title: 'Rule sets' };

// The rule sets, read-only (Q-8: there is no editor; a change is a pull request to config/optbook/rule-sets.json).
export default async function RulesPage({ params }: { params: Promise<{ org: string }> }) {
  await requireOrg((await params).org);
  const { region_map: map, catalog } = OPTBOOK.config;
  return (
    <main>
      <h1>Rule sets</h1>
      <p>
        Read-only. Every name and value here is invented and illustrative; optbook is not legal advice. A field marked <strong>[legal review]</strong> is one a real deployment would need a qualified person to decide.
      </p>
      <h2>Region map</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Region fact</th>
            <th scope="col">Rule set</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(map.map).map(([region, id]) => (
            <tr key={region}>
              <td>{region}</td>
              <td>{id}</td>
            </tr>
          ))}
          <tr>
            <td>any other region, or none</td>
            <td>
              {map.default} <strong>[legal review]</strong>
            </td>
          </tr>
        </tbody>
      </table>
      {ruleSetVersions().map(({ id, versions }) =>
        versions.map((rs) => (
          <section key={`${id}-${rs.version}`} aria-labelledby={`rs-${id}-${rs.version}`}>
            <h2 id={`rs-${id}-${rs.version}`}>
              {id} version {rs.version}, in force from {rs.effective_from}
            </h2>
            <table>
              <thead>
                <tr>
                  <th scope="col">Field</th>
                  <th scope="col">Value</th>
                </tr>
              </thead>
              <tbody>
                {ruleRows(rs).map((r) => (
                  <tr key={r.field}>
                    <th scope="row">
                      {r.field}
                      {r.legalReview && (
                        <>
                          {' '}
                          <strong>[legal review]</strong>
                        </>
                      )}
                    </th>
                    <td>{r.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )),
      )}
      <h2>Catalog</h2>
      <p>Channels: {catalog.channels.join(', ')}.</p>
      <table>
        <caption>Purposes</caption>
        <thead>
          <tr>
            <th scope="col">Purpose</th>
            <th scope="col">Class</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(catalog.purposes).map(([p, v]) => (
            <tr key={p}>
              <td>{p}</td>
              <td>
                {v.class}
                {v.class === 'transactional' && (
                  <>
                    {' '}
                    <strong>[legal review]</strong>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <table>
        <caption>Frequency choices a contact can make</caption>
        <thead>
          <tr>
            <th scope="col">Choice</th>
            <th scope="col">Limit</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(catalog.frequency_choices).map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{v ? `${v.max} per ${v.window_days} days` : 'the rule set’s cap only'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
