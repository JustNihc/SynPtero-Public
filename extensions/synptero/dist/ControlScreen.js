import React, { useState, useEffect, useCallback, useRef } from 'react';
import { http, httpErrorToHuman, toast } from '@pterodactyl/sdk';

const h = React.createElement;
const API = '/api/admin/extensions/synptero';
const LONG_REQ = { timeout: 180000 };

const STYLES = `
.sp-wrap { max-width: 1160px; margin: 0 auto; padding: 1.25rem; color: var(--foreground, #f1f5f9); font-family: inherit; }
.sp-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1.25rem; }
.sp-title { font-size: 1.5rem; font-weight: 700; margin: 0; letter-spacing: -0.02em; }
.sp-sub { margin: 0.25rem 0 0; font-size: 0.875rem; color: var(--muted-foreground, #94a3b8); }
.sp-tabs { display: flex; flex-wrap: wrap; gap: 0.4rem; border-bottom: 1px solid var(--border, rgba(255,255,255,0.1)); padding-bottom: 0.75rem; margin-bottom: 1.25rem; }
.sp-tab { background: transparent; color: var(--muted-foreground, #94a3b8); border: 1px solid transparent; padding: 0.5rem 0.9rem; border-radius: var(--radius, 0.5rem); font-size: 0.85rem; font-weight: 500; cursor: pointer; transition: all 0.15s ease; }
.sp-tab:hover { color: var(--foreground, #fff); background: var(--muted, rgba(255,255,255,0.05)); }
.sp-tab.active { color: var(--foreground, #fff); background: var(--card, rgba(255,255,255,0.08)); border-color: var(--border, rgba(255,255,255,0.15)); }
.sp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.85rem; margin-bottom: 1rem; }
.sp-card { background: var(--card, #111418); border: 1px solid var(--border, rgba(255,255,255,0.09)); border-radius: var(--radius, 0.5rem); padding: 1.15rem; margin-bottom: 1rem; }
.sp-card h3 { margin: 0 0 0.35rem; font-size: 1rem; font-weight: 600; }
.sp-card p.sp-desc { margin: 0 0 1rem; font-size: 0.84rem; color: var(--muted-foreground, #94a3b8); line-height: 1.45; }
.sp-stat-label { font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted-foreground, #94a3b8); margin-bottom: 0.3rem; }
.sp-stat-val { font-size: 1.02rem; font-weight: 600; word-break: break-all; }
.sp-badge { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.74rem; font-weight: 600; border: 1px solid transparent; }
.sp-badge.ok { background: rgba(16,185,129,0.14); color: #34d399; border-color: rgba(16,185,129,0.3); }
.sp-badge.warn { background: rgba(245,158,11,0.14); color: #fbbf24; border-color: rgba(245,158,11,0.3); }
.sp-badge.err { background: rgba(239,68,68,0.14); color: #f87171; border-color: rgba(239,68,68,0.3); }
.sp-badge.muted { background: rgba(148,163,184,0.12); color: #94a3b8; border-color: rgba(148,163,184,0.22); }
.sp-services { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.sp-mode-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 0.75rem; margin-bottom: 1.1rem; }
.sp-mode { text-align: left; background: var(--background, #0b0d10); border: 1px solid var(--border, rgba(255,255,255,0.1)); border-radius: var(--radius, 0.5rem); padding: 0.85rem; cursor: pointer; transition: all 0.15s ease; color: inherit; }
.sp-mode:hover { border-color: rgba(255,255,255,0.28); }
.sp-mode.selected { border-color: var(--primary, #22d3ee); box-shadow: 0 0 0 1px var(--primary, #22d3ee); background: rgba(34,211,238,0.06); }
.sp-mode-title { font-weight: 600; font-size: 0.92rem; margin-bottom: 0.25rem; display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; }
.sp-mode-desc { font-size: 0.8rem; color: var(--muted-foreground, #94a3b8); line-height: 1.35; }
.sp-form-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem; margin-bottom: 0.9rem; }
.sp-field label { display: block; font-size: 0.8rem; font-weight: 500; margin-bottom: 0.35rem; color: var(--muted-foreground, #cbd5e1); }
.sp-input { width: 100%; box-sizing: border-box; background: var(--background, #090b0e); color: var(--foreground, #f8fafc); border: 1px solid var(--border, rgba(255,255,255,0.14)); border-radius: var(--radius, 0.45rem); padding: 0.55rem 0.75rem; font-size: 0.875rem; outline: none; }
.sp-input:focus { border-color: var(--primary, #22d3ee); }
.sp-actions { display: flex; flex-wrap: wrap; gap: 0.55rem; align-items: center; }
.sp-btn { background: var(--primary, #22d3ee); color: var(--primary-foreground, #041014); border: none; border-radius: var(--radius, 0.45rem); padding: 0.52rem 0.95rem; font-size: 0.84rem; font-weight: 600; cursor: pointer; transition: opacity 0.15s ease; }
.sp-btn:hover { opacity: 0.9; }
.sp-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.sp-btn.secondary { background: var(--muted, rgba(255,255,255,0.08)); color: var(--foreground, #f8fafc); border: 1px solid var(--border, rgba(255,255,255,0.12)); }
.sp-btn.danger { background: rgba(239,68,68,0.18); color: #fca5a5; border: 1px solid rgba(239,68,68,0.35); }
.sp-btn.sm { padding: 0.32rem 0.65rem; font-size: 0.76rem; }
.sp-alert { padding: 0.75rem 1rem; border-radius: var(--radius, 0.45rem); font-size: 0.84rem; margin-bottom: 1rem; line-height: 1.45; }
.sp-alert.info { background: rgba(56,189,248,0.1); border: 1px solid rgba(56,189,248,0.28); color: #bae6fd; }
.sp-alert.warn { background: rgba(245,158,11,0.12); border: 1px solid rgba(245,158,11,0.3); color: #fde68a; }
.sp-alert.err { background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.3); color: #fecaca; }
.sp-alert.ok { background: rgba(16,185,129,0.12); border: 1px solid rgba(16,185,129,0.3); color: #a7f3d0; }
.sp-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
.sp-table th, .sp-table td { text-align: left; padding: 0.55rem 0.7rem; border-bottom: 1px solid var(--border, rgba(255,255,255,0.08)); }
.sp-table th { font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted-foreground, #94a3b8); }
.sp-log { background: #05070a; color: #cbd5e1; border: 1px solid var(--border, rgba(255,255,255,0.1)); border-radius: var(--radius, 0.45rem); padding: 0.85rem; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.78rem; line-height: 1.45; max-height: 360px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
.sp-checkbox { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.84rem; cursor: pointer; margin-top: 0.25rem; }
.sp-code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; background: rgba(0,0,0,0.35); padding: 0.45rem 0.7rem; border-radius: 0.35rem; font-size: 0.8rem; word-break: break-all; }
`;

const MODES = [
    {
        id: 'playit-http',
        title: 'playit.gg Tunnel (HTTP)',
        badge: 'Port 80 • No Port Forward',
        desc: 'HTTP on Port 80 ONLY (Panel + Wings proxied cleanly). Point playit TCP/HTTP tunnel to 127.0.0.1:80.',
    },
    {
        id: 'playit-https',
        title: 'playit.gg Tunnel (HTTPS)',
        badge: 'Port 443 SSL or Edge SSL',
        desc: 'HTTPS via playit.gg (Server valid SSL on Port 443, or playit Web Edge SSL on Port 80). Proxies Wings so consoles never hang on Checking.',
    },
    {
        id: 'ip-http',
        title: 'Direct IP (HTTP)',
        badge: 'Port 80 • No Domain',
        desc: 'Strictly Port 80 HTTP at http://<IP>. Panel and Wings share Port 80 cleanly.',
    },
    {
        id: 'sslip-https',
        title: 'Free Auto-Domain (HTTPS)',
        badge: 'Port 443 • Let\'s Encrypt',
        desc: 'Strictly Port 443 HTTPS via <ip>.sslip.io with a verified Let\'s Encrypt SSL cert (no Port 80 overlap).',
    },
    {
        id: 'cloudflare-quick',
        title: 'Cloudflare Quick Tunnel (HTTPS)',
        badge: 'Edge SSL • Zero Port Forward',
        desc: 'Instant valid https://*.trycloudflare.com URL with Cloudflare edge SSL & Wings WebSocket proxy built in.',
    },
    {
        id: 'domain-http',
        title: 'Custom Domain (HTTP)',
        badge: 'Port 80 Only',
        desc: 'Strictly Port 80 HTTP for your custom domain. Panel and Wings share Port 80.',
    },
    {
        id: 'domain-https',
        title: 'Custom Domain (HTTPS)',
        badge: 'Port 443 • Valid SSL Required',
        desc: 'Strictly Port 443 HTTPS (no Port 80 overlap) using Let\'s Encrypt or your uploaded valid SSL cert. Proxies Wings over 443.',
    },
    {
        id: 'cloudflare-token',
        title: 'Custom Domain (Cloudflare Tunnel)',
        badge: 'Edge SSL • Zero Port Forward',
        desc: 'Cloudflare Zero Trust HTTPS with automatic Wings proxy over Port 443 — zero open router ports.',
    },
];

const SERVICE_LABELS = {
    nginx: 'NGINX',
    php_fpm: 'PHP 8.3 FPM',
    mariadb: 'MariaDB',
    redis: 'Redis',
    pteroq: 'Queue Worker',
    wings: 'Wings',
    docker: 'Docker',
    playit: 'playit.gg',
    tunnel: 'CF Tunnel',
};

function ensureStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('synptero-control-styles')) return;
    const style = document.createElement('style');
    style.id = 'synptero-control-styles';
    style.textContent = STYLES;
    document.head.appendChild(style);
}

function serviceBadgeClass(state) {
    if (state === 'active') return 'ok';
    if (state === 'failed') return 'err';
    if (state === 'inactive') return 'warn';
    return 'muted';
}

export default function ControlScreen() {
    const [tab, setTab] = useState('forwarding');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [data, setData] = useState(null);
    const [feedback, setFeedback] = useState(null);

    // Tab 1: Network forwarding + playit.gg + Valid SSL
    const [mode, setMode] = useState('playit-http');
    const [domain, setDomain] = useState('');
    const [sslEmail, setSslEmail] = useState('');
    const [cfToken, setCfToken] = useState('');
    const [behindProxy, setBehindProxy] = useState(false);
    const [playitSslMode, setPlayitSslMode] = useState('edge-80');
    const [sslDomain, setSslDomain] = useState('');
    const [sslCertPem, setSslCertPem] = useState('');
    const [sslKeyPem, setSslKeyPem] = useState('');
    const [playitSecret, setPlayitSecret] = useState('');
    const [playitClaimUrl, setPlayitClaimUrl] = useState('');

    // Tab 2: Account, Customer Accounts & Panel settings
    const [acctEmail, setAcctEmail] = useState('admin@example.com');
    const [acctUser, setAcctUser] = useState('admin');
    const [acctFirst, setAcctFirst] = useState('Admin');
    const [acctLast, setAcctLast] = useState('User');
    const [acctPassword, setAcctPassword] = useState('');
    const [newUserEmail, setNewUserEmail] = useState('');
    const [newUserName, setNewUserName] = useState('');
    const [newUserFirst, setNewUserFirst] = useState('');
    const [newUserLast, setNewUserLast] = useState('');
    const [newUserPass, setNewUserPass] = useState('');
    const [newUserRole, setNewUserRole] = useState('customer');
    const [appName, setAppName] = useState('Pterodactyl');
    const [timezone, setTimezone] = useState('UTC');
    const [defaultEmail, setDefaultEmail] = useState('admin@example.com');
    const [showAppKey, setShowAppKey] = useState(false);

    // Mail settings
    const [mailMailer, setMailMailer] = useState('smtp');
    const [mailHost, setMailHost] = useState('');
    const [mailPort, setMailPort] = useState('587');
    const [mailUser, setMailUser] = useState('');
    const [mailPass, setMailPass] = useState('');
    const [mailEnc, setMailEnc] = useState('tls');
    const [mailFrom, setMailFrom] = useState('admin@example.com');
    const [mailFromName, setMailFromName] = useState('SynPtero');
    const [testMailTo, setTestMailTo] = useState('');

    // Tab 3: Main Node & Ports
    const [aliasInput, setAliasInput] = useState('');
    const [portStart, setPortStart] = useState('25565');
    const [portEnd, setPortEnd] = useState('25575');
    const [nodeFqdn, setNodeFqdn] = useState('');
    const [nodeScheme, setNodeScheme] = useState('http');
    const [nodeProxy, setNodeProxy] = useState(false);
    const [nodeDaemonPort, setNodeDaemonPort] = useState('8080');
    const [nodeSftpPort, setNodeSftpPort] = useState('2022');
    const [nodeMem, setNodeMem] = useState('4096');
    const [nodeMemOver, setNodeMemOver] = useState('-1');
    const [nodeDisk, setNodeDisk] = useState('50000');
    const [nodeDiskOver, setNodeDiskOver] = useState('-1');
    const [nodeUpload, setNodeUpload] = useState('256');

    // Tab 4: Database hosts & credentials
    const [dbName, setDbName] = useState('Local MariaDB');
    const [dbHost, setDbHost] = useState('172.18.0.1');
    const [dbPort, setDbPort] = useState('3306');
    const [dbNodeId, setDbNodeId] = useState('');
    const [rotDbUser, setRotDbUser] = useState('pterodactyl');
    const [rotDbPass, setRotDbPass] = useState('');

    // Tab 5: Firewall & Service Logs
    const [fwPort, setFwPort] = useState('');
    const [fwProto, setFwProto] = useState('both');
    const [logSource, setLogSource] = useState('wings');
    const [serviceLogText, setServiceLogText] = useState('');

    // Tab 6: Updates, Eggs & Fast Files
    const [updateRunning, setUpdateRunning] = useState(false);
    const [updateLogText, setUpdateLogText] = useState('');
    const [gitToken, setGitToken] = useState('');
    const [eggsRunning, setEggsRunning] = useState(false);
    const [eggsLogText, setEggsLogText] = useState('');
    const eggsRunningRef = useRef(false);

    // Fast Files & Performance
    const [backupComp, setBackupComp] = useState('best_speed');
    const [selServerUuid, setSelServerUuid] = useState('');
    const [serverDirs, setServerDirs] = useState(['.']);
    const [serverArchives, setServerArchives] = useState([]);
    const [arcSource, setArcSource] = useState('.');
    const [arcFormat, setArcFormat] = useState('tar.gz');
    const [arcName, setArcName] = useState('');
    const [extArchive, setExtArchive] = useState('');
    const [extDest, setExtDest] = useState('.');
    const [filesRunning, setFilesRunning] = useState(false);
    const [filesLogText, setFilesLogText] = useState('');
    const filesRunningRef = useRef(false);
    const selServerUuidRef = useRef('');

    // Subdomain Manager
    const [subData, setSubData] = useState({ cloudflare_configured: false, domains: [], records: [] });
    const [cfDnsToken, setCfDnsToken] = useState('');
    const [cfDefaultTarget, setCfDefaultTarget] = useState('');
    const [manualDomain, setManualDomain] = useState('');
    const [manualTarget, setManualTarget] = useState('');
    const [subServerId, setSubServerId] = useState('');
    const [subPrefix, setSubPrefix] = useState('');
    const [subDomain, setSubDomain] = useState('');
    const [subSrvType, setSubSrvType] = useState('minecraft');
    const [subCustomSvc, setSubCustomSvc] = useState('');
    const [subCustomProto, setSubCustomProto] = useState('tcp');
    const [subTarget, setSubTarget] = useState('');
    const [subUpdateAlias, setSubUpdateAlias] = useState(true);

    useEffect(() => {
        selServerUuidRef.current = selServerUuid;
    }, [selServerUuid]);

    const hydratedRef = useRef(false);

    useEffect(() => {
        ensureStyles();
    }, []);

    const fetchStatus = useCallback(async () => {
        try {
            const res = await http.get(`${API}/status`);
            const d = res.data;
            setData(d);
            const sys = d.system || {};
            const st = sys.settings || {};
            const ml = sys.mail || {};
            const acct = d.account || {};

            if (!hydratedRef.current) {
                hydratedRef.current = true;
                if (sys.forwarding_mode) setMode(sys.forwarding_mode);
                if (sys.panel_domain) setDomain(sys.panel_domain);
                else if (sys.public_ip) setDomain(sys.public_ip);

                if (st.default_email) {
                    setSslEmail(st.default_email);
                    setDefaultEmail(st.default_email);
                }
                if (st.app_name) setAppName(st.app_name);
                if (st.timezone) setTimezone(st.timezone);
                if (st.db_host_user) setRotDbUser(st.db_host_user);

                if (acct.email) setAcctEmail(acct.email);
                if (acct.username) setAcctUser(acct.username);
                if (acct.name_first) setAcctFirst(acct.name_first);
                if (acct.name_last) setAcctLast(acct.name_last);

                if (ml.mailer) setMailMailer(ml.mailer);
                if (ml.host) setMailHost(ml.host);
                if (ml.port) setMailPort(String(ml.port));
                if (ml.username) setMailUser(ml.username);
                if (ml.encryption) setMailEnc(ml.encryption);
                if (ml.from_address) setMailFrom(ml.from_address);

                if (d.nodes && d.nodes.length > 0) {
                    const main = d.nodes.find((n) => n.name === 'main node') || d.nodes[0];
                    setDbNodeId(String(main.id));
                    setAliasInput(main.ip_alias || sys.public_ip || '');
                    setNodeFqdn(main.fqdn || sys.lan_ip || '');
                    setNodeScheme(main.scheme || 'http');
                    setNodeProxy(Boolean(main.behind_proxy));
                    setNodeDaemonPort(String(main.daemon_listen || 8080));
                    setNodeSftpPort(String(main.daemon_sftp || 2022));
                    setNodeMem(String(main.memory));
                    setNodeMemOver(String(main.memory_overallocate));
                    setNodeDisk(String(main.disk));
                    setNodeDiskOver(String(main.disk_overallocate));
                    setNodeUpload(String(main.upload_size || 256));
                } else if (sys.public_ip) {
                    setAliasInput(sys.public_ip);
                }
                if (d.servers && d.servers.length > 0) {
                    setSelServerUuid(d.servers[0].uuid);
                }
            }
            if (sys.update_running) setUpdateRunning(true);
            if (sys.eggs_importing) setEggsRunning(true);
            if (sys.files_job_running) setFilesRunning(true);
            if (sys.playit && sys.playit.claim_url) setPlayitClaimUrl(sys.playit.claim_url);
            if (sys.playit && sys.playit.claimed) setPlayitClaimUrl('');
        } catch (err) {
            toast.error(httpErrorToHuman(err));
        } finally {
            setLoading(false);
        }
    }, []);

    const fetchUpdateLog = useCallback(async () => {
        try {
            const res = await http.get(`${API}/update-log`);
            setUpdateRunning(Boolean(res.data.running));
            setUpdateLogText(res.data.log || '');
        } catch {
            // ignore transient polling errors while panel restarts during update
        }
    }, []);

    const fetchEggsLog = useCallback(async () => {
        try {
            const res = await http.get(`${API}/eggs/log`);
            const wasRunning = eggsRunningRef.current;
            const nowRunning = Boolean(res.data.running);
            eggsRunningRef.current = nowRunning;
            setEggsRunning(nowRunning);
            setEggsLogText(res.data.log || '');
            if (wasRunning && !nowRunning) {
                fetchStatus();
            }
        } catch {
            // ignore transient polling errors
        }
    }, [fetchStatus]);

    const fetchServiceLog = useCallback(async (src) => {
        try {
            const res = await http.get(`${API}/logs/${src}`);
            setServiceLogText(res.data.log || 'No log entries.');
        } catch (err) {
            setServiceLogText(httpErrorToHuman(err));
        }
    }, []);

    const fetchFilesLog = useCallback(async () => {
        try {
            const res = await http.get(`${API}/files/log`);
            const wasRunning = filesRunningRef.current;
            const nowRunning = Boolean(res.data.running);
            filesRunningRef.current = nowRunning;
            setFilesRunning(nowRunning);
            setFilesLogText(res.data.log || '');
            const curUuid = selServerUuidRef.current;
            if (wasRunning && !nowRunning && curUuid) {
                http.get(`${API}/files/list/${curUuid}`).then((r) => {
                    setServerDirs(r.data.dirs || ['.']);
                    setServerArchives(r.data.archives || []);
                }).catch(() => {});
            }
        } catch {
            // ignore transient polling errors
        }
    }, []);

    const fetchServerFileList = useCallback(async (uuid) => {
        if (!uuid) return;
        try {
            const res = await http.get(`${API}/files/list/${uuid}`);
            const dirs = res.data.dirs || ['.'];
            const arcs = res.data.archives || [];
            setServerDirs(dirs);
            setServerArchives(arcs);
            if (arcs.length > 0) setExtArchive(arcs[0].name);
            else setExtArchive('');
        } catch {
            setServerDirs(['.']);
            setServerArchives([]);
        }
    }, []);

    const fetchSubdomains = useCallback(async () => {
        try {
            const res = await http.get(`${API}/subdomains`);
            const sd = res.data || { cloudflare_configured: false, domains: [], records: [] };
            setSubData(sd);
            if (sd.domains && sd.domains.length > 0) {
                setSubDomain((prev) => prev || sd.domains[0].domain);
            }
        } catch {
            // ignore transient errors
        }
    }, []);

    useEffect(() => {
        fetchStatus();
        fetchUpdateLog();
        fetchEggsLog();
        fetchFilesLog();
        fetchSubdomains();
    }, [fetchStatus, fetchUpdateLog, fetchEggsLog, fetchFilesLog, fetchSubdomains]);

    useEffect(() => {
        if (tab === 'files' && selServerUuid) {
            fetchServerFileList(selServerUuid);
        }
    }, [tab, selServerUuid, fetchServerFileList]);

    useEffect(() => {
        if (!filesRunning && tab !== 'files') return undefined;
        const id = setInterval(() => {
            fetchFilesLog();
        }, filesRunning ? 2000 : 12000);
        return () => clearInterval(id);
    }, [filesRunning, tab, fetchFilesLog]);

    useEffect(() => {
        if (!eggsRunning && tab !== 'eggs') return undefined;
        const id = setInterval(() => {
            fetchEggsLog();
        }, eggsRunning ? 2500 : 12000);
        return () => clearInterval(id);
    }, [eggsRunning, tab, fetchEggsLog]);

    useEffect(() => {
        if (tab === 'system') {
            fetchServiceLog(logSource);
        }
    }, [tab, logSource, fetchServiceLog]);

    useEffect(() => {
        if (!updateRunning && tab !== 'updates') return undefined;
        const id = setInterval(() => {
            fetchUpdateLog();
        }, updateRunning ? 2500 : 10000);
        return () => clearInterval(id);
    }, [updateRunning, tab, fetchUpdateLog]);

    const runAction = async (fn, successFallback, opts = {}) => {
        setBusy(true);
        setFeedback(null);
        try {
            const res = await fn();
            const msg = res?.data?.message || successFallback || 'Done.';
            const newUrl = res?.data?.new_url || null;
            setFeedback({ type: 'ok', text: msg, newUrl });
            toast.success(msg);
            if (!opts.skipRefresh) {
                try { await fetchStatus(); } catch { /* port/scheme may have just switched */ }
                if (tab === 'subdomains') {
                    try { await fetchSubdomains(); } catch { /* ignore */ }
                }
            }
        } catch (err) {
            const msg = err?.response?.data?.message || httpErrorToHuman(err);
            setFeedback({ type: 'err', text: msg });
            toast.error(msg);
        } finally {
            setBusy(false);
        }
    };

    const sys = data?.system || {};
    const services = sys.services || {};
    const settings = sys.settings || {};
    const firewall = sys.firewall || {};
    const playit = sys.playit || {};
    const account = data?.account || {};
    const users = data?.users || [];
    const servers = data?.servers || [];
    const nodes = data?.nodes || [];
    const dbHosts = data?.database_hosts || [];
    const eggGroups = data?.egg_groups || [];
    const eggsTotal = data?.eggs_total || 0;
    const mainNode = nodes.find((n) => n.name === 'main node') || nodes[0] || null;

    // Auto-refresh status while waiting for user to approve playit.gg claim link
    useEffect(() => {
        if (!playit.claim_pending) return undefined;
        const id = setInterval(() => {
            fetchStatus();
        }, 4000);
        return () => clearInterval(id);
    }, [playit.claim_pending, fetchStatus]);

    const showDefaultPwWarn = account.using_default_password || settings.db_using_default_password;

    return h('div', { className: 'sp-wrap' },
        // Header
        h('div', { className: 'sp-header' },
            h('div', null,
                h('h1', { className: 'sp-title' }, 'SynPtero Control Center'),
                h('p', { className: 'sp-sub' }, 'Manage outside forwarding, SSL, account & DB passwords, main node ports, firewall, logs, and updates — zero Ubuntu console required.')
            ),
            h('div', { className: 'sp-actions' },
                h('button', {
                    type: 'button',
                    className: 'sp-btn secondary',
                    disabled: busy || loading,
                    onClick: () => { fetchStatus(); fetchUpdateLog(); if (tab === 'system') fetchServiceLog(logSource); },
                }, 'Refresh'),
                h('button', {
                    type: 'button',
                    className: 'sp-btn secondary',
                    disabled: busy,
                    onClick: () => runAction(() => http.post(`${API}/restart`), 'Services restarting cleanly...', { skipRefresh: true }),
                }, 'Restart All Services')
            )
        ),

        // Default password reminder (clickable jump to Account / DB tab)
        showDefaultPwWarn && h('div', { className: 'sp-alert warn' },
            h('strong', null, 'Default password active: '),
            account.using_default_password ? 'Your admin login is still using the default password "admin". ' : '',
            settings.db_using_default_password ? 'MariaDB database hosts are still using the default password "admin". ' : '',
            'You can change them right now under ',
            h('button', {
                type: 'button',
                className: 'sp-btn sm secondary',
                style: { marginLeft: '0.4rem' },
                onClick: () => setTab(account.using_default_password ? 'account' : 'databases'),
            }, account.using_default_password ? 'Change Admin Password' : 'Change MariaDB Password')
        ),

        // Warning if synptero-ctl sudo is missing
        data && !data.ctl_ok && h('div', { className: 'sp-alert err' },
            'System helper check failed: ', data.ctl_error
        ),

        // Feedback banner
        feedback && h('div', { className: `sp-alert ${feedback.type}` },
            h('span', null, feedback.text),
            feedback.newUrl && h('a', {
                href: `${feedback.newUrl}/panel/synptero`,
                target: '_blank',
                rel: 'noreferrer',
                className: 'sp-btn sm',
                style: { marginLeft: '0.75rem', textDecoration: 'none' },
            }, `Open ${feedback.newUrl} →`)
        ),

        // Top Overview Stats
        h('div', { className: 'sp-grid' },
            h('div', { className: 'sp-card' },
                h('div', { className: 'sp-stat-label' }, 'Active Panel URL & Port'),
                h('div', { className: 'sp-stat-val' }, sys.panel_url || (loading ? 'Loading...' : 'Not set')),
                h('div', { style: { marginTop: '0.4rem', display: 'flex', gap: '0.4rem', flexWrap: 'wrap' } },
                    h('span', { className: `sp-badge ${sys.nginx_port === 443 ? 'ok' : 'warn'}` },
                        sys.nginx_port === 443 ? 'NGINX Port 443 (HTTPS)' : 'NGINX Port 80 (HTTP)'
                    ),
                    sys.ssl_source && sys.ssl_source !== 'none' && h('span', { className: 'sp-badge ok' },
                        sys.ssl_source === 'custom'
                            ? 'Valid Custom SSL'
                            : sys.ssl_source === 'letsencrypt'
                                ? 'Valid Let\'s Encrypt SSL'
                                : 'Edge Tunnel SSL'
                    ),
                    sys.ssl_expiry && h('span', { className: 'sp-badge muted' }, `SSL exp: ${sys.ssl_expiry}`)
                )
            ),
            h('div', { className: 'sp-card' },
                h('div', { className: 'sp-stat-label' }, 'Server IPs'),
                h('div', { className: 'sp-stat-val' }, `Public: ${sys.public_ip || '—'}`),
                h('div', { style: { fontSize: '0.82rem', color: 'var(--muted-foreground, #94a3b8)', marginTop: '0.25rem' } },
                    `LAN: ${sys.lan_ip || '—'}`
                )
            ),
            h('div', { className: 'sp-card' },
                h('div', { className: 'sp-stat-label' }, 'Main Node & Ports'),
                h('div', { className: 'sp-stat-val' }, mainNode ? `${mainNode.name} (${Number(mainNode.allocations_count).toLocaleString()} ports)` : 'No node'),
                h('div', { style: { fontSize: '0.82rem', color: 'var(--muted-foreground, #94a3b8)', marginTop: '0.25rem' } },
                    mainNode ? `${mainNode.scheme}://${mainNode.fqdn}` : '—'
                )
            ),
            h('div', { className: 'sp-card' },
                h('div', { className: 'sp-stat-label' }, 'Versions & Resources'),
                h('div', { className: 'sp-stat-val' }, `Panel ${sys.panel_version || '—'} · Wings ${sys.wings_version || '—'}`),
                h('div', { style: { fontSize: '0.82rem', color: 'var(--muted-foreground, #94a3b8)', marginTop: '0.25rem' } },
                    sys.system ? `RAM ${sys.system.ram_used_mb}/${sys.system.ram_total_mb} MB · Disk ${sys.system.disk_used_gb}/${sys.system.disk_total_gb} GB` : '—'
                )
            )
        ),

        // Live Service Status Strip
        h('div', { className: 'sp-card', style: { padding: '0.85rem 1.1rem' } },
            h('div', { className: 'sp-services' },
                Object.entries(SERVICE_LABELS).map(([key, label]) =>
                    h('span', { key, className: `sp-badge ${serviceBadgeClass(services[key])}` },
                        `${label}: ${services[key] || 'unknown'}`
                    )
                )
            )
        ),

        // Navigation Tabs
        h('div', { className: 'sp-tabs' },
            [
                ['forwarding', 'Outside Forwarding & SSL'],
                ['account', `Accounts & Settings (${users.length})`],
                ['node', 'Main Node & Ports'],
                ['subdomains', `Subdomains (${(subData.records || []).length})`],
                ['files', filesRunning ? 'Fast Files (Working...)' : 'Fast Files & Performance'],
                ['databases', 'Database Hosts'],
                ['eggs', eggsRunning ? 'Egg Library (Syncing...)' : `Egg Library (${eggsTotal})`],
                ['system', 'Firewall, Services & Logs'],
                ['updates', updateRunning ? 'Updates (Running...)' : 'Updates & Cleanup'],
            ].map(([id, label]) =>
                h('button', {
                    key: id,
                    type: 'button',
                    className: `sp-tab${tab === id ? ' active' : ''}`,
                    onClick: () => setTab(id),
                }, label)
            )
        ),

        // =====================================================================
        // TAB 1: Outside World Forwarding & SSL (incl. playit.gg Agent Setup)
        // =====================================================================
        tab === 'forwarding' && h('div', null,
            // playit.gg Agent Card
            h('div', { className: 'sp-card' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.4rem' } },
                    h('h3', { style: { margin: 0 } }, 'playit.gg Agent (Zero Port Forwarding for Panel & Game Servers)'),
                    h('div', { className: 'sp-actions' },
                        h('span', { className: `sp-badge ${playit.claimed ? 'ok' : playit.installed ? 'warn' : 'muted'}` },
                            playit.claimed ? 'Linked to playit.gg' : (playit.installed ? 'Not Claimed Yet' : 'Not Installed')
                        ),
                        h('span', { className: `sp-badge ${serviceBadgeClass(services.playit)}` },
                            `Agent: ${services.playit || 'unknown'}`
                        )
                    )
                ),
                h('p', { className: 'sp-desc' },
                    'Link this Ubuntu machine to your playit.gg account directly from here. Once linked, create tunnels in playit.gg pointing to ',
                    h('strong', null, '127.0.0.1:80'), ' (Panel), ',
                    h('strong', null, '127.0.0.1:8080'), ' (Wings), or ',
                    h('strong', null, '127.0.0.1:<port>'), ' (any game server on main node).'
                ),
                (playitClaimUrl || playit.claim_url) && !playit.claimed && h('div', { className: 'sp-alert info' },
                    h('div', { style: { marginBottom: '0.4rem' } },
                        h('strong', null, 'Step 1: Open your playit.gg claim link and click Approve: ')
                    ),
                    h('div', { className: 'sp-actions' },
                        h('a', {
                            href: playitClaimUrl || playit.claim_url,
                            target: '_blank',
                            rel: 'noreferrer',
                            className: 'sp-btn sm',
                            style: { textDecoration: 'none' },
                        }, 'Open Claim Link on playit.gg'),
                        h('span', { className: 'sp-code' }, playitClaimUrl || playit.claim_url)
                    ),
                    playit.claim_pending && h('div', { style: { marginTop: '0.45rem', fontSize: '0.78rem' } },
                        'Waiting for approval in background — this page will update automatically as soon as you approve!'
                    )
                ),
                h('div', { className: 'sp-actions', style: { marginBottom: '0.9rem' } },
                    !playit.installed && h('button', {
                        type: 'button',
                        className: 'sp-btn',
                        disabled: busy,
                        onClick: () => runAction(() => http.post(`${API}/playit`, { action: 'install' }), 'playit.gg installed.'),
                    }, 'Install playit.gg Agent'),
                    h('button', {
                        type: 'button',
                        className: 'sp-btn',
                        disabled: busy,
                        onClick: () => runAction(async () => {
                            const res = await http.post(`${API}/playit`, { action: 'start-claim' });
                            if (res?.data?.claim_url) setPlayitClaimUrl(res.data.claim_url);
                            return res;
                        }, 'Claim link generated.'),
                    }, playit.claimed ? 'Generate New Claim Link' : 'Generate playit.gg Claim Link'),
                    h('a', {
                        href: 'https://playit.gg/account/tunnels',
                        target: '_blank',
                        rel: 'noreferrer',
                        className: 'sp-btn secondary',
                        style: { textDecoration: 'none' },
                    }, 'Open playit.gg Dashboard'),
                    playit.claimed && h('button', {
                        type: 'button',
                        className: 'sp-btn danger',
                        disabled: busy,
                        onClick: () => runAction(async () => {
                            const res = await http.post(`${API}/playit`, { action: 'reset' });
                            setPlayitClaimUrl('');
                            return res;
                        }, 'playit.gg agent reset.'),
                    }, 'Reset / Unlink Agent')
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/playit`, { action: 'set-secret', secret: playitSecret.trim() });
                            setPlayitSecret('');
                            return res;
                        }, 'playit.gg secret key saved.');
                    },
                },
                    h('div', { className: 'sp-form-row', style: { alignItems: 'end', marginBottom: 0 } },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Or Paste an Existing playit.gg Secret Key directly'),
                            h('input', {
                                className: 'sp-input',
                                type: 'password',
                                value: playitSecret,
                                placeholder: 'Paste hex secret key from playit.gg',
                                onChange: (e) => setPlayitSecret(e.target.value),
                            })
                        ),
                        h('div', { className: 'sp-actions' },
                            h('button', { type: 'submit', className: 'sp-btn secondary', disabled: busy || !playitSecret.trim() }, 'Save Secret Key')
                        )
                    )
                ),
                playit.status_text && h('pre', { className: 'sp-log', style: { marginTop: '0.85rem', maxHeight: '140px' } }, playit.status_text)
            ),

            // Panel URL & Forwarding Mode Card
            h('div', { className: 'sp-card' },
            h('h3', null, 'Forward Panel to the Outside World'),
            h('p', { className: 'sp-desc' },
                'Choose playit.gg, HTTP or HTTPS, with or without a custom domain. SynPtero automatically updates NGINX, SSL certificates, Cloudflare Tunnel, Panel APP_URL, and Main Node / Wings.'
            ),
            sys.tunnel_url && services.tunnel === 'active' && h('div', { className: 'sp-alert info' },
                'Active Cloudflare Quick Tunnel URL: ', h('strong', null, sys.tunnel_url)
            ),
            h('div', { className: 'sp-mode-grid' },
                MODES.map((m) =>
                    h('button', {
                        key: m.id,
                        type: 'button',
                        className: `sp-mode${mode === m.id ? ' selected' : ''}`,
                        onClick: () => {
                            setMode(m.id);
                            setFeedback(null);
                            if (m.id === 'ip-http') {
                                setDomain(sys.lan_ip || sys.public_ip || '');
                            } else if (m.id === 'sslip-https' && sys.sslip_domain) {
                                setDomain(sys.sslip_domain);
                            } else if (m.id === 'domain-http' || m.id === 'domain-https' || m.id === 'cloudflare-token') {
                                const cleaned = (domain || '').replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
                                if (/^\d+\.\d+\.\d+\.\d+$/.test(cleaned)) setDomain('');
                                else setDomain(cleaned);
                            }
                        },
                    },
                        h('div', { className: 'sp-mode-title' },
                            h('span', null, m.title),
                            h('span', { className: 'sp-badge muted' }, m.badge)
                        ),
                        h('div', { className: 'sp-mode-desc' }, m.desc)
                    )
                )
            ),
            h('form', {
                onSubmit: (e) => {
                    e.preventDefault();
                    const cleanedDomain = domain.trim().replace(/^https?:\/\//i, '').split('/')[0];
                    const payload = {
                        mode,
                        domain: (mode === 'cloudflare-quick' || mode === 'sslip-https') ? '' : cleanedDomain,
                        email: (mode === 'domain-https' || mode === 'sslip-https' || (mode === 'playit-https' && playitSslMode === 'origin-443')) ? sslEmail.trim() : '',
                        token: mode === 'cloudflare-token' ? cfToken.trim() : '',
                        behind_proxy: (mode === 'domain-http' || mode === 'domain-https') ? behindProxy : false,
                        ssl_mode: mode === 'playit-https' ? playitSslMode : '',
                    };
                    runAction(
                        () => http.post(`${API}/network`, payload, LONG_REQ),
                        'Network forwarding updated. NGINX switches ports cleanly in 2 seconds.',
                        { skipRefresh: true }
                    );
                },
            },
                h('div', { className: 'sp-form-row' },
                    (mode === 'playit-http' || mode === 'playit-https') && h('div', { className: 'sp-field' },
                        h('label', null, 'playit.gg Panel Address (host or host:port — https:// stripped automatically)'),
                        h('input', {
                            className: 'sp-input',
                            required: true,
                            value: domain,
                            placeholder: mode === 'playit-https' ? 'synptero.playit.plus or panel.yourdomain.com' : 'my-panel.gl.at.ply.gg:12345',
                            onChange: (e) => setDomain(e.target.value),
                        })
                    ),
                    (mode === 'playit-https') && h('div', { className: 'sp-field' },
                        h('label', null, 'playit.gg SSL Mode (Port 443 vs Port 80)'),
                        h('select', {
                            className: 'sp-input',
                            value: playitSslMode,
                            onChange: (e) => setPlayitSslMode(e.target.value),
                        },
                            h('option', { value: 'edge-80' }, 'Edge SSL (playit.plus / Web Tunnel terminates SSL -> local Port 80)'),
                            h('option', { value: 'origin-443' }, 'Valid Server SSL on Port 443 ONLY (point playit TCP/HTTPS -> 127.0.0.1:443)')
                        )
                    ),
                    (mode === 'ip-http') && h('div', { className: 'sp-field' },
                        h('label', null, 'Server IP (Port 80 HTTP — Public IP or LAN IP)'),
                        h('input', {
                            className: 'sp-input',
                            value: domain,
                            placeholder: sys.lan_ip || sys.public_ip || '127.0.0.1',
                            onChange: (e) => setDomain(e.target.value),
                        })
                    ),
                    (mode === 'sslip-https') && h('div', { className: 'sp-field' },
                        h('label', null, 'Automatic Free Domain (Port 443 HTTPS)'),
                        h('input', {
                            className: 'sp-input',
                            value: sys.sslip_domain || '',
                            readOnly: true,
                        })
                    ),
                    (mode === 'domain-http' || mode === 'domain-https' || mode === 'cloudflare-token') && h('div', { className: 'sp-field' },
                        h('label', null, 'Custom Domain (FQDN)'),
                        h('input', {
                            className: 'sp-input',
                            required: true,
                            value: domain,
                            placeholder: 'panel.yourdomain.com',
                            onChange: (e) => setDomain(e.target.value),
                        })
                    ),
                    (mode === 'domain-https' || mode === 'sslip-https' || (mode === 'playit-https' && playitSslMode === 'origin-443')) && h('div', { className: 'sp-field' },
                        h('label', null, 'Email for Let\'s Encrypt SSL (skipped if Custom SSL installed below)'),
                        h('input', {
                            className: 'sp-input',
                            type: 'email',
                            value: sslEmail,
                            placeholder: 'admin@example.com',
                            onChange: (e) => setSslEmail(e.target.value),
                        })
                    ),
                    (mode === 'cloudflare-token') && h('div', { className: 'sp-field' },
                        h('label', null, 'Cloudflare Zero Trust Tunnel Token'),
                        h('input', {
                            className: 'sp-input',
                            type: 'password',
                            required: true,
                            value: cfToken,
                            placeholder: 'eyJhIjoi...',
                            onChange: (e) => setCfToken(e.target.value),
                        })
                    )
                ),
                (mode === 'domain-http' || mode === 'domain-https') && h('label', { className: 'sp-checkbox', style: { marginBottom: '0.9rem' } },
                    h('input', {
                        type: 'checkbox',
                        checked: behindProxy,
                        onChange: (e) => setBehindProxy(e.target.checked),
                    }),
                    'Behind an external reverse proxy (e.g. Cloudflare Orange Cloud / NGINX Proxy Manager)'
                ),
                (mode === 'playit-http' || mode === 'playit-https') && h('div', { className: 'sp-alert info' },
                    mode === 'playit-https' && playitSslMode === 'origin-443'
                        ? 'Origin SSL Mode (Port 443 ONLY): Install a valid SSL cert below (or ensure Let\'s Encrypt can reach port 80), then point your playit.gg TCP/TLS tunnel to 127.0.0.1:443. Both Panel and Wings WebSockets are served together on Port 443!'
                        : 'Edge/HTTP Mode (Port 80 ONLY): Point your playit.gg Panel tunnel to local 127.0.0.1:80. Both Panel and Wings WebSockets are proxied automatically through NGINX so servers connect immediately (never stuck on Checking)!'
                ),
                (mode === 'domain-https' || mode === 'sslip-https') && h('div', { className: 'sp-alert info' },
                    'Strict Port 443 Mode: NGINX listens ONLY on Port 443 (zero Port 80 overlap) and requires a valid SSL certificate (auto Let\'s Encrypt or Custom SSL uploaded below). Wings is proxied over Port 443 automatically.'
                ),
                mode === 'cloudflare-quick' && h('div', { className: 'sp-alert info' },
                    'Cloudflare Quick Tunnel provides valid Cloudflare HTTPS on Port 443 -> local Port 80 and automatically proxies Wings WebSockets so server statuses & consoles load cleanly.'
                ),
                h('div', { className: 'sp-actions' },
                    h('button', { type: 'submit', className: 'sp-btn', disabled: busy },
                        busy ? 'Applying...' : 'Apply Forwarding Settings'
                    )
                )
            )
            ),

            // Valid Custom SSL Certificate Upload Card (Port 443)
            h('div', { className: 'sp-card' },
                h('h3', null, 'Valid SSL Certificate Manager (For Port 443 HTTPS)'),
                h('p', { className: 'sp-desc' },
                    'HTTPS on Port 443 strictly requires a valid SSL certificate. Let\'s Encrypt works automatically if port 80 is reachable; otherwise paste any valid PEM certificate & private key here (Cloudflare Origin Cert, ZeroSSL, or purchased SSL) — validated with OpenSSL before saving.'
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/ssl`, {
                                domain: (sslDomain || domain).trim(),
                                certificate: sslCertPem.trim(),
                                private_key: sslKeyPem.trim(),
                            });
                            setSslCertPem('');
                            setSslKeyPem('');
                            return res;
                        }, 'Valid SSL certificate installed.');
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Domain Name for Certificate'),
                            h('input', {
                                className: 'sp-input',
                                required: true,
                                value: sslDomain || domain.replace(/^https?:\/\//i, '').split('/')[0].split(':')[0],
                                placeholder: 'panel.yourdomain.com',
                                onChange: (e) => setSslDomain(e.target.value),
                            })
                        )
                    ),
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Fullchain Certificate (PEM — -----BEGIN CERTIFICATE-----)'),
                            h('textarea', {
                                className: 'sp-input',
                                rows: 4,
                                required: true,
                                value: sslCertPem,
                                placeholder: '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----',
                                onChange: (e) => setSslCertPem(e.target.value),
                                style: { fontFamily: 'monospace', fontSize: '0.78rem' },
                            })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Private Key (PEM — -----BEGIN PRIVATE KEY-----)'),
                            h('textarea', {
                                className: 'sp-input',
                                rows: 4,
                                required: true,
                                value: sslKeyPem,
                                placeholder: '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----',
                                onChange: (e) => setSslKeyPem(e.target.value),
                                style: { fontFamily: 'monospace', fontSize: '0.78rem' },
                            })
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn secondary', disabled: busy || !sslCertPem.trim() || !sslKeyPem.trim() }, 'Validate & Install SSL Certificate')
                    )
                )
            )
        ),

        // =====================================================================
        // TAB 2: Account & Panel Settings (Change Admin Email/User/Pass + Mail + APP_KEY)
        // =====================================================================
        tab === 'account' && h('div', null,
            h('div', { className: 'sp-card' },
                h('h3', null, 'Your Admin Account Credentials'),
                h('p', { className: 'sp-desc' },
                    'Change your admin email, username, name, or password anytime without touching the Ubuntu console. Leave the password blank to keep your current one.'
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/account`, {
                                email: acctEmail.trim(),
                                username: acctUser.trim(),
                                name_first: acctFirst.trim(),
                                name_last: acctLast.trim(),
                                password: acctPassword || null,
                            });
                            setAcctPassword('');
                            return res;
                        }, 'Admin account updated.');
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Admin Email'),
                            h('input', { className: 'sp-input', type: 'email', required: true, value: acctEmail, onChange: (e) => setAcctEmail(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Admin Username'),
                            h('input', { className: 'sp-input', required: true, value: acctUser, onChange: (e) => setAcctUser(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'New Password (leave empty to keep current)'),
                            h('input', { className: 'sp-input', type: 'password', value: acctPassword, placeholder: 'Enter new password', onChange: (e) => setAcctPassword(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'First Name'),
                            h('input', { className: 'sp-input', required: true, value: acctFirst, onChange: (e) => setAcctFirst(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Last Name'),
                            h('input', { className: 'sp-input', required: true, value: acctLast, onChange: (e) => setAcctLast(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn', disabled: busy }, 'Save Admin Account')
                    )
                )
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'Customer & Admin Accounts (Access Control)'),
                h('p', { className: 'sp-desc' },
                    'Create Customer accounts for friends or users you give servers to. Customers can ONLY see and manage servers assigned to them — they cannot see or access the Admin Area, SynPtero Control Center, Nodes, Databases, Eggs, or anyone else\'s servers.'
                ),
                h('table', { className: 'sp-table', style: { marginBottom: '1.1rem' } },
                    h('thead', null,
                        h('tr', null,
                            h('th', null, 'User'),
                            h('th', null, 'Email'),
                            h('th', null, 'Role'),
                            h('th', null, 'Servers'),
                            h('th', null, 'Actions')
                        )
                    ),
                    h('tbody', null,
                        users.map((u) =>
                            h('tr', { key: u.id },
                                h('td', null, h('strong', null, u.username), u.is_self ? ' (you)' : ''),
                                h('td', null, u.email),
                                h('td', null,
                                    h('span', { className: `sp-badge ${u.root_admin ? 'warn' : 'ok'}` },
                                        u.root_admin ? 'Admin (Full Access)' : 'Customer (Servers Only)'
                                    )
                                ),
                                h('td', null, u.servers_count),
                                h('td', null,
                                    !u.is_self && h('div', { className: 'sp-actions' },
                                        h('button', {
                                            type: 'button',
                                            className: 'sp-btn sm secondary',
                                            disabled: busy,
                                            onClick: () => runAction(
                                                () => http.post(`${API}/users/${u.id}/role`, { root_admin: !u.root_admin }),
                                                'User role updated.'
                                            ),
                                        }, u.root_admin ? 'Demote to Customer' : 'Make Admin'),
                                        h('button', {
                                            type: 'button',
                                            className: 'sp-btn sm secondary',
                                            disabled: busy,
                                            onClick: () => {
                                                const pw = window.prompt(`Enter a new password (min 8 chars) for ${u.username}:`);
                                                if (pw && pw.length >= 8) {
                                                    runAction(() => http.post(`${API}/users/${u.id}/role`, { password: pw }), `Password updated for ${u.username}.`);
                                                } else if (pw !== null) {
                                                    toast.error('Password must be at least 8 characters.');
                                                }
                                            },
                                        }, 'Reset Password'),
                                        u.servers_count === 0 && h('button', {
                                            type: 'button',
                                            className: 'sp-btn sm danger',
                                            disabled: busy,
                                            onClick: () => {
                                                if (window.confirm(`Delete account "${u.username}"?`)) {
                                                    runAction(() => http.post(`${API}/users/${u.id}/delete`), 'User deleted.');
                                                }
                                            },
                                        }, 'Delete')
                                    )
                                )
                            )
                        )
                    )
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/users`, {
                                email: newUserEmail.trim(),
                                username: newUserName.trim(),
                                name_first: (newUserFirst.trim() || newUserName.trim()),
                                name_last: (newUserLast.trim() || 'User'),
                                password: newUserPass,
                                root_admin: newUserRole === 'admin',
                            });
                            setNewUserEmail('');
                            setNewUserName('');
                            setNewUserFirst('');
                            setNewUserLast('');
                            setNewUserPass('');
                            setNewUserRole('customer');
                            return res;
                        }, 'Account created.');
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Account Type'),
                            h('select', { className: 'sp-input', value: newUserRole, onChange: (e) => setNewUserRole(e.target.value) },
                                h('option', { value: 'customer' }, 'Customer (Servers Only — No Admin Access)'),
                                h('option', { value: 'admin' }, 'Admin (Full Panel & System Access)')
                            )
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Username'),
                            h('input', { className: 'sp-input', required: true, value: newUserName, placeholder: 'player1', onChange: (e) => setNewUserName(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Email'),
                            h('input', { className: 'sp-input', type: 'email', required: true, value: newUserEmail, placeholder: 'player@example.com', onChange: (e) => setNewUserEmail(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Password (min 8 chars)'),
                            h('input', { className: 'sp-input', type: 'text', required: true, minLength: 8, value: newUserPass, placeholder: 'Min 8 characters', onChange: (e) => setNewUserPass(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'First Name (optional)'),
                            h('input', { className: 'sp-input', value: newUserFirst, placeholder: 'Defaults to username', onChange: (e) => setNewUserFirst(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Last Name (optional)'),
                            h('input', { className: 'sp-input', value: newUserLast, placeholder: 'User', onChange: (e) => setNewUserLast(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn', disabled: busy },
                            newUserRole === 'admin' ? 'Create Admin Account' : 'Create Customer Account'
                        ),
                        h('button', {
                            type: 'button',
                            className: 'sp-btn secondary',
                            onClick: () => {
                                const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
                                const arr = new Uint32Array(14);
                                crypto.getRandomValues(arr);
                                setNewUserPass(Array.from(arr, (n) => chars[n % chars.length]).join(''));
                            },
                        }, 'Generate Strong Password')
                    )
                )
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'Panel Name, Timezone & Default Email'),
                h('p', { className: 'sp-desc' }, 'Updates .env settings and Ubuntu timezone automatically.'),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(
                            () => http.post(`${API}/settings`, {
                                app_name: appName.trim(),
                                timezone: timezone.trim(),
                                default_email: defaultEmail.trim(),
                            }),
                            'Panel settings saved.'
                        );
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Panel Name'),
                            h('input', { className: 'sp-input', required: true, value: appName, onChange: (e) => setAppName(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Timezone (e.g. UTC, Europe/Athens, America/New_York)'),
                            h('input', { className: 'sp-input', required: true, value: timezone, onChange: (e) => setTimezone(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Default Email (SSL & Eggs)'),
                            h('input', { className: 'sp-input', type: 'email', required: true, value: defaultEmail, onChange: (e) => setDefaultEmail(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn', disabled: busy }, 'Save Panel Settings')
                    )
                )
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'SMTP / Email Delivery Settings (Subuser Invites & Password Resets)'),
                h('p', { className: 'sp-desc' }, 'Configure outgoing SMTP so adding a subuser (Server → Users → Invite User) automatically emails them their login & password setup link. For Gmail, use smtp.gmail.com, port 587, TLS, and a 16-character Google App Password (not your normal Gmail password).'),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/mail`, {
                                mailer: mailMailer,
                                host: mailHost.trim(),
                                port: Number(mailPort) || 587,
                                username: mailUser.trim(),
                                password: mailPass,
                                encryption: mailEnc,
                                from_address: mailFrom.trim(),
                                from_name: mailFromName.trim(),
                            });
                            setMailPass('');
                            return res;
                        }, 'Mail settings saved.');
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Mail Driver'),
                            h('select', { className: 'sp-input', value: mailMailer, onChange: (e) => setMailMailer(e.target.value) },
                                h('option', { value: 'smtp' }, 'SMTP'),
                                h('option', { value: 'sendmail' }, 'Sendmail'),
                                h('option', { value: 'mailgun' }, 'Mailgun'),
                                h('option', { value: 'postmark' }, 'Postmark'),
                                h('option', { value: 'log' }, 'Log only (disabled)')
                            )
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'SMTP Host (e.g. smtp.gmail.com)'),
                            h('input', { className: 'sp-input', value: mailHost, onChange: (e) => setMailHost(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'SMTP Port'),
                            h('input', { className: 'sp-input', type: 'number', value: mailPort, onChange: (e) => setMailPort(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Encryption'),
                            h('select', { className: 'sp-input', value: mailEnc, onChange: (e) => setMailEnc(e.target.value) },
                                h('option', { value: 'tls' }, 'TLS (STARTTLS)'),
                                h('option', { value: 'ssl' }, 'SSL'),
                                h('option', { value: 'null' }, 'None')
                            )
                        )
                    ),
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'SMTP Username'),
                            h('input', { className: 'sp-input', value: mailUser, onChange: (e) => setMailUser(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'SMTP Password / App Password (leave empty to keep)'),
                            h('input', { className: 'sp-input', type: 'password', value: mailPass, onChange: (e) => setMailPass(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'From Address'),
                            h('input', { className: 'sp-input', type: 'email', required: true, value: mailFrom, onChange: (e) => setMailFrom(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'From Name'),
                            h('input', { className: 'sp-input', required: true, value: mailFromName, onChange: (e) => setMailFromName(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn', disabled: busy }, 'Save Mail Settings'),
                        h('input', {
                            className: 'sp-input',
                            type: 'email',
                            value: testMailTo,
                            placeholder: acctEmail || 'test@example.com',
                            onChange: (e) => setTestMailTo(e.target.value),
                            style: { maxWidth: '240px' },
                        }),
                        h('button', {
                            type: 'button',
                            className: 'sp-btn secondary',
                            disabled: busy,
                            onClick: () => runAction(
                                () => http.post(`${API}/mail/test`, { to: (testMailTo || acctEmail || '').trim() }),
                                'Test email sent!'
                            ),
                        }, 'Send Test Email')
                    )
                )
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'APP_KEY Backup'),
                h('p', { className: 'sp-desc' }, 'Save a copy of your APP_KEY off-server. Without it, encrypted Panel data (database host passwords, API keys, node tokens) cannot be recovered.'),
                h('div', { className: 'sp-actions', style: { marginBottom: showAppKey ? '0.75rem' : 0 } },
                    h('button', {
                        type: 'button',
                        className: 'sp-btn secondary',
                        onClick: () => setShowAppKey((v) => !v),
                    }, showAppKey ? 'Hide APP_KEY' : 'Reveal APP_KEY'),
                    showAppKey && settings.app_key && h('button', {
                        type: 'button',
                        className: 'sp-btn secondary',
                        onClick: () => {
                            navigator.clipboard?.writeText(settings.app_key);
                            toast.success('APP_KEY copied to clipboard.');
                        },
                    }, 'Copy APP_KEY')
                ),
                showAppKey && h('div', { className: 'sp-code' }, settings.app_key || 'Not found')
            )
        ),

        // =====================================================================
        // TAB 3: Main Node & All Ports
        // =====================================================================
        tab === 'node' && h('div', null,
            h('div', { className: 'sp-card' },
                h('h3', null, 'Main Node & Fast Port Allocations'),
                h('p', { className: 'sp-desc' },
                    'Pterodactyl\'s Create Server dropdown loads all available allocations on a node at once. Keeping ~160 common game/web/proxy ports (Minecraft 25565–25600, Bedrock 19132–19140, Web/Bots 3000–3020, Source/Steam 27015–27030, FiveM, Rust, Palworld, Valheim, etc.) keeps it instant — and you can add ANY custom port (1025–65535) below anytime.'
                ),
                mainNode && mainNode.allocations_count > 1000 && h('div', { className: 'sp-alert warn' },
                    h('strong', null, `Too many allocations (${Number(mainNode.allocations_count).toLocaleString()} ports)! `),
                    'Having thousands of ports slows down the Create Server allocation dropdown. Click ',
                    h('strong', null, 'Fix Dropdown Lag (Reset to Fast ~160 Ports)'),
                    ' below — any ports already used by servers are safely kept.'
                ),
                h('table', { className: 'sp-table', style: { marginBottom: '1rem' } },
                    h('thead', null,
                        h('tr', null,
                            h('th', null, 'ID'),
                            h('th', null, 'Name'),
                            h('th', null, 'Endpoint'),
                            h('th', null, 'Display Alias'),
                            h('th', null, 'Allocated Ports'),
                            h('th', null, 'Servers')
                        )
                    ),
                    h('tbody', null,
                        nodes.map((n) =>
                            h('tr', { key: n.id },
                                h('td', null, `#${n.id}`),
                                h('td', null, h('strong', null, n.name)),
                                h('td', null, `${n.scheme}://${n.fqdn}`),
                                h('td', null, n.ip_alias || '(none)'),
                                h('td', null, Number(n.allocations_count).toLocaleString()),
                                h('td', null, n.servers_count)
                            )
                        )
                    )
                ),
                mainNode && h('div', { className: 'sp-form-row', style: { alignItems: 'end' } },
                    h('div', { className: 'sp-field' },
                        h('label', null, 'Display IP / Domain Alias shown to Players'),
                        h('input', {
                            className: 'sp-input',
                            value: aliasInput,
                            placeholder: sys.lan_ip || '127.0.0.1',
                            onChange: (e) => setAliasInput(e.target.value),
                        })
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', {
                            type: 'button',
                            className: 'sp-btn secondary',
                            disabled: busy,
                            onClick: () => runAction(
                                () => http.post(`${API}/allocations/alias`, { node_id: mainNode.id, alias: aliasInput.trim() }),
                                'Updated player-facing alias.'
                            ),
                        }, 'Update Display Alias'),
                        h('button', {
                            type: 'button',
                            className: 'sp-btn',
                            disabled: busy,
                            onClick: () => runAction(
                                () => http.post(`${API}/allocations/preset`, {
                                    node_id: mainNode.id,
                                    ip: '0.0.0.0',
                                    alias: aliasInput.trim(),
                                    clean: true,
                                }),
                                'Cleaned excess ports and installed fast ~160 common ports preset.'
                            ),
                        }, 'Fix Dropdown Lag (Reset to Fast ~160 Ports)')
                    )
                ),
                mainNode && h('div', { className: 'sp-form-row', style: { alignItems: 'end', marginBottom: 0 } },
                    h('div', { className: 'sp-field' },
                        h('label', null, 'Add Custom Start Port (1025–65535)'),
                        h('input', { className: 'sp-input', type: 'number', min: 1025, max: 65535, value: portStart, onChange: (e) => setPortStart(e.target.value) })
                    ),
                    h('div', { className: 'sp-field' },
                        h('label', null, 'Add Custom End Port (same as start for 1 port)'),
                        h('input', { className: 'sp-input', type: 'number', min: 1025, max: 65535, value: portEnd, onChange: (e) => setPortEnd(e.target.value) })
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', {
                            type: 'button',
                            className: 'sp-btn secondary',
                            disabled: busy,
                            onClick: () => runAction(
                                () => http.post(`${API}/allocations/sync`, {
                                    node_id: mainNode.id,
                                    ip: '0.0.0.0',
                                    alias: aliasInput.trim(),
                                    start: Number(portStart),
                                    end: Number(portEnd) || Number(portStart),
                                }),
                                'Custom port(s) added to main node.'
                            ),
                        }, 'Add Custom Port(s)')
                    )
                )
            ),

            mainNode && h('div', { className: 'sp-card' },
                h('h3', null, 'Main Node Connection, Limits & Wings Sync'),
                h('p', { className: 'sp-desc' }, 'Edit Wings FQDN/scheme/ports, RAM, Disk, Overallocation (-1 = unlimited), or max file upload size — saves to Pterodactyl, writes /etc/pterodactyl/config.yml, and restarts Wings automatically.'),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(
                            () => http.post(`${API}/node-resources`, {
                                node_id: mainNode.id,
                                fqdn: nodeFqdn.trim(),
                                scheme: nodeScheme,
                                behind_proxy: nodeProxy,
                                daemon_listen: Number(nodeDaemonPort) || 8080,
                                daemon_sftp: Number(nodeSftpPort) || 2022,
                                memory: Number(nodeMem),
                                memory_overallocate: Number(nodeMemOver),
                                disk: Number(nodeDisk),
                                disk_overallocate: Number(nodeDiskOver),
                                upload_size: Number(nodeUpload),
                            }),
                            'Node settings saved & Wings synced.'
                        );
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Wings FQDN / IP'),
                            h('input', { className: 'sp-input', required: true, value: nodeFqdn, onChange: (e) => setNodeFqdn(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Wings Scheme'),
                            h('select', { className: 'sp-input', value: nodeScheme, onChange: (e) => setNodeScheme(e.target.value) },
                                h('option', { value: 'http' }, 'HTTP'),
                                h('option', { value: 'https' }, 'HTTPS (SSL)')
                            )
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Wings Port'),
                            h('input', { className: 'sp-input', type: 'number', value: nodeDaemonPort, onChange: (e) => setNodeDaemonPort(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'SFTP Port'),
                            h('input', { className: 'sp-input', type: 'number', value: nodeSftpPort, onChange: (e) => setNodeSftpPort(e.target.value) })
                        )
                    ),
                    h('label', { className: 'sp-checkbox', style: { marginBottom: '0.9rem' } },
                        h('input', { type: 'checkbox', checked: nodeProxy, onChange: (e) => setNodeProxy(e.target.checked) }),
                        'Node behind reverse proxy / tunnel (disables local SSL cert requirement on Wings)'
                    ),
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Total RAM (MB)'),
                            h('input', { className: 'sp-input', type: 'number', value: nodeMem, onChange: (e) => setNodeMem(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'RAM Overallocate (-1 = unlimited)'),
                            h('input', { className: 'sp-input', type: 'number', value: nodeMemOver, onChange: (e) => setNodeMemOver(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Total Disk (MB)'),
                            h('input', { className: 'sp-input', type: 'number', value: nodeDisk, onChange: (e) => setNodeDisk(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Disk Overallocate (-1 = unlimited)'),
                            h('input', { className: 'sp-input', type: 'number', value: nodeDiskOver, onChange: (e) => setNodeDiskOver(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Max Upload Size (MB)'),
                            h('input', { className: 'sp-input', type: 'number', value: nodeUpload, onChange: (e) => setNodeUpload(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn', disabled: busy }, 'Save & Sync Wings Config'),
                        h('button', {
                            type: 'button',
                            className: 'sp-btn secondary',
                            disabled: busy,
                            onClick: () => runAction(() => http.post(`${API}/node-sync-wings`, { node_id: mainNode.id }), 'Wings config.yml synced & restarted.'),
                        }, 'Re-Sync Wings config.yml Only')
                    )
                )
            )
        ),

        // =====================================================================
        // TAB: Server Subdomain Manager (Cloudflare Auto-DNS + Manual Alias)
        // =====================================================================
        tab === 'subdomains' && h('div', null,
            // Card 1: Create Server Subdomain
            h('div', { className: 'sp-card' },
                h('h3', null, 'Create Server Subdomain'),
                h('p', { className: 'sp-desc' },
                    'Give any game server a clean address like hub.yourdomain.com (with automatic SRV records for Minecraft, TeamSpeak, or FiveM so players never need to type a port!). Automatically creates DNS records in Cloudflare if connected, and updates the server address inside Pterodactyl.'
                ),
                (subData.domains || []).length === 0 && h('div', { className: 'sp-alert warn' },
                    'Add a domain below first (connect Cloudflare for automatic DNS, or add any custom/manual domain).'
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        const sid = Number(subServerId || (servers[0] && servers[0].id) || 0);
                        const dom = subDomain || ((subData.domains || [])[0] && subData.domains[0].domain) || '';
                        runAction(async () => {
                            const res = await http.post(`${API}/subdomains/create`, {
                                server_id: sid,
                                subdomain: subPrefix.trim(),
                                domain: dom,
                                srv_type: subSrvType,
                                custom_service: subSrvType === 'custom' ? subCustomSvc.trim() : '',
                                custom_proto: subSrvType === 'custom' ? subCustomProto : 'tcp',
                                target: subTarget.trim(),
                                update_alias: subUpdateAlias,
                            });
                            setSubPrefix('');
                            setSubTarget('');
                            await fetchSubdomains();
                            return res;
                        }, 'Server subdomain created.');
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Server'),
                            h('select', {
                                className: 'sp-input',
                                required: true,
                                value: subServerId || (servers[0] ? String(servers[0].id) : ''),
                                onChange: (e) => setSubServerId(e.target.value),
                            },
                                servers.length === 0
                                    ? h('option', { value: '' }, 'No servers created yet')
                                    : servers.map((s) =>
                                        h('option', { key: s.id, value: String(s.id) },
                                            `${s.name} (${s.short}${s.port ? ` • port ${s.port}` : ''})`
                                        )
                                    )
                            )
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Subdomain Prefix (e.g. play, hub, smp)'),
                            h('input', {
                                className: 'sp-input',
                                required: true,
                                value: subPrefix,
                                placeholder: 'hub',
                                onChange: (e) => setSubPrefix(e.target.value),
                            })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Base Domain'),
                            h('select', {
                                className: 'sp-input',
                                required: true,
                                value: subDomain || ((subData.domains || [])[0] ? subData.domains[0].domain : ''),
                                onChange: (e) => setSubDomain(e.target.value),
                            },
                                (subData.domains || []).length === 0
                                    ? h('option', { value: '' }, 'Add a domain below first')
                                    : (subData.domains || []).map((d) =>
                                        h('option', { key: d.domain, value: d.domain },
                                            `${d.domain} (${d.provider === 'cloudflare' ? 'Cloudflare Auto-DNS' : 'Manual DNS'})`
                                        )
                                    )
                            )
                        )
                    ),
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Protocol / SRV Record Preset'),
                            h('select', {
                                className: 'sp-input',
                                value: subSrvType,
                                onChange: (e) => setSubSrvType(e.target.value),
                            },
                                h('option', { value: 'minecraft' }, 'Minecraft Java (_minecraft._tcp SRV + A/CNAME — no port needed!)'),
                                h('option', { value: 'none' }, 'A / CNAME Only (Bedrock, Rust, Web Apps, Bots, Proxy)'),
                                h('option', { value: 'teamspeak' }, 'TeamSpeak 3 (_ts3._udp SRV + A/CNAME)'),
                                h('option', { value: 'fivem' }, 'FiveM (_cfx._udp SRV + A/CNAME)'),
                                h('option', { value: 'custom' }, 'Custom SRV Service')
                            )
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Target IP or Hostname Override (optional — defaults to domain target / Public IP)'),
                            h('input', {
                                className: 'sp-input',
                                value: subTarget,
                                placeholder: sys.public_ip || 'e.g. 203.0.113.10 or my-tunnel.ply.gg',
                                onChange: (e) => setSubTarget(e.target.value),
                            })
                        )
                    ),
                    subSrvType === 'custom' && h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Custom SRV Service (e.g. _mumble)'),
                            h('input', { className: 'sp-input', required: true, value: subCustomSvc, placeholder: '_mumble', onChange: (e) => setSubCustomSvc(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'SRV Transport Protocol'),
                            h('select', { className: 'sp-input', value: subCustomProto, onChange: (e) => setSubCustomProto(e.target.value) },
                                h('option', { value: 'tcp' }, 'TCP (_tcp)'),
                                h('option', { value: 'udp' }, 'UDP (_udp)')
                            )
                        )
                    ),
                    h('label', { className: 'sp-checkbox', style: { marginBottom: '0.9rem' } },
                        h('input', {
                            type: 'checkbox',
                            checked: subUpdateAlias,
                            onChange: (e) => setSubUpdateAlias(e.target.checked),
                        }),
                        'Also set this subdomain as the server\'s display address (ip_alias) in Pterodactyl'
                    ),
                    subPrefix.trim() && (subDomain || ((subData.domains || [])[0] && subData.domains[0].domain)) && h('div', { className: 'sp-alert info' },
                        'Preview: ',
                        h('strong', null, `${subPrefix.trim().toLowerCase()}.${subDomain || subData.domains[0].domain}`),
                        subSrvType === 'minecraft' ? ' (Minecraft players connect with NO port required!)' : ''
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', {
                            type: 'submit',
                            className: 'sp-btn',
                            disabled: busy || servers.length === 0 || (subData.domains || []).length === 0 || !subPrefix.trim(),
                        }, 'Create Server Subdomain')
                    )
                )
            ),

            // Card 2: Active Server Subdomains Table
            h('div', { className: 'sp-card' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' } },
                    h('h3', { style: { margin: 0 } }, `Active Server Subdomains (${(subData.records || []).length})`),
                    h('button', { type: 'button', className: 'sp-btn sm secondary', disabled: busy, onClick: fetchSubdomains }, 'Refresh List')
                ),
                (subData.records || []).length === 0
                    ? h('p', { className: 'sp-desc', style: { marginBottom: 0 } }, 'No server subdomains created yet.')
                    : h('div', { style: { overflowX: 'auto' } },
                        h('table', { className: 'sp-table' },
                            h('thead', null,
                                h('tr', null,
                                    h('th', null, 'Subdomain'),
                                    h('th', null, 'Server & Port'),
                                    h('th', null, 'DNS Records'),
                                    h('th', null, 'Status'),
                                    h('th', null, 'Action')
                                )
                            ),
                            h('tbody', null,
                                (subData.records || []).map((r) =>
                                    h('tr', { key: r.id },
                                        h('td', null, h('strong', null, r.fqdn)),
                                        h('td', null, `${r.server_name || `#${r.server_id}`} :${r.live_port || r.port}`),
                                        h('td', { style: { fontFamily: 'monospace', fontSize: '0.78rem' } },
                                            h('div', null, `${r.record_type || 'A'} → ${r.target}`),
                                            r.srv_name && h('div', { style: { color: 'var(--muted-foreground, #94a3b8)' } },
                                                `SRV ${r.srv_name} → 0 5 ${r.port} ${r.fqdn}`
                                            )
                                        ),
                                        h('td', null,
                                            h('span', { className: `sp-badge ${r.dns_synced ? 'ok' : 'warn'}` },
                                                r.dns_synced ? 'Cloudflare Synced' : 'Manual DNS'
                                            )
                                        ),
                                        h('td', null,
                                            h('button', {
                                                type: 'button',
                                                className: 'sp-btn sm danger',
                                                disabled: busy,
                                                onClick: () => runAction(async () => {
                                                    const res = await http.post(`${API}/subdomains/delete`, { id: r.id });
                                                    await fetchSubdomains();
                                                    return res;
                                                }, `Deleted ${r.fqdn}.`),
                                            }, 'Delete')
                                        )
                                    )
                                )
                            )
                        )
                    )
            ),

            // Card 3: Domain & Cloudflare Auto-DNS Setup
            h('div', { className: 'sp-card' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' } },
                    h('h3', { style: { margin: 0 } }, 'Domains & Cloudflare Auto-DNS Setup'),
                    h('span', { className: `sp-badge ${subData.cloudflare_configured ? 'ok' : 'muted'}` },
                        subData.cloudflare_configured ? 'Cloudflare API Connected' : 'Cloudflare Not Connected'
                    )
                ),
                h('p', { className: 'sp-desc' },
                    'Option A (Automatic): Connect a Cloudflare API Token (Permission: Zone → DNS → Edit) to auto-import all your domains and create/delete A, CNAME, and SRV records in one click. Option B (Manual / playit.gg): Add any domain below to track subdomains and set Pterodactyl server aliases.'
                ),
                h('form', {
                    style: { marginBottom: '1.1rem' },
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/subdomains/cloudflare`, {
                                token: cfDnsToken.trim(),
                                default_target: (cfDefaultTarget || sys.public_ip || '').trim(),
                            });
                            setCfDnsToken('');
                            await fetchSubdomains();
                            return res;
                        }, 'Cloudflare zones synced.');
                    },
                },
                    h('div', { className: 'sp-form-row', style: { alignItems: 'end' } },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Cloudflare API Token (Zone:DNS:Edit — encrypted on disk)'),
                            h('input', {
                                className: 'sp-input',
                                type: 'password',
                                value: cfDnsToken,
                                placeholder: subData.cloudflare_configured ? 'Leave blank to re-sync zones with saved token' : 'Paste Cloudflare API token...',
                                onChange: (e) => setCfDnsToken(e.target.value),
                            })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Default Target IP / Hostname for Zones'),
                            h('input', {
                                className: 'sp-input',
                                value: cfDefaultTarget,
                                placeholder: sys.public_ip || 'Server Public IP or CNAME host',
                                onChange: (e) => setCfDefaultTarget(e.target.value),
                            })
                        ),
                        h('div', { className: 'sp-actions' },
                            h('button', { type: 'submit', className: 'sp-btn', disabled: busy || (!cfDnsToken.trim() && !subData.cloudflare_configured) },
                                subData.cloudflare_configured ? 'Re-Sync Cloudflare Zones' : 'Connect & Import Zones'
                            ),
                            subData.cloudflare_configured && h('button', {
                                type: 'button',
                                className: 'sp-btn secondary',
                                disabled: busy,
                                onClick: () => runAction(async () => {
                                    const res = await http.post(`${API}/subdomains/cloudflare`, { clear: true });
                                    await fetchSubdomains();
                                    return res;
                                }, 'Cloudflare token cleared.'),
                            }, 'Disconnect')
                        )
                    )
                ),
                h('form', {
                    style: { paddingTop: '0.9rem', borderTop: '1px solid var(--border, rgba(255,255,255,0.08))' },
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/subdomains/domains`, {
                                domain: manualDomain.trim(),
                                default_target: (manualTarget || sys.public_ip || '').trim(),
                            });
                            setManualDomain('');
                            setManualTarget('');
                            await fetchSubdomains();
                            return res;
                        }, 'Domain saved.');
                    },
                },
                    h('div', { className: 'sp-form-row', style: { alignItems: 'end', marginBottom: 0 } },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Add Manual Domain (or update a domain\'s default target)'),
                            h('input', {
                                className: 'sp-input',
                                required: true,
                                value: manualDomain,
                                placeholder: 'yourdomain.com or playit.plus',
                                onChange: (e) => setManualDomain(e.target.value),
                            })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Default Target IP / CNAME'),
                            h('input', {
                                className: 'sp-input',
                                value: manualTarget,
                                placeholder: sys.public_ip || 'Public IP or playit address',
                                onChange: (e) => setManualTarget(e.target.value),
                            })
                        ),
                        h('div', { className: 'sp-actions' },
                            h('button', { type: 'submit', className: 'sp-btn secondary', disabled: busy || !manualDomain.trim() }, 'Add / Update Domain')
                        )
                    )
                ),
                (subData.domains || []).length > 0 && h('div', { style: { overflowX: 'auto', marginTop: '1rem' } },
                    h('table', { className: 'sp-table' },
                        h('thead', null,
                            h('tr', null,
                                h('th', null, 'Domain'),
                                h('th', null, 'DNS Mode'),
                                h('th', null, 'Default Target'),
                                h('th', null, 'Action')
                            )
                        ),
                        h('tbody', null,
                            (subData.domains || []).map((d) =>
                                h('tr', { key: d.domain },
                                    h('td', null, h('strong', null, d.domain)),
                                    h('td', null,
                                        h('span', { className: `sp-badge ${d.provider === 'cloudflare' ? 'ok' : 'muted'}` },
                                            d.provider === 'cloudflare' ? 'Cloudflare Auto-DNS' : 'Manual DNS'
                                        )
                                    ),
                                    h('td', { style: { fontFamily: 'monospace', fontSize: '0.82rem' } }, d.default_target || sys.public_ip || '—'),
                                    h('td', null,
                                        h('button', {
                                            type: 'button',
                                            className: 'sp-btn sm danger',
                                            disabled: busy,
                                            onClick: () => runAction(async () => {
                                                const res = await http.post(`${API}/subdomains/domains/delete`, { domain: d.domain });
                                                await fetchSubdomains();
                                                return res;
                                            }, `Removed ${d.domain}.`),
                                        }, 'Remove')
                                    )
                                )
                            )
                        )
                    )
                )
            )
        ),

        // =====================================================================
        // TAB: Fast Multi-Core Archive/Unarchive & Large-File Performance
        // =====================================================================
        tab === 'files' && h('div', null,
            h('div', { className: 'sp-card' },
                h('h3', null, 'Large-File & Performance Optimizer'),
                h('p', { className: 'sp-desc' },
                    'Fixes timeouts and slowdowns with big files, large archives, and long lists: raises NGINX & PHP uploads to 2 GB (900s timeout, 64k FastCGI buffers, OPcache), Panel→Wings timeout to 600s, Wings upload limit to 1 GB, disables slow boot-time permission scans, tunes disk checks, and installs multi-core pigz/zstd/7z.'
                ),
                h('div', { className: 'sp-form-row', style: { alignItems: 'end', marginBottom: 0 } },
                    h('div', { className: 'sp-field' },
                        h('label', null, 'Wings Backup Compression Speed'),
                        h('select', { className: 'sp-input', value: backupComp, onChange: (e) => setBackupComp(e.target.value) },
                            h('option', { value: 'best_speed' }, 'Fast Gzip (best_speed — good balance)'),
                            h('option', { value: 'none' }, 'Uncompressed (none — fastest possible for huge worlds)'),
                            h('option', { value: 'best_compression' }, 'Smallest Size (best_compression — slowest)')
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', {
                            type: 'button',
                            className: 'sp-btn',
                            disabled: busy || filesRunning,
                            onClick: () => runAction(async () => {
                                const res = await http.post(`${API}/performance`, { compression: backupComp }, LONG_REQ);
                                setFilesRunning(true);
                                setTimeout(fetchFilesLog, 800);
                                return res;
                            }, 'Performance optimization started.'),
                        }, filesRunning ? 'Optimizing...' : 'Optimize NGINX, PHP, Panel & Wings Now')
                    )
                )
            ),

            h('div', { className: 'sp-card' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.4rem' } },
                    h('h3', { style: { margin: 0 } }, 'Fast Multi-Core Archive & Unarchive (Zero Timeout)'),
                    selServerUuid && h('button', {
                        type: 'button',
                        className: 'sp-btn sm secondary',
                        onClick: () => fetchServerFileList(selServerUuid),
                    }, 'Refresh Server Files')
                ),
                h('p', { className: 'sp-desc' },
                    'Pterodactyl\'s built-in Archive/Unarchive runs single-threaded inside one browser HTTP request and times out on multi-GB worlds or modpacks. This tool uses ALL CPU cores (pigz / zstd / unzip / 7z) in the background with automatic file ownership repair — handles 10+ GB archives in seconds!'
                ),
                servers.length === 0
                    ? h('div', { className: 'sp-alert info' }, 'No servers created yet. Create a server first, then you can fast-archive or fast-extract its files here.')
                    : h('div', null,
                        h('div', { className: 'sp-form-row' },
                            h('div', { className: 'sp-field' },
                                h('label', null, 'Select Server'),
                                h('select', {
                                    className: 'sp-input',
                                    value: selServerUuid,
                                    onChange: (e) => setSelServerUuid(e.target.value),
                                },
                                    servers.map((s) => h('option', { key: s.uuid, value: s.uuid }, `${s.name} (${s.short})`))
                                )
                            )
                        ),

                        // Fast Unarchive / Extract
                        h('div', { style: { borderTop: '1px solid var(--border, rgba(255,255,255,0.08))', paddingTop: '0.9rem', marginBottom: '1rem' } },
                            h('div', { className: 'sp-stat-label', style: { marginBottom: '0.5rem' } }, 'Fast Unarchive / Extract (.zip, .tar.gz, .tgz, .tar.zst, .tar, .7z)'),
                            h('div', { className: 'sp-form-row', style: { alignItems: 'end', marginBottom: 0 } },
                                h('div', { className: 'sp-field' },
                                    h('label', null, serverArchives.length > 0 ? 'Pick Archive in Server Root (or type relative path below)' : 'Archive Relative Path (e.g. modpack.zip or backups/world.tar.gz)'),
                                    serverArchives.length > 0
                                        ? h('select', { className: 'sp-input', value: extArchive, onChange: (e) => setExtArchive(e.target.value) },
                                            serverArchives.map((a) => h('option', { key: a.name, value: a.name }, `${a.name} (${a.size_mb} MB)`))
                                        )
                                        : h('input', { className: 'sp-input', value: extArchive, placeholder: 'world.tar.gz or modpack.zip', onChange: (e) => setExtArchive(e.target.value) })
                                ),
                                h('div', { className: 'sp-field' },
                                    h('label', null, 'Extract Into Folder (. = server root)'),
                                    h('input', { className: 'sp-input', value: extDest, placeholder: '.', onChange: (e) => setExtDest(e.target.value) })
                                ),
                                h('div', { className: 'sp-actions' },
                                    h('button', {
                                        type: 'button',
                                        className: 'sp-btn',
                                        disabled: busy || filesRunning || !extArchive.trim(),
                                        onClick: () => runAction(async () => {
                                            const res = await http.post(`${API}/files/extract`, {
                                                uuid: selServerUuid,
                                                archive: extArchive.trim(),
                                                dest: extDest.trim() || '.',
                                            });
                                            setFilesRunning(true);
                                            setTimeout(fetchFilesLog, 800);
                                            return res;
                                        }, 'Fast extraction started.'),
                                    }, filesRunning ? 'Working...' : 'Fast Extract (Multi-Core)')
                                )
                            )
                        ),

                        // Fast Archive / Compress
                        h('div', { style: { borderTop: '1px solid var(--border, rgba(255,255,255,0.08))', paddingTop: '0.9rem', marginBottom: '1rem' } },
                            h('div', { className: 'sp-stat-label', style: { marginBottom: '0.5rem' } }, 'Fast Archive / Compress Folder or Whole Server'),
                            h('div', { className: 'sp-form-row', style: { alignItems: 'end', marginBottom: 0 } },
                                h('div', { className: 'sp-field' },
                                    h('label', null, 'Folder to Archive (. = entire server)'),
                                    h('select', { className: 'sp-input', value: arcSource, onChange: (e) => setArcSource(e.target.value) },
                                        serverDirs.map((d) => h('option', { key: d, value: d }, d === '.' ? '. (Entire Server)' : d))
                                    )
                                ),
                                h('div', { className: 'sp-field' },
                                    h('label', null, 'Format'),
                                    h('select', { className: 'sp-input', value: arcFormat, onChange: (e) => setArcFormat(e.target.value) },
                                        h('option', { value: 'tar.gz' }, '.tar.gz (Multi-core pigz — 5x–12x faster, universal)'),
                                        h('option', { value: 'tar' }, '.tar (Uncompressed — instant disk speed)'),
                                        h('option', { value: 'tar.zst' }, '.tar.zst (Multi-core zstd — ultra-fast & compact)'),
                                        h('option', { value: 'zip' }, '.zip (Fast zip)')
                                    )
                                ),
                                h('div', { className: 'sp-field' },
                                    h('label', null, 'Output Filename (optional)'),
                                    h('input', { className: 'sp-input', value: arcName, placeholder: 'auto-dated', onChange: (e) => setArcName(e.target.value) })
                                ),
                                h('div', { className: 'sp-actions' },
                                    h('button', {
                                        type: 'button',
                                        className: 'sp-btn secondary',
                                        disabled: busy || filesRunning,
                                        onClick: () => runAction(async () => {
                                            const res = await http.post(`${API}/files/archive`, {
                                                uuid: selServerUuid,
                                                source: arcSource,
                                                format: arcFormat,
                                                output_name: arcName.trim(),
                                            });
                                            setFilesRunning(true);
                                            setTimeout(fetchFilesLog, 800);
                                            return res;
                                        }, 'Fast archive started.'),
                                    }, filesRunning ? 'Working...' : 'Fast Archive (Multi-Core)')
                                )
                            )
                        ),

                        h('div', { className: 'sp-stat-label' }, 'Fast Archive / Extract Log (/var/log/synptero-files.log)'),
                        h('pre', { className: 'sp-log' }, filesLogText || 'No fast archive or extract job run yet.')
                    )
            )
        ),

        // =====================================================================
        // TAB 4: Preinstalled Database Hosts & Credentials Rotation
        // =====================================================================
        tab === 'databases' && h('div', null,
            h('div', { className: 'sp-card' },
                h('h3', null, 'Preinstalled MariaDB Database Hosts'),
                h('p', { className: 'sp-desc' },
                    'MariaDB is preconfigured on 0.0.0.0 for Docker containers (172.18.0.1) and host IP connections. Add or update database hosts below.'
                ),
                h('table', { className: 'sp-table', style: { marginBottom: '1.1rem' } },
                    h('thead', null,
                        h('tr', null,
                            h('th', null, 'ID'),
                            h('th', null, 'Name'),
                            h('th', null, 'Host : Port'),
                            h('th', null, 'Username'),
                            h('th', null, 'Linked Node'),
                            h('th', null, 'Databases')
                        )
                    ),
                    h('tbody', null,
                        dbHosts.length === 0
                            ? h('tr', null, h('td', { colSpan: 6 }, 'No database hosts configured yet.'))
                            : dbHosts.map((d) =>
                                h('tr', { key: d.id },
                                    h('td', null, `#${d.id}`),
                                    h('td', null, h('strong', null, d.name)),
                                    h('td', null, `${d.host}:${d.port}`),
                                    h('td', null, d.username),
                                    h('td', null, d.node_id ? `Node #${d.node_id}` : 'Global (All Nodes)'),
                                    h('td', null, d.databases_count)
                                )
                            )
                    )
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(
                            () => http.post(`${API}/database-host`, {
                                name: dbName.trim(),
                                host: dbHost.trim(),
                                port: Number(dbPort) || 3306,
                                node_id: dbNodeId ? Number(dbNodeId) : null,
                            }),
                            'Database host saved.'
                        );
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Host Name'),
                            h('input', { className: 'sp-input', required: true, value: dbName, onChange: (e) => setDbName(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'MariaDB Address (172.18.0.1 or Host IP)'),
                            h('input', { className: 'sp-input', required: true, value: dbHost, onChange: (e) => setDbHost(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Port'),
                            h('input', { className: 'sp-input', type: 'number', value: dbPort, onChange: (e) => setDbPort(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'Link to Node'),
                            h('select', { className: 'sp-input', value: dbNodeId, onChange: (e) => setDbNodeId(e.target.value) },
                                h('option', { value: '' }, 'Global (All Nodes)'),
                                nodes.map((n) => h('option', { key: n.id, value: String(n.id) }, `#${n.id} — ${n.name}`))
                            )
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn', disabled: busy }, 'Add / Update MariaDB Host')
                    )
                )
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'Change MariaDB Credentials'),
                h('p', { className: 'sp-desc' },
                    'Change the default MariaDB username/password. This automatically updates MariaDB, Panel .env (if matching), and every registered Database Host.'
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/database-credentials`, {
                                username: rotDbUser.trim(),
                                password: rotDbPass,
                            });
                            setRotDbPass('');
                            return res;
                        }, 'MariaDB credentials updated.');
                    },
                },
                    h('div', { className: 'sp-form-row' },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'MariaDB Username (letters, numbers, underscore)'),
                            h('input', { className: 'sp-input', required: true, value: rotDbUser, onChange: (e) => setRotDbUser(e.target.value) })
                        ),
                        h('div', { className: 'sp-field' },
                            h('label', null, 'New MariaDB Password'),
                            h('input', { className: 'sp-input', type: 'password', required: true, minLength: 4, value: rotDbPass, placeholder: 'Enter new strong password', onChange: (e) => setRotDbPass(e.target.value) })
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', { type: 'submit', className: 'sp-btn', disabled: busy }, 'Update MariaDB Password')
                    )
                )
            )
        ),

        // =====================================================================
        // TAB 5: Preinstalled Egg Library & Groups
        // =====================================================================
        tab === 'eggs' && h('div', { className: 'sp-card' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.4rem' } },
                h('h3', { style: { margin: 0 } }, `Official Egg Library & Groups (${eggsTotal} eggs installed)`),
                h('div', { className: 'sp-actions' },
                    h('button', {
                        type: 'button',
                        className: 'sp-btn',
                        disabled: busy || eggsRunning,
                        onClick: () => runAction(async () => {
                            const res = await http.post(`${API}/eggs/import`);
                            setEggsRunning(true);
                            setTimeout(fetchEggsLog, 1200);
                            return res;
                        }, 'Egg catalog sync started.'),
                    }, eggsRunning ? 'Syncing Official Eggs...' : 'Sync / Import All Official Eggs'),
                    h('a', { href: '/panel/eggs', className: 'sp-btn secondary', style: { textDecoration: 'none' } }, 'Open Admin → Eggs'),
                    h('a', { href: '/panel/tags', className: 'sp-btn secondary', style: { textDecoration: 'none' } }, 'Open Admin → Tags')
                )
            ),
            h('p', { className: 'sp-desc' },
                'All ~320 official Pterodactyl eggs (Minecraft, Bedrock, Survival & Sandbox, Source Engine, FiveM, Rust, Discord Bots, Databases, Voice Servers, and Web Apps) are preinstalled and automatically sorted into color-coded Tag groups. Click Sync anytime to pull newly added eggs.'
            ),
            h('div', { className: 'sp-grid', style: { marginBottom: '1rem' } },
                eggGroups.length === 0
                    ? h('div', { className: 'sp-alert info' }, 'No egg groups found yet — click "Sync / Import All Official Eggs" above to populate all groups.')
                    : eggGroups.map((g) =>
                        h('div', {
                            key: g.slug,
                            className: 'sp-card',
                            style: { marginBottom: 0, borderLeft: `4px solid ${g.color || '#22d3ee'}` },
                        },
                            h('div', { className: 'sp-stat-label' }, g.slug),
                            h('div', { className: 'sp-stat-val' }, g.name),
                            h('div', { style: { fontSize: '0.82rem', color: 'var(--muted-foreground, #94a3b8)', marginTop: '0.2rem' } },
                                `${g.eggs_count} egg${g.eggs_count === 1 ? '' : 's'}`
                            )
                        )
                    )
            ),
            h('div', { className: 'sp-stat-label' }, 'Egg Import Log (/var/log/synptero-eggs.log)'),
            h('pre', { className: 'sp-log' }, eggsLogText || 'Click "Sync / Import All Official Eggs" to import or re-group eggs from eggs.pterodactyl.io.')
        ),

        // =====================================================================
        // TAB 6: Firewall (UFW), Individual Services & Live Logs
        // =====================================================================
        tab === 'system' && h('div', null,
            h('div', { className: 'sp-card' },
                h('h3', null, 'Ubuntu Firewall (UFW)'),
                h('p', { className: 'sp-desc' },
                    'Manage server ports without SSH. Enabling UFW here always keeps SSH, Panel (80/443), Wings (8080/2022), Docker MariaDB (3306), and all game ports (1025–65535) allowed.'
                ),
                h('div', { className: 'sp-actions', style: { marginBottom: '0.9rem' } },
                    h('span', { className: `sp-badge ${firewall.status === 'active' ? 'ok' : 'warn'}` },
                        `UFW: ${firewall.status || 'unknown'}`
                    ),
                    h('button', {
                        type: 'button',
                        className: 'sp-btn',
                        disabled: busy,
                        onClick: () => runAction(() => http.post(`${API}/firewall`, { action: 'enable' }), 'UFW enabled.'),
                    }, 'Enable UFW (Safe Preset)'),
                    h('button', {
                        type: 'button',
                        className: 'sp-btn secondary',
                        disabled: busy,
                        onClick: () => runAction(() => http.post(`${API}/firewall`, { action: 'open-all' }), 'Opened all required + game ports.'),
                    }, 'Open All Game Ports (1025–65535)'),
                    h('button', {
                        type: 'button',
                        className: 'sp-btn danger',
                        disabled: busy,
                        onClick: () => runAction(() => http.post(`${API}/firewall`, { action: 'disable' }), 'UFW disabled.'),
                    }, 'Disable UFW')
                ),
                h('div', { className: 'sp-form-row', style: { alignItems: 'end' } },
                    h('div', { className: 'sp-field' },
                        h('label', null, 'Custom Port or Range (e.g. 25565 or 27015:27030)'),
                        h('input', { className: 'sp-input', value: fwPort, placeholder: '25565', onChange: (e) => setFwPort(e.target.value) })
                    ),
                    h('div', { className: 'sp-field' },
                        h('label', null, 'Protocol'),
                        h('select', { className: 'sp-input', value: fwProto, onChange: (e) => setFwProto(e.target.value) },
                            h('option', { value: 'both' }, 'TCP + UDP'),
                            h('option', { value: 'tcp' }, 'TCP only'),
                            h('option', { value: 'udp' }, 'UDP only')
                        )
                    ),
                    h('div', { className: 'sp-actions' },
                        h('button', {
                            type: 'button',
                            className: 'sp-btn secondary',
                            disabled: busy || !fwPort.trim(),
                            onClick: () => runAction(() => http.post(`${API}/firewall`, { action: 'allow', port: fwPort.trim(), proto: fwProto }), 'Port allowed.'),
                        }, 'Allow Port'),
                        h('button', {
                            type: 'button',
                            className: 'sp-btn danger',
                            disabled: busy || !fwPort.trim(),
                            onClick: () => runAction(() => http.post(`${API}/firewall`, { action: 'delete', port: fwPort.trim(), proto: fwProto }), 'Port rule removed.'),
                        }, 'Remove Rule')
                    )
                ),
                firewall.rules && h('pre', { className: 'sp-log', style: { maxHeight: '180px' } }, firewall.rules)
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'Service Controls'),
                h('table', { className: 'sp-table' },
                    h('thead', null,
                        h('tr', null,
                            h('th', null, 'Service'),
                            h('th', null, 'Status'),
                            h('th', null, 'Actions')
                        )
                    ),
                    h('tbody', null,
                        Object.entries(SERVICE_LABELS).map(([key, label]) =>
                            h('tr', { key },
                                h('td', null, h('strong', null, label)),
                                h('td', null, h('span', { className: `sp-badge ${serviceBadgeClass(services[key])}` }, services[key] || 'unknown')),
                                h('td', null,
                                    h('div', { className: 'sp-actions' },
                                        h('button', {
                                            type: 'button',
                                            className: 'sp-btn sm secondary',
                                            disabled: busy,
                                            onClick: () => runAction(() => http.post(`${API}/service`, { service: key, action: 'restart' }), `${label} restarted.`),
                                        }, 'Restart'),
                                        h('button', {
                                            type: 'button',
                                            className: 'sp-btn sm secondary',
                                            disabled: busy,
                                            onClick: () => runAction(() => http.post(`${API}/service`, { service: key, action: 'start' }), `${label} started.`),
                                        }, 'Start'),
                                        key !== 'nginx' && key !== 'php_fpm' && key !== 'mariadb' && h('button', {
                                            type: 'button',
                                            className: 'sp-btn sm danger',
                                            disabled: busy,
                                            onClick: () => runAction(() => http.post(`${API}/service`, { service: key, action: 'stop' }), `${label} stopped.`),
                                        }, 'Stop')
                                    )
                                )
                            )
                        )
                    )
                )
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'Live Server Logs'),
                h('div', { className: 'sp-actions', style: { marginBottom: '0.75rem' } },
                    [
                        ['wings', 'Wings Daemon'],
                        ['playit', 'playit.gg Agent'],
                        ['pteroq', 'Queue Worker'],
                        ['nginx', 'NGINX Errors'],
                        ['tunnel', 'Cloudflare Tunnel'],
                        ['install', 'Install Log'],
                    ].map(([src, label]) =>
                        h('button', {
                            key: src,
                            type: 'button',
                            className: `sp-btn sm ${logSource === src ? '' : 'secondary'}`,
                            onClick: () => { setLogSource(src); fetchServiceLog(src); },
                        }, label)
                    ),
                    h('button', {
                        type: 'button',
                        className: 'sp-btn sm secondary',
                        onClick: () => fetchServiceLog(logSource),
                    }, 'Reload Log')
                ),
                h('pre', { className: 'sp-log' }, serviceLogText || 'Loading logs...')
            )
        ),

        // =====================================================================
        // TAB 7: Updates, Cleanup, GitHub Token & Server Reboot
        // =====================================================================
        tab === 'updates' && h('div', null,
            h('div', { className: 'sp-card' },
            h('h3', null, 'One-Click Updates & Server Maintenance'),
            h('p', { className: 'sp-desc' },
                'Update Ubuntu packages, Pterodactyl Panel v2, Wings, and the SynPtero Control extension right from the panel. Updates run safely in the background.'
            ),
            h('div', { className: 'sp-actions', style: { marginBottom: '1rem' } },
                h('button', {
                    type: 'button',
                    className: 'sp-btn',
                    disabled: busy || updateRunning,
                    onClick: () => runAction(async () => {
                        const res = await http.post(`${API}/update`, { target: 'all' });
                        setUpdateRunning(true);
                        setTimeout(fetchUpdateLog, 1200);
                        return res;
                    }, 'Full update started.'),
                }, updateRunning ? 'Update Running...' : 'Update Everything'),
                h('button', {
                    type: 'button',
                    className: 'sp-btn secondary',
                    disabled: busy || updateRunning,
                    onClick: () => runAction(async () => {
                        const res = await http.post(`${API}/update`, { target: 'panel' });
                        setUpdateRunning(true);
                        setTimeout(fetchUpdateLog, 1200);
                        return res;
                    }, 'Panel update started.'),
                }, 'Update Panel v2'),
                h('button', {
                    type: 'button',
                    className: 'sp-btn secondary',
                    disabled: busy || updateRunning,
                    onClick: () => runAction(async () => {
                        const res = await http.post(`${API}/update`, { target: 'wings' });
                        setUpdateRunning(true);
                        setTimeout(fetchUpdateLog, 1200);
                        return res;
                    }, 'Wings update started.'),
                }, 'Update Wings'),
                h('button', {
                    type: 'button',
                    className: 'sp-btn secondary',
                    disabled: busy || updateRunning,
                    onClick: () => runAction(async () => {
                        const res = await http.post(`${API}/update`, { target: 'extensions' });
                        setUpdateRunning(true);
                        setTimeout(fetchUpdateLog, 1200);
                        return res;
                    }, 'Extension sync started.'),
                }, 'Sync SynPtero Extension'),
                h('button', {
                    type: 'button',
                    className: 'sp-btn secondary',
                    disabled: busy || updateRunning,
                    onClick: () => runAction(async () => {
                        const res = await http.post(`${API}/update`, { target: 'system' });
                        setUpdateRunning(true);
                        setTimeout(fetchUpdateLog, 1200);
                        return res;
                    }, 'OS package update started.'),
                }, 'Update OS Packages'),
                h('button', {
                    type: 'button',
                    className: 'sp-btn danger',
                    disabled: busy || updateRunning,
                    onClick: () => runAction(() => http.post(`${API}/cleanup`, {}, LONG_REQ), 'Cleanup complete.'),
                }, 'Clean Unused Packages & Caches'),
                h('button', {
                    type: 'button',
                    className: 'sp-btn danger',
                    disabled: busy || updateRunning,
                    onClick: () => {
                        if (window.confirm('Reboot the Ubuntu server now? Game servers will stop briefly until the machine boots back up.')) {
                            runAction(() => http.post(`${API}/reboot`), 'Server is rebooting.');
                        }
                    },
                }, 'Reboot Server')
            ),
            h('div', { className: 'sp-stat-label' }, 'Live Update Log (/var/log/synptero-update.log)'),
            h('pre', { className: 'sp-log' }, updateLogText || 'No update has been run yet.')
            ),

            h('div', { className: 'sp-card' },
                h('h3', null, 'GitHub Repository Token (Optional — Private Forks)'),
                h('p', { className: 'sp-desc' },
                    'Public SynPtero repositories update without a token. Only paste a read-only GitHub token here if you pull updates from a private fork.'
                ),
                h('form', {
                    onSubmit: (e) => {
                        e.preventDefault();
                        runAction(async () => {
                            const res = await http.post(`${API}/git-token`, { token: gitToken.trim() });
                            setGitToken('');
                            return res;
                        }, 'GitHub token updated & verified.');
                    },
                },
                    h('div', { className: 'sp-form-row', style: { alignItems: 'end', marginBottom: 0 } },
                        h('div', { className: 'sp-field' },
                            h('label', null, 'New GitHub Personal Access Token (Contents: Read-only)'),
                            h('input', {
                                className: 'sp-input',
                                type: 'password',
                                required: true,
                                value: gitToken,
                                placeholder: 'github_pat_...',
                                onChange: (e) => setGitToken(e.target.value),
                            })
                        ),
                        h('div', { className: 'sp-actions' },
                            h('button', { type: 'submit', className: 'sp-btn', disabled: busy || !gitToken.trim() }, 'Update & Verify Token')
                        )
                    )
                )
            )
        )
    );
}
