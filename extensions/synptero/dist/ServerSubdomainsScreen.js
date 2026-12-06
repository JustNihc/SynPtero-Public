import React, { useCallback, useEffect, useState } from 'react';
import {
    httpErrorToHuman,
    toast,
    useCurrentServerRequired,
    useServerPermission,
} from '@pterodactyl/sdk';
import { http } from '@pterodactyl/sdk/api';

const h = React.createElement;

const STYLES = `
.sp-srv-wrap { max-width: 980px; margin: 0 auto; padding: 1.25rem; color: var(--foreground, #f1f5f9); font-family: inherit; }
.sp-srv-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
.sp-srv-title { margin: 0; font-size: 1.4rem; font-weight: 700; letter-spacing: -0.02em; }
.sp-srv-sub { margin: 0.25rem 0 0; font-size: 0.875rem; color: var(--muted-foreground, #94a3b8); }
.sp-srv-card { background: var(--card, #111418); border: 1px solid var(--border, rgba(255,255,255,0.09)); border-radius: var(--radius, 0.65rem); padding: 1.15rem 1.25rem; margin-bottom: 1rem; }
.sp-srv-card h3 { margin: 0 0 0.35rem; font-size: 1rem; font-weight: 600; }
.sp-srv-desc { margin: 0 0 1rem; font-size: 0.84rem; color: var(--muted-foreground, #94a3b8); line-height: 1.45; }
.sp-srv-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem; margin-bottom: 0.9rem; }
.sp-srv-field label { display: block; font-size: 0.78rem; font-weight: 500; margin-bottom: 0.35rem; color: var(--muted-foreground, #94a3b8); }
.sp-srv-input { width: 100%; box-sizing: border-box; background: var(--background, #090b0e); color: var(--foreground, #f8fafc); border: 1px solid var(--border, rgba(255,255,255,0.14)); border-radius: var(--radius, 0.45rem); padding: 0.55rem 0.75rem; font-size: 0.875rem; outline: none; }
.sp-srv-input:focus { border-color: var(--primary, #38bdf8); }
.sp-srv-actions { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; }
.sp-srv-btn { background: var(--primary, #087dc1); color: var(--primary-foreground, #fff); border: none; border-radius: var(--radius, 0.45rem); padding: 0.55rem 1rem; font-size: 0.84rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 0.4rem; text-decoration: none; }
.sp-srv-btn:hover:not(:disabled) { filter: brightness(1.08); }
.sp-srv-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.sp-srv-btn.secondary { background: var(--muted, rgba(255,255,255,0.08)); color: var(--foreground, #f8fafc); border: 1px solid var(--border, rgba(255,255,255,0.12)); }
.sp-srv-btn.danger { background: rgba(239,68,68,0.16); color: #fca5a5; border: 1px solid rgba(239,68,68,0.35); }
.sp-srv-btn.sm { padding: 0.32rem 0.68rem; font-size: 0.78rem; }
.sp-srv-alert { padding: 0.75rem 1rem; border-radius: var(--radius, 0.45rem); font-size: 0.84rem; margin-bottom: 1rem; line-height: 1.45; }
.sp-srv-alert.info { background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.3); color: #bae6fd; }
.sp-srv-alert.warn { background: rgba(245,158,11,0.12); border: 1px solid rgba(245,158,11,0.35); color: #fde68a; }
.sp-srv-alert.ok { background: rgba(34,197,94,0.12); border: 1px solid rgba(34,197,94,0.35); color: #bbf7d0; }
.sp-srv-alert.err { background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.35); color: #fecaca; }
.sp-srv-badge { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.72rem; font-weight: 600; }
.sp-srv-badge.ok { background: rgba(34,197,94,0.16); color: #4ade80; border: 1px solid rgba(34,197,94,0.3); }
.sp-srv-badge.warn { background: rgba(245,158,11,0.16); color: #fbbf24; border: 1px solid rgba(245,158,11,0.3); }
.sp-srv-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
.sp-srv-table th, .sp-srv-table td { text-align: left; padding: 0.6rem 0.7rem; border-bottom: 1px solid var(--border, rgba(255,255,255,0.08)); }
.sp-srv-table th { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted-foreground, #94a3b8); }
.sp-srv-check { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.84rem; cursor: pointer; margin-bottom: 0.9rem; }
`;

function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById('synptero-srv-sub-styles')) return;
    const style = document.createElement('style');
    style.id = 'synptero-srv-sub-styles';
    style.textContent = STYLES;
    document.head.appendChild(style);
}

export default function ServerSubdomainsScreen() {
    const server = useCurrentServerRequired();
    const identifier = server?.attributes?.identifier || '';
    const serverName = server?.attributes?.name || 'Server';
    const canManage = useServerPermission('allocation.update');

    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [data, setData] = useState({ is_admin: false, server: null, domains: [], records: [] });
    const [feedback, setFeedback] = useState(null);

    const [prefix, setPrefix] = useState('');
    const [domain, setDomain] = useState('');
    const [srvType, setSrvType] = useState('minecraft');
    const [customSvc, setCustomSvc] = useState('');
    const [customProto, setCustomProto] = useState('tcp');
    const [updateAlias, setUpdateAlias] = useState(true);

    const apiBase = `/api/client/servers/${identifier}/extensions/synptero`;

    useEffect(() => {
        ensureStyles();
    }, []);

    const fetchData = useCallback(async () => {
        if (!identifier) return;
        try {
            const res = await http.get(`${apiBase}/subdomains`);
            const d = res.data || { is_admin: false, server: null, domains: [], records: [] };
            setData(d);
            if (d.domains && d.domains.length > 0) {
                setDomain((prev) => prev || d.domains[0].domain);
            }
        } catch (err) {
            setFeedback({ type: 'err', text: err?.response?.data?.message || httpErrorToHuman(err) });
        } finally {
            setLoading(false);
        }
    }, [apiBase, identifier]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleCreate = async (e) => {
        e.preventDefault();
        const chosenDomain = domain || (data.domains[0] && data.domains[0].domain) || '';
        if (!prefix.trim() || !chosenDomain) return;
        setBusy(true);
        setFeedback(null);
        try {
            const res = await http.post(`${apiBase}/subdomains`, {
                subdomain: prefix.trim(),
                domain: chosenDomain,
                srv_type: srvType,
                custom_service: srvType === 'custom' ? customSvc.trim() : '',
                custom_proto: srvType === 'custom' ? customProto : 'tcp',
                update_alias: updateAlias,
            });
            const msg = res?.data?.message || 'Subdomain created.';
            setPrefix('');
            setFeedback({ type: 'ok', text: msg });
            toast.success(msg);
            await fetchData();
        } catch (err) {
            const msg = err?.response?.data?.message || httpErrorToHuman(err);
            setFeedback({ type: 'err', text: msg });
            toast.error(msg);
        } finally {
            setBusy(false);
        }
    };

    const handleDelete = async (rec) => {
        setBusy(true);
        setFeedback(null);
        try {
            const res = await http.post(`${apiBase}/subdomains/delete`, { id: rec.id });
            const msg = res?.data?.message || `Deleted ${rec.fqdn}.`;
            setFeedback({ type: 'ok', text: msg });
            toast.success(msg);
            await fetchData();
        } catch (err) {
            const msg = err?.response?.data?.message || httpErrorToHuman(err);
            setFeedback({ type: 'err', text: msg });
            toast.error(msg);
        } finally {
            setBusy(false);
        }
    };

    const copyText = (text) => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(() => toast.success(`Copied ${text}`)).catch(() => {});
        }
    };

    const domains = data.domains || [];
    const records = data.records || [];
    const srvInfo = data.server || {};
    const activeDomain = domain || (domains[0] ? domains[0].domain : '');
    const canWrite = canManage || data.is_admin;

    return h('div', { className: 'sp-srv-wrap' },
        h('div', { className: 'sp-srv-head' },
            h('div', null,
                h('h1', { className: 'sp-srv-title' }, 'Subdomains'),
                h('p', { className: 'sp-srv-sub' },
                    `Create a custom address for ${serverName}${srvInfo.port ? ` (port ${srvInfo.port})` : ''} so players can join without typing an IP or port.`
                )
            ),
            h('div', { className: 'sp-srv-actions' },
                h('button', { type: 'button', className: 'sp-srv-btn secondary sm', disabled: busy || loading, onClick: fetchData }, 'Refresh'),
                data.is_admin && h('a', { href: '/panel/synptero', className: 'sp-srv-btn secondary sm' }, 'Manage Domains (Admin)')
            )
        ),

        feedback && h('div', { className: `sp-srv-alert ${feedback.type}` }, feedback.text),

        !loading && domains.length === 0 && h('div', { className: 'sp-srv-alert warn' },
            data.is_admin
                ? h('span', null,
                    'No base domains are configured yet. Go to ',
                    h('a', { href: '/panel/synptero', style: { color: '#fff', textDecoration: 'underline', fontWeight: 600 } }, 'Admin → SynPtero → Subdomains'),
                    ' to connect Cloudflare (auto-DNS) or add a manual domain.'
                )
                : 'No subdomain domains are currently available. Please contact an administrator to enable a domain.'
        ),

        canWrite && domains.length > 0 && h('div', { className: 'sp-srv-card' },
            h('h3', null, 'Create Subdomain'),
            h('p', { className: 'sp-srv-desc' },
                'Pick a prefix and domain. Minecraft Java, TeamSpeak, and FiveM presets automatically configure an SRV record so players connect without needing a port.'
            ),
            h('form', { onSubmit: handleCreate },
                h('div', { className: 'sp-srv-row' },
                    h('div', { className: 'sp-srv-field' },
                        h('label', null, 'Subdomain Prefix (e.g. play, oneblock, hub)'),
                        h('input', {
                            className: 'sp-srv-input',
                            required: true,
                            value: prefix,
                            placeholder: 'play',
                            onChange: (e) => setPrefix(e.target.value),
                        })
                    ),
                    h('div', { className: 'sp-srv-field' },
                        h('label', null, 'Domain'),
                        h('select', {
                            className: 'sp-srv-input',
                            required: true,
                            value: activeDomain,
                            onChange: (e) => setDomain(e.target.value),
                        },
                            domains.map((d) =>
                                h('option', { key: d.domain, value: d.domain },
                                    `${d.domain}${d.provider === 'cloudflare' ? ' (Auto DNS)' : ''}`
                                )
                            )
                        )
                    ),
                    h('div', { className: 'sp-srv-field' },
                        h('label', null, 'Game / Protocol Preset'),
                        h('select', {
                            className: 'sp-srv-input',
                            value: srvType,
                            onChange: (e) => setSrvType(e.target.value),
                        },
                            h('option', { value: 'minecraft' }, 'Minecraft Java (SRV — no port needed)'),
                            h('option', { value: 'none' }, 'A / CNAME Only (Bedrock, Rust, Bots, Web)'),
                            h('option', { value: 'teamspeak' }, 'TeamSpeak 3 (SRV)'),
                            h('option', { value: 'fivem' }, 'FiveM (SRV)'),
                            h('option', { value: 'custom' }, 'Custom SRV')
                        )
                    )
                ),
                srvType === 'custom' && h('div', { className: 'sp-srv-row' },
                    h('div', { className: 'sp-srv-field' },
                        h('label', null, 'Custom SRV Service (e.g. _mumble)'),
                        h('input', { className: 'sp-srv-input', required: true, value: customSvc, placeholder: '_mumble', onChange: (e) => setCustomSvc(e.target.value) })
                    ),
                    h('div', { className: 'sp-srv-field' },
                        h('label', null, 'Protocol'),
                        h('select', { className: 'sp-srv-input', value: customProto, onChange: (e) => setCustomProto(e.target.value) },
                            h('option', { value: 'tcp' }, 'TCP (_tcp)'),
                            h('option', { value: 'udp' }, 'UDP (_udp)')
                        )
                    )
                ),
                h('label', { className: 'sp-srv-check' },
                    h('input', { type: 'checkbox', checked: updateAlias, onChange: (e) => setUpdateAlias(e.target.checked) }),
                    'Update this server\'s displayed address to match the subdomain'
                ),
                prefix.trim() && activeDomain && h('div', { className: 'sp-srv-alert info' },
                    'Players will connect to: ',
                    h('strong', null, `${prefix.trim().toLowerCase()}.${activeDomain}`),
                    srvType === 'none' && srvInfo.port ? `:${srvInfo.port}` : ' (no port required!)'
                ),
                h('div', { className: 'sp-srv-actions' },
                    h('button', { type: 'submit', className: 'sp-srv-btn', disabled: busy || !prefix.trim() },
                        busy ? 'Creating...' : 'Create Subdomain'
                    )
                )
            )
        ),

        h('div', { className: 'sp-srv-card' },
            h('h3', null, `Active Subdomains (${records.length})`),
            loading
                ? h('p', { className: 'sp-srv-desc', style: { marginBottom: 0 } }, 'Loading subdomains...')
                : records.length === 0
                    ? h('p', { className: 'sp-srv-desc', style: { marginBottom: 0 } }, 'No subdomains assigned to this server yet.')
                    : h('div', { style: { overflowX: 'auto' } },
                        h('table', { className: 'sp-srv-table' },
                            h('thead', null,
                                h('tr', null,
                                    h('th', null, 'Address'),
                                    h('th', null, 'DNS Details'),
                                    h('th', null, 'Status'),
                                    h('th', null, 'Actions')
                                )
                            ),
                            h('tbody', null,
                                records.map((r) => {
                                    const joinAddr = r.srv_name ? r.fqdn : `${r.fqdn}:${r.port}`;
                                    return h('tr', { key: r.id },
                                        h('td', null, h('strong', null, joinAddr)),
                                        h('td', { style: { fontFamily: 'monospace', fontSize: '0.78rem' } },
                                            h('div', null, `${r.record_type || 'A'} → ${r.target}`),
                                            r.srv_name && h('div', { style: { color: 'var(--muted-foreground, #94a3b8)' } },
                                                `SRV ${r.srv_name} → port ${r.port}`
                                            )
                                        ),
                                        h('td', null,
                                            h('span', { className: `sp-srv-badge ${r.dns_synced ? 'ok' : 'warn'}` },
                                                r.dns_synced ? 'Live (Cloudflare)' : 'Manual DNS'
                                            )
                                        ),
                                        h('td', null,
                                            h('div', { className: 'sp-srv-actions' },
                                                h('button', { type: 'button', className: 'sp-srv-btn secondary sm', onClick: () => copyText(joinAddr) }, 'Copy'),
                                                canWrite && h('button', { type: 'button', className: 'sp-srv-btn danger sm', disabled: busy, onClick: () => handleDelete(r) }, 'Delete')
                                            )
                                        )
                                    );
                                })
                            )
                        )
                    )
        )
    );
}
