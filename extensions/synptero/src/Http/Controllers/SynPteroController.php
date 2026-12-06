<?php

declare(strict_types=1);

namespace SynPtero\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Pterodactyl\Contracts\Users\CreatesUsers;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\DatabaseHost;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Node;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Tag;
use Pterodactyl\Models\User;
use Symfony\Component\Process\Process;

class SynPteroController extends Controller
{
    private const string CTL_BIN = '/usr/local/sbin/synptero-ctl';

    /**
     * Run synptero-ctl via sudo with strictly parameterized arguments (no shell).
     *
     * @param  list<string>  $args
     * @return array{ok: bool, output: string, error: string, code: int}
     */
    private function runCtl(array $args, int $timeout = 120): array
    {
        if (! is_file(self::CTL_BIN)) {
            return [
                'ok' => false,
                'output' => '',
                'error' => 'synptero-ctl is not installed at '.self::CTL_BIN.'. Re-run SynPtero install.sh.',
                'code' => 127,
            ];
        }

        $process = new Process(['sudo', '-n', self::CTL_BIN, ...$args]);
        $process->setTimeout($timeout);
        $process->run();

        return [
            'ok' => $process->isSuccessful(),
            'output' => trim($process->getOutput()),
            'error' => trim($process->getErrorOutput()),
            'code' => $process->getExitCode() ?? 1,
        ];
    }

    public function status(Request $request): JsonResponse
    {
        $res = $this->runCtl(['status'], 25);
        $sys = [];
        if ($res['ok'] && $res['output'] !== '') {
            $decoded = json_decode($res['output'], true);
            if (is_array($decoded)) {
                $sys = $decoded;
            }
        }

        /** @var User $user */
        $user = $request->user();

        $nodes = Node::query()
            ->withCount(['allocations', 'servers'])
            ->orderBy('id')
            ->get()
            ->map(function (Node $node): array {
                $sampleAlias = Allocation::query()
                    ->where('node_id', $node->id)
                    ->whereNotNull('ip_alias')
                    ->value('ip_alias');

                return [
                    'id' => $node->id,
                    'name' => $node->name,
                    'fqdn' => $node->fqdn,
                    'scheme' => $node->scheme,
                    'behind_proxy' => (bool) $node->behind_proxy,
                    'memory' => $node->memory,
                    'memory_overallocate' => $node->memory_overallocate,
                    'disk' => $node->disk,
                    'disk_overallocate' => $node->disk_overallocate,
                    'upload_size' => $node->upload_size,
                    'daemon_listen' => $node->daemonListen,
                    'daemon_sftp' => $node->daemonSFTP,
                    'allocations_count' => $node->allocations_count,
                    'servers_count' => $node->servers_count,
                    'ip_alias' => $sampleAlias ?? '',
                ];
            })
            ->values()
            ->all();

        $dbHosts = DatabaseHost::query()
            ->withCount('databases')
            ->orderBy('id')
            ->get()
            ->map(fn (DatabaseHost $host): array => [
                'id' => $host->id,
                'name' => $host->name,
                'host' => $host->host,
                'port' => $host->port,
                'username' => $host->username,
                'node_id' => $host->node_id,
                'databases_count' => $host->databases_count,
            ])
            ->values()
            ->all();

        $eggGroups = Tag::query()
            ->withCount('eggs')
            ->orderByDesc('eggs_count')
            ->get()
            ->filter(fn (Tag $tag): bool => $tag->eggs_count > 0)
            ->map(fn (Tag $tag): array => [
                'id' => $tag->id,
                'slug' => $tag->slug,
                'name' => $tag->effectiveName(),
                'color' => $tag->effectiveColor() ?? '#64748b',
                'eggs_count' => $tag->eggs_count,
            ])
            ->values()
            ->all();

        $users = User::query()
            ->withCount('servers')
            ->orderByDesc('root_admin')
            ->orderBy('id')
            ->get()
            ->map(fn (User $u): array => [
                'id' => $u->id,
                'email' => $u->email,
                'username' => $u->username,
                'name_first' => $u->name_first,
                'name_last' => $u->name_last,
                'root_admin' => (bool) $u->root_admin,
                'servers_count' => $u->servers_count,
                'is_self' => $u->id === $user->id,
            ])
            ->values()
            ->all();

        $servers = Server::query()
            ->orderBy('id')
            ->get(['id', 'uuid', 'uuidShort', 'name'])
            ->map(fn (Server $s): array => [
                'id' => $s->id,
                'uuid' => $s->uuid,
                'short' => $s->uuidShort,
                'name' => $s->name,
            ])
            ->values()
            ->all();

        return new JsonResponse([
            'ctl_ok' => $res['ok'],
            'ctl_error' => $res['ok'] ? null : ($res['error'] ?: 'Unable to run synptero-ctl via sudo.'),
            'account' => [
                'id' => $user->id,
                'email' => $user->email,
                'username' => $user->username,
                'name_first' => $user->name_first,
                'name_last' => $user->name_last,
                'using_default_password' => Hash::check('admin', $user->password),
            ],
            'users' => $users,
            'servers' => $servers,
            'system' => $sys,
            'nodes' => $nodes,
            'database_hosts' => $dbHosts,
            'eggs_total' => Egg::query()->count(),
            'egg_groups' => $eggGroups,
        ]);
    }

    public function configureNetwork(Request $request): JsonResponse
    {
        $rawDomain = trim((string) $request->input('domain', ''));
        $cleanDomain = preg_replace('#^https?://#i', '', $rawDomain) ?? $rawDomain;
        $cleanDomain = explode('/', $cleanDomain, 2)[0];
        $cleanDomain = trim($cleanDomain);

        $rawEmail = trim((string) $request->input('email', ''));
        $request->merge([
            'domain' => $cleanDomain,
            'email' => $rawEmail !== '' ? $rawEmail : null,
            'token' => trim((string) $request->input('token', '')) ?: null,
            'ssl_mode' => trim((string) $request->input('ssl_mode', '')) ?: null,
        ]);

        $data = $request->validate([
            'mode' => ['required', 'string', 'in:playit-http,playit-https,ip-http,domain-http,domain-https,sslip-https,cloudflare-quick,cloudflare-token'],
            'domain' => ['nullable', 'string', 'max:260', 'regex:/^[A-Za-z0-9.:-]*$/'],
            'email' => ['nullable', 'email', 'max:191'],
            'token' => ['nullable', 'string', 'max:1024', 'regex:/^[A-Za-z0-9._=-]*$/'],
            'behind_proxy' => ['nullable', 'boolean'],
            'ssl_mode' => ['nullable', 'string', 'in:origin-443,edge-80'],
        ]);

        $mode = $data['mode'];
        $domainArg = in_array($mode, ['cloudflare-quick', 'sslip-https'], true) ? '' : (string) ($data['domain'] ?? '');
        $emailArg = in_array($mode, ['domain-https', 'sslip-https', 'playit-https'], true) ? (string) ($data['email'] ?? '') : '';
        $tokenArg = $mode === 'cloudflare-token' ? (string) ($data['token'] ?? '') : '';
        $sslModeArg = $mode === 'playit-https' ? (string) ($data['ssl_mode'] ?? 'edge-80') : '';

        $res = $this->runCtl([
            'configure-network',
            $mode,
            $domainArg,
            $emailArg,
            $tokenArg,
            ! empty($data['behind_proxy']) ? '1' : '0',
            $sslModeArg,
        ], 180);

        if (! $res['ok']) {
            return new JsonResponse([
                'message' => $res['error'] ?: ($res['output'] ?: 'Network configuration failed.'),
            ], 422);
        }

        $newUrl = null;
        if (preg_match('#https?://[^\s\)]+#', $res['output'], $m)) {
            $newUrl = rtrim($m[0], '.,;');
        }

        return new JsonResponse([
            'message' => $res['output'] ?: 'Network configuration updated.',
            'new_url' => $newUrl,
        ]);
    }

    public function installSsl(Request $request): JsonResponse
    {
        $rawDomain = trim((string) $request->input('domain', ''));
        $cleanDomain = preg_replace('#^https?://#i', '', $rawDomain) ?? $rawDomain;
        $cleanDomain = explode('/', $cleanDomain, 2)[0];
        $cleanDomain = explode(':', $cleanDomain, 2)[0];
        $request->merge(['domain' => trim($cleanDomain)]);

        $data = $request->validate([
            'domain' => ['required', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]+$/'],
            'certificate' => ['required', 'string', 'max:65535'],
            'private_key' => ['required', 'string', 'max:65535'],
        ]);

        $certFile = tempnam(sys_get_temp_dir(), 'spcert_');
        $keyFile = tempnam(sys_get_temp_dir(), 'spkey_');
        if ($certFile === false || $keyFile === false) {
            return new JsonResponse(['message' => 'Failed to create temporary SSL files.'], 500);
        }

        try {
            file_put_contents($certFile, str_replace("\r\n", "\n", trim($data['certificate'])) . "\n");
            file_put_contents($keyFile, str_replace("\r\n", "\n", trim($data['private_key'])) . "\n");
            @chmod($certFile, 0600);
            @chmod($keyFile, 0600);

            $res = $this->runCtl(['install-ssl', $data['domain'], $certFile, $keyFile], 30);
        } finally {
            @unlink($certFile);
            @unlink($keyFile);
        }

        if (! $res['ok']) {
            return new JsonResponse([
                'message' => $res['error'] ?: ($res['output'] ?: 'SSL certificate installation failed.'),
            ], 422);
        }

        return new JsonResponse([
            'message' => $res['output'] ?: 'Valid SSL certificate installed.',
        ]);
    }

    public function updateAccount(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $data = $request->validate([
            'email' => ['required', 'email', 'max:191', Rule::unique('users', 'email')->ignore($user->id)],
            'username' => ['required', 'string', 'min:2', 'max:191', 'regex:/^[A-Za-z0-9._-]+$/', Rule::unique('users', 'username')->ignore($user->id)],
            'name_first' => ['required', 'string', 'max:191', 'not_regex:/[\r\n]/'],
            'name_last' => ['required', 'string', 'max:191', 'not_regex:/[\r\n]/'],
            'password' => ['nullable', 'string', 'min:4', 'max:191', 'not_regex:/[\r\n]/'],
        ]);

        $user->email = $data['email'];
        $user->username = $data['username'];
        $user->name_first = $data['name_first'];
        $user->name_last = $data['name_last'];

        $pwChanged = false;
        if (! empty($data['password'])) {
            $user->password = $data['password'];
            $pwChanged = true;
        }
        $user->save();

        return new JsonResponse([
            'message' => $pwChanged
                ? 'Admin account and password updated.'
                : 'Admin account details updated.',
        ]);
    }

    public function createUser(Request $request, CreatesUsers $creator): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');

        $data = $request->validate([
            'email' => ['required', 'email', 'max:191', Rule::unique('users', 'email')],
            'username' => ['required', 'string', 'min:2', 'max:191', 'regex:/^[A-Za-z0-9][A-Za-z0-9._-]*[A-Za-z0-9]$/', Rule::unique('users', 'username')],
            'name_first' => ['required', 'string', 'max:191', 'not_regex:/[\r\n]/'],
            'name_last' => ['required', 'string', 'max:191', 'not_regex:/[\r\n]/'],
            'password' => ['required', 'string', 'min:8', 'max:191', 'not_regex:/[\r\n]/'],
            'root_admin' => ['nullable', 'boolean'],
        ]);

        $isAdmin = ! empty($data['root_admin']);
        $created = $creator->create([
            'email' => $data['email'],
            'username' => $data['username'],
            'name_first' => $data['name_first'],
            'name_last' => $data['name_last'],
            'password' => $data['password'],
            'root_admin' => $isAdmin,
        ]);

        return new JsonResponse([
            'message' => sprintf(
                'Created %s account "%s" (%s).',
                $isAdmin ? 'Admin' : 'Customer',
                $created->username,
                $created->email
            ),
        ]);
    }

    public function updateUserRole(Request $request, int $id): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');

        $target = User::query()->findOrFail($id);
        $data = $request->validate([
            'root_admin' => ['sometimes', 'boolean'],
            'password' => ['nullable', 'string', 'min:8', 'max:191', 'not_regex:/[\r\n]/'],
        ]);

        if (array_key_exists('root_admin', $data)) {
            if ($target->id === $request->user()->id && ! $data['root_admin']) {
                return new JsonResponse(['message' => 'You cannot remove admin access from your own account.'], 422);
            }
            $target->root_admin = (bool) $data['root_admin'];
        }

        if (! empty($data['password'])) {
            $target->password = $data['password'];
        }

        $target->save();

        return new JsonResponse([
            'message' => sprintf(
                'Updated "%s" (%s).',
                $target->username,
                $target->root_admin ? 'Admin' : 'Customer — no admin access'
            ),
        ]);
    }

    public function deleteUser(Request $request, int $id): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');

        $target = User::query()->withCount('servers')->findOrFail($id);
        if ($target->id === $request->user()->id) {
            return new JsonResponse(['message' => 'You cannot delete your own account.'], 422);
        }
        if ($target->servers_count > 0) {
            return new JsonResponse(['message' => 'Reassign or delete this user\'s servers before deleting the account.'], 422);
        }

        $name = $target->username;
        $target->delete();

        return new JsonResponse(['message' => "Deleted user \"{$name}\"."]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $data = $request->validate([
            'app_name' => ['required', 'string', 'max:120', 'regex:/^[A-Za-z0-9 _().-]+$/'],
            'timezone' => ['required', 'string', 'max:64', 'regex:/^[A-Za-z0-9\/_+-]+$/'],
            'default_email' => ['required', 'email', 'max:191'],
        ]);

        $res = $this->runCtl([
            'update-settings',
            $data['app_name'],
            $data['timezone'],
            $data['default_email'],
        ], 30);

        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to update panel settings.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Panel settings saved.']);
    }

    public function updateMail(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mailer' => ['required', 'string', 'in:smtp,sendmail,mailgun,postmark,log'],
            'host' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
            'port' => ['required', 'integer', 'between:1,65535'],
            'username' => ['nullable', 'string', 'max:191', 'not_regex:/[\r\n]/'],
            'password' => ['nullable', 'string', 'max:255', 'not_regex:/[\r\n]/'],
            'encryption' => ['nullable', 'string', 'in:tls,ssl,null,'],
            'from_address' => ['required', 'email', 'max:191'],
            'from_name' => ['required', 'string', 'max:120', 'regex:/^[A-Za-z0-9 _().-]+$/'],
        ]);

        $res = $this->runCtl([
            'update-mail',
            $data['mailer'],
            (string) ($data['host'] ?? ''),
            (string) $data['port'],
            (string) ($data['username'] ?? ''),
            (string) ($data['password'] ?? ''),
            (string) ($data['encryption'] ?? 'tls'),
            $data['from_address'],
            $data['from_name'],
        ], 30);

        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to update mail settings.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Mail settings updated.']);
    }

    public function setupDatabaseHost(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120', 'regex:/^[A-Za-z0-9 _().-]+$/'],
            'host' => ['required', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]+$/'],
            'port' => ['required', 'integer', 'between:1,65535'],
            'node_id' => ['nullable', 'integer', 'exists:nodes,id'],
        ]);

        $args = [
            'setup-db-host',
            $data['name'],
            $data['host'],
            (string) $data['port'],
        ];
        if (! empty($data['node_id'])) {
            $args[] = (string) $data['node_id'];
        }

        $res = $this->runCtl($args, 60);
        if (! $res['ok']) {
            return new JsonResponse([
                'message' => $res['error'] ?: ($res['output'] ?: 'Failed to configure database host.'),
            ], 422);
        }

        return new JsonResponse([
            'message' => $res['output'] ?: 'Database host configured.',
        ]);
    }

    public function rotateDbCredentials(Request $request): JsonResponse
    {
        $data = $request->validate([
            'username' => ['required', 'string', 'max:32', 'regex:/^[A-Za-z0-9_]+$/'],
            'password' => ['required', 'string', 'min:4', 'max:128', 'not_regex:/[\r\n]/'],
        ]);

        $res = $this->runCtl([
            'rotate-db-password',
            $data['username'],
            $data['password'],
        ], 60);

        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to rotate database credentials.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'MariaDB credentials updated.']);
    }

    public function updateNodeResources(Request $request): JsonResponse
    {
        $data = $request->validate([
            'node_id' => ['required', 'integer', 'exists:nodes,id'],
            'memory' => ['required', 'integer', 'min:128'],
            'memory_overallocate' => ['required', 'integer', 'min:-1'],
            'disk' => ['required', 'integer', 'min:128'],
            'disk_overallocate' => ['required', 'integer', 'min:-1'],
            'upload_size' => ['required', 'integer', 'between:1,1024'],
            'fqdn' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
            'scheme' => ['nullable', 'string', 'in:http,https'],
            'behind_proxy' => ['nullable', 'boolean'],
            'daemon_listen' => ['nullable', 'integer', 'between:1,65535'],
            'daemon_sftp' => ['nullable', 'integer', 'between:1,65535'],
        ]);

        $res = $this->runCtl([
            'update-node-resources',
            (string) $data['node_id'],
            (string) $data['memory'],
            (string) $data['memory_overallocate'],
            (string) $data['disk'],
            (string) $data['disk_overallocate'],
            (string) $data['upload_size'],
            (string) ($data['fqdn'] ?? ''),
            (string) ($data['scheme'] ?? ''),
            array_key_exists('behind_proxy', $data) ? (! empty($data['behind_proxy']) ? '1' : '0') : '',
            isset($data['daemon_listen']) ? (string) $data['daemon_listen'] : '',
            isset($data['daemon_sftp']) ? (string) $data['daemon_sftp'] : '',
        ], 60);

        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to update node settings.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Node settings updated and Wings synced.']);
    }

    public function syncWings(Request $request): JsonResponse
    {
        $data = $request->validate([
            'node_id' => ['required', 'integer', 'exists:nodes,id'],
        ]);

        $res = $this->runCtl(['sync-wings', (string) $data['node_id']], 60);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to sync Wings config.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Wings config synced.']);
    }

    public function updateGitToken(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'min:20', 'max:256', 'regex:/^[A-Za-z0-9_=-]+$/'],
        ]);

        $res = $this->runCtl(['set-git-token', $data['token']], 30);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to update GitHub token.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'GitHub token updated.']);
    }

    public function syncAllocations(Request $request): JsonResponse
    {
        $data = $request->validate([
            'node_id' => ['required', 'integer', 'exists:nodes,id'],
            'ip' => ['nullable', 'ip'],
            'alias' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
            'start' => ['nullable', 'integer', 'between:1025,65535'],
            'end' => ['nullable', 'integer', 'between:1025,65535'],
        ]);

        $res = $this->runCtl([
            'allocate-ports',
            (string) $data['node_id'],
            (string) ($data['ip'] ?? '0.0.0.0'),
            (string) ($data['alias'] ?? ''),
            (string) ($data['start'] ?? 25565),
            (string) ($data['end'] ?? 25575),
        ], 120);

        if (! $res['ok']) {
            return new JsonResponse([
                'message' => $res['error'] ?: ($res['output'] ?: 'Failed to allocate ports.'),
            ], 422);
        }

        return new JsonResponse([
            'message' => $res['output'] ?: 'Ports allocated.',
        ]);
    }

    public function presetAllocations(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');

        $data = $request->validate([
            'node_id' => ['required', 'integer', 'exists:nodes,id'],
            'ip' => ['nullable', 'ip'],
            'alias' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
            'clean' => ['nullable', 'boolean'],
        ]);

        $res = $this->runCtl([
            'allocate-preset',
            (string) $data['node_id'],
            (string) ($data['ip'] ?? '0.0.0.0'),
            (string) ($data['alias'] ?? ''),
            ! empty($data['clean']) ? '1' : '0',
        ], 60);

        if (! $res['ok']) {
            return new JsonResponse([
                'message' => $res['error'] ?: ($res['output'] ?: 'Failed to apply fast port preset.'),
            ], 422);
        }

        return new JsonResponse([
            'message' => $res['output'] ?: 'Fast port preset applied.',
        ]);
    }

    public function updateAlias(Request $request): JsonResponse
    {
        $data = $request->validate([
            'node_id' => ['required', 'integer', 'exists:nodes,id'],
            'alias' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
        ]);

        $res = $this->runCtl([
            'update-alias',
            (string) $data['node_id'],
            (string) ($data['alias'] ?? ''),
        ], 60);

        if (! $res['ok']) {
            return new JsonResponse([
                'message' => $res['error'] ?: 'Failed to update allocation alias.',
            ], 422);
        }

        return new JsonResponse([
            'message' => $res['output'] ?: 'Allocation alias updated.',
        ]);
    }

    public function manageFirewall(Request $request): JsonResponse
    {
        $data = $request->validate([
            'action' => ['required', 'string', 'in:enable,disable,open-all,allow,delete'],
            'port' => ['nullable', 'string', 'regex:/^[0-9]{1,5}(:[0-9]{1,5})?$/'],
            'proto' => ['nullable', 'string', 'in:tcp,udp,both'],
        ]);

        $args = ['firewall', $data['action']];
        if (! empty($data['port'])) {
            $args[] = $data['port'];
            $args[] = $data['proto'] ?? 'tcp';
        }

        $res = $this->runCtl($args, 30);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Firewall command failed.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Firewall updated.']);
    }

    public function managePlayit(Request $request): JsonResponse
    {
        $data = $request->validate([
            'action' => ['required', 'string', 'in:install,start-claim,set-secret,reset'],
            'secret' => ['nullable', 'string', 'min:16', 'max:256', 'regex:/^[A-Za-z0-9_-]+$/'],
        ]);

        $args = ['playit', $data['action']];
        if ($data['action'] === 'set-secret') {
            if (empty($data['secret'])) {
                return new JsonResponse(['message' => 'Please enter your playit.gg secret key.'], 422);
            }
            $args[] = $data['secret'];
        }

        $res = $this->runCtl($args, 90);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: ($res['output'] ?: 'playit.gg command failed.')], 422);
        }

        if ($data['action'] === 'start-claim') {
            $decoded = json_decode($res['output'], true);
            if (is_array($decoded)) {
                return new JsonResponse($decoded);
            }
        }

        return new JsonResponse(['message' => $res['output'] ?: 'playit.gg updated.']);
    }

    public function serviceAction(Request $request): JsonResponse
    {
        $data = $request->validate([
            'service' => ['required', 'string', 'in:nginx,php_fpm,mariadb,redis,pteroq,wings,docker,tunnel,playit'],
            'action' => ['required', 'string', 'in:restart,start,stop'],
        ]);

        $res = $this->runCtl(['service-action', $data['service'], $data['action']], 45);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Service action failed.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Service updated.']);
    }

    public function serviceLog(string $source): JsonResponse
    {
        if (! in_array($source, ['wings', 'pteroq', 'nginx', 'tunnel', 'playit', 'install'], true)) {
            return new JsonResponse(['message' => 'Invalid log source.'], 422);
        }

        $res = $this->runCtl(['service-log', $source], 15);
        if (! $res['ok']) {
            return new JsonResponse(['source' => $source, 'log' => $res['error'] ?: 'Unable to load log.']);
        }

        $decoded = json_decode($res['output'], true);

        return new JsonResponse(is_array($decoded) ? $decoded : ['source' => $source, 'log' => $res['output']]);
    }

    public function startUpdate(Request $request): JsonResponse
    {
        $data = $request->validate([
            'target' => ['required', 'string', 'in:all,panel,wings,system,extensions'],
        ]);

        $res = $this->runCtl(['update', $data['target']], 30);

        if (! $res['ok']) {
            return new JsonResponse([
                'message' => $res['error'] ?: 'Failed to start update.',
            ], 422);
        }

        return new JsonResponse([
            'message' => $res['output'] ?: 'Update started.',
        ]);
    }

    public function updateLog(): JsonResponse
    {
        $res = $this->runCtl(['update-log'], 15);
        if (! $res['ok']) {
            return new JsonResponse([
                'running' => false,
                'log' => $res['error'] ?: 'Unable to read update log.',
            ]);
        }

        $decoded = json_decode($res['output'], true);

        return new JsonResponse(is_array($decoded) ? $decoded : ['running' => false, 'log' => $res['output']]);
    }

    public function importEggs(): JsonResponse
    {
        $res = $this->runCtl(['import-eggs'], 30);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to start egg import.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Egg import started.']);
    }

    public function eggsLog(): JsonResponse
    {
        $res = $this->runCtl(['eggs-log'], 15);
        if (! $res['ok']) {
            return new JsonResponse(['running' => false, 'log' => $res['error'] ?: 'Unable to read egg import log.']);
        }

        $decoded = json_decode($res['output'], true);

        return new JsonResponse(is_array($decoded) ? $decoded : ['running' => false, 'log' => $res['output']]);
    }

    public function optimizePerformance(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $data = $request->validate([
            'compression' => ['nullable', 'string', 'in:best_speed,none,best_compression'],
        ]);

        $res = $this->runCtl(['optimize-performance', $data['compression'] ?? 'best_speed'], 120);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Performance optimization failed.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Performance optimized.']);
    }

    public function listServerFiles(Request $request, string $uuid): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        if (! preg_match('/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/', $uuid)) {
            return new JsonResponse(['message' => 'Invalid server UUID.'], 422);
        }

        $res = $this->runCtl(['list-server-files', $uuid], 15);
        if (! $res['ok']) {
            return new JsonResponse(['dirs' => ['.'], 'archives' => [], 'error' => $res['error'] ?: 'Server files not ready yet.']);
        }

        $decoded = json_decode($res['output'], true);

        return new JsonResponse(is_array($decoded) ? $decoded : ['dirs' => ['.'], 'archives' => []]);
    }

    public function fastArchive(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $data = $request->validate([
            'uuid' => ['required', 'uuid'],
            'source' => ['required', 'string', 'max:255', 'regex:/^[A-Za-z0-9._\/ -]+$/'],
            'format' => ['required', 'string', 'in:tar.gz,tar.zst,tar,zip'],
            'output_name' => ['nullable', 'string', 'max:120', 'regex:/^[A-Za-z0-9._-]*$/'],
        ]);

        if (str_contains($data['source'], '..') || str_starts_with($data['source'], '/')) {
            return new JsonResponse(['message' => 'Invalid source path.'], 422);
        }

        $res = $this->runCtl([
            'fast-archive',
            $data['uuid'],
            $data['source'],
            $data['format'],
            (string) ($data['output_name'] ?? ''),
        ], 30);

        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to start fast archive.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Fast archive started.']);
    }

    public function fastExtract(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $data = $request->validate([
            'uuid' => ['required', 'uuid'],
            'archive' => ['required', 'string', 'max:255', 'regex:/^[A-Za-z0-9._\/ -]+$/'],
            'dest' => ['nullable', 'string', 'max:255', 'regex:/^[A-Za-z0-9._\/ -]*$/'],
        ]);

        $dest = $data['dest'] !== null && trim($data['dest']) !== '' ? trim($data['dest']) : '.';
        if (str_contains($data['archive'], '..') || str_starts_with($data['archive'], '/') || str_contains($dest, '..') || str_starts_with($dest, '/')) {
            return new JsonResponse(['message' => 'Invalid path.'], 422);
        }

        $res = $this->runCtl(['fast-extract', $data['uuid'], $data['archive'], $dest], 30);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Failed to start fast extraction.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Fast extraction started.']);
    }

    public function filesLog(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $res = $this->runCtl(['files-log'], 15);
        if (! $res['ok']) {
            return new JsonResponse(['running' => false, 'log' => $res['error'] ?: 'Unable to read archive log.']);
        }

        $decoded = json_decode($res['output'], true);

        return new JsonResponse(is_array($decoded) ? $decoded : ['running' => false, 'log' => $res['output']]);
    }

    public function cleanup(): JsonResponse
    {
        $res = $this->runCtl(['cleanup'], 120);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Cleanup failed.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Cleanup completed.']);
    }

    public function restartServices(): JsonResponse
    {
        $res = $this->runCtl(['restart-services'], 60);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Restart failed.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Services restarted.']);
    }

    public function rebootServer(): JsonResponse
    {
        $res = $this->runCtl(['reboot'], 15);
        if (! $res['ok']) {
            return new JsonResponse(['message' => $res['error'] ?: 'Reboot failed.'], 422);
        }

        return new JsonResponse(['message' => $res['output'] ?: 'Server rebooting.']);
    }
}
