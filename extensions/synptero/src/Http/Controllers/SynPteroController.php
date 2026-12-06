<?php

declare(strict_types=1);

namespace SynPtero\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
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
            ->with('allocation:id,ip,ip_alias,port')
            ->orderBy('id')
            ->get(['id', 'uuid', 'uuidShort', 'name', 'allocation_id'])
            ->map(fn (Server $s): array => [
                'id' => $s->id,
                'uuid' => $s->uuid,
                'short' => $s->uuidShort,
                'name' => $s->name,
                'allocation_id' => $s->allocation_id,
                'port' => $s->allocation?->port,
                'ip' => $s->allocation?->ip ?? '',
                'ip_alias' => $s->allocation?->ip_alias ?? '',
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

    public function testMail(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $data = $request->validate([
            'to' => ['nullable', 'email', 'max:191'],
        ]);
        $to = trim((string) ($data['to'] ?? ''));
        if ($to === '') {
            $to = (string) ($request->user()?->email ?? '');
        }
        if ($to === '') {
            return new JsonResponse(['message' => 'Please enter a destination email address.'], 422);
        }

        try {
            $appName = (string) config('app.name', 'SynPtero');
            $appUrl = (string) config('app.url', '');
            Mail::raw(
                "Hello!\n\nThis is a test email from {$appName} ({$appUrl}).\nYour SMTP configuration is working — subuser invitations, login setup links, and password resets will deliver properly.",
                function ($message) use ($to, $appName): void {
                    $message->to($to)->subject("{$appName} — Test Email (SMTP Verified)");
                }
            );
        } catch (\Throwable $e) {
            return new JsonResponse([
                'message' => 'SMTP test failed: ' . $e->getMessage(),
            ], 422);
        }

        return new JsonResponse([
            'message' => "Test email sent to {$to}! Check your inbox (and spam folder) — subuser invite emails are ready.",
        ]);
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

    // -------------------------------------------------------------------------
    // Subdomain Manager (Cloudflare Auto-DNS A/CNAME + SRV + Manual Alias Mode)
    // -------------------------------------------------------------------------

    private function subdomainStorePath(): string
    {
        return storage_path('app/synptero-subdomains.json');
    }

    /**
     * @return array{cf_token_enc: string, domains: list<array<string, mixed>>, records: list<array<string, mixed>>}
     */
    private function readSubdomainStore(): array
    {
        $default = ['cf_token_enc' => '', 'domains' => [], 'records' => []];
        $path = $this->subdomainStorePath();
        if (! is_file($path)) {
            return $default;
        }
        $raw = @file_get_contents($path);
        if (! is_string($raw) || $raw === '') {
            return $default;
        }
        $decoded = json_decode($raw, true);
        if (! is_array($decoded)) {
            return $default;
        }

        return [
            'cf_token_enc' => is_string($decoded['cf_token_enc'] ?? null) ? $decoded['cf_token_enc'] : '',
            'domains' => is_array($decoded['domains'] ?? null) ? array_values($decoded['domains']) : [],
            'records' => is_array($decoded['records'] ?? null) ? array_values($decoded['records']) : [],
        ];
    }

    /**
     * @param  array{cf_token_enc: string, domains: list<array<string, mixed>>, records: list<array<string, mixed>>}  $store
     */
    private function writeSubdomainStore(array $store): void
    {
        $path = $this->subdomainStorePath();
        $dir = dirname($path);
        if (! is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }
        file_put_contents($path, json_encode($store, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n", LOCK_EX);
        @chmod($path, 0600);
    }

    private function getCloudflareToken(array $store): string
    {
        if (empty($store['cf_token_enc'])) {
            return '';
        }
        try {
            return Crypt::decryptString((string) $store['cf_token_enc']);
        } catch (\Throwable) {
            return '';
        }
    }

    public function listSubdomains(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $store = $this->readSubdomainStore();

        $serverMap = Server::query()
            ->with('allocation:id,ip,ip_alias,port')
            ->get(['id', 'name', 'uuidShort', 'allocation_id'])
            ->keyBy('id');

        $records = array_map(function (array $rec) use ($serverMap): array {
            $srv = $serverMap->get((int) ($rec['server_id'] ?? 0));
            if ($srv) {
                $rec['server_name'] = $srv->name;
                $rec['server_short'] = $srv->uuidShort;
                $rec['live_port'] = $srv->allocation?->port ?? ($rec['port'] ?? null);
            }

            return $rec;
        }, $store['records']);

        return new JsonResponse([
            'cloudflare_configured' => $this->getCloudflareToken($store) !== '',
            'domains' => $store['domains'],
            'records' => $records,
        ]);
    }

    public function saveSubdomainCloudflare(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');

        $data = $request->validate([
            'token' => ['nullable', 'string', 'max:512', 'not_regex:/[\r\n]/'],
            'default_target' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
            'clear' => ['nullable', 'boolean'],
        ]);

        $store = $this->readSubdomainStore();

        if (! empty($data['clear'])) {
            $store['cf_token_enc'] = '';
            $this->writeSubdomainStore($store);

            return new JsonResponse(['message' => 'Cloudflare API token cleared. Existing domains remain in manual mode.']);
        }

        $token = trim((string) ($data['token'] ?? ''));
        if ($token === '') {
            $token = $this->getCloudflareToken($store);
        }
        if ($token === '') {
            return new JsonResponse(['message' => 'Please enter a Cloudflare API Token with Zone:DNS:Edit permission.'], 422);
        }

        try {
            $resp = Http::withToken($token)
                ->acceptJson()
                ->timeout(15)
                ->get('https://api.cloudflare.com/client/v4/zones', ['per_page' => 50, 'status' => 'active']);
        } catch (\Throwable $e) {
            return new JsonResponse(['message' => 'Unable to reach Cloudflare API: ' . $e->getMessage()], 422);
        }

        $body = $resp->json();
        if (! $resp->successful() || empty($body['success'])) {
            $errMsg = $body['errors'][0]['message'] ?? ('HTTP ' . $resp->status());

            return new JsonResponse(['message' => 'Cloudflare rejected this token: ' . $errMsg], 422);
        }

        $store['cf_token_enc'] = Crypt::encryptString($token);
        $defaultTarget = trim((string) ($data['default_target'] ?? ''));

        $existingByDomain = [];
        foreach ($store['domains'] as $d) {
            $existingByDomain[strtolower((string) ($d['domain'] ?? ''))] = $d;
        }

        $imported = 0;
        foreach (($body['result'] ?? []) as $zone) {
            $zName = strtolower(trim((string) ($zone['name'] ?? '')));
            $zId = trim((string) ($zone['id'] ?? ''));
            if ($zName === '' || $zId === '') {
                continue;
            }
            $prev = $existingByDomain[$zName] ?? null;
            $existingByDomain[$zName] = [
                'domain' => $zName,
                'provider' => 'cloudflare',
                'zone_id' => $zId,
                'default_target' => $defaultTarget !== '' ? $defaultTarget : (string) ($prev['default_target'] ?? ''),
            ];
            $imported++;
        }

        $store['domains'] = array_values($existingByDomain);
        $this->writeSubdomainStore($store);

        return new JsonResponse([
            'message' => "Cloudflare connected! Synced {$imported} active zone(s) ready for automatic A/CNAME + SRV subdomains.",
        ]);
    }

    public function addSubdomainDomain(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');

        $rawDomain = strtolower(trim((string) $request->input('domain', '')));
        $rawDomain = preg_replace('#^https?://#i', '', $rawDomain) ?? $rawDomain;
        $rawDomain = explode('/', $rawDomain, 2)[0];
        $rawTarget = trim((string) $request->input('default_target', ''));
        $rawTarget = preg_replace('#^https?://#i', '', $rawTarget) ?? $rawTarget;
        $rawTarget = explode('/', $rawTarget, 2)[0];
        $request->merge(['domain' => $rawDomain, 'default_target' => $rawTarget]);

        $data = $request->validate([
            'domain' => ['required', 'string', 'max:253', 'regex:/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/'],
            'default_target' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
        ]);

        $store = $this->readSubdomainStore();
        $found = false;
        foreach ($store['domains'] as &$d) {
            if (strtolower((string) ($d['domain'] ?? '')) === $data['domain']) {
                $d['default_target'] = (string) ($data['default_target'] ?? '');
                $found = true;
                break;
            }
        }
        unset($d);

        if (! $found) {
            $store['domains'][] = [
                'domain' => $data['domain'],
                'provider' => 'manual',
                'zone_id' => '',
                'default_target' => (string) ($data['default_target'] ?? ''),
            ];
        }

        $this->writeSubdomainStore($store);

        return new JsonResponse([
            'message' => $found
                ? "Updated default target for {$data['domain']}."
                : "Added domain {$data['domain']} (manual DNS / allocation alias mode).",
        ]);
    }

    public function deleteSubdomainDomain(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $data = $request->validate([
            'domain' => ['required', 'string', 'max:253'],
        ]);
        $target = strtolower(trim($data['domain']));
        $store = $this->readSubdomainStore();
        $store['domains'] = array_values(array_filter(
            $store['domains'],
            fn (array $d): bool => strtolower((string) ($d['domain'] ?? '')) !== $target
        ));
        $this->writeSubdomainStore($store);

        return new JsonResponse(['message' => "Removed domain {$target} from Subdomain Manager."]);
    }

    public function createSubdomain(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');

        $rawSub = strtolower(trim((string) $request->input('subdomain', '')));
        $rawTarget = trim((string) $request->input('target', ''));
        $rawTarget = preg_replace('#^https?://#i', '', $rawTarget) ?? $rawTarget;
        $rawTarget = explode('/', $rawTarget, 2)[0];
        $request->merge(['subdomain' => $rawSub, 'target' => $rawTarget]);

        $data = $request->validate([
            'server_id' => ['required', 'integer', 'min:1'],
            'subdomain' => ['required', 'string', 'min:1', 'max:63', 'regex:/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/'],
            'domain' => ['required', 'string', 'max:253', 'regex:/^[a-z0-9.-]+\.[a-z]{2,}$/'],
            'srv_type' => ['required', 'string', 'in:minecraft,teamspeak,fivem,none,custom'],
            'custom_service' => ['nullable', 'string', 'max:40', 'regex:/^_?[a-z0-9-]+$/i'],
            'custom_proto' => ['nullable', 'string', 'in:tcp,udp'],
            'target' => ['nullable', 'string', 'max:253', 'regex:/^[A-Za-z0-9.-]*$/'],
            'update_alias' => ['nullable', 'boolean'],
        ]);

        $server = Server::query()->with('allocation')->find($data['server_id']);
        if (! $server || ! $server->allocation) {
            return new JsonResponse(['message' => 'Server or primary allocation not found.'], 422);
        }

        $store = $this->readSubdomainStore();
        $domainCfg = null;
        foreach ($store['domains'] as $d) {
            if (strtolower((string) ($d['domain'] ?? '')) === strtolower($data['domain'])) {
                $domainCfg = $d;
                break;
            }
        }
        if (! $domainCfg) {
            return new JsonResponse(['message' => 'Selected domain is not registered. Add it in Domain & Cloudflare Setup first.'], 422);
        }

        $fqdn = $data['subdomain'] . '.' . strtolower($data['domain']);
        foreach ($store['records'] as $rec) {
            if (strtolower((string) ($rec['fqdn'] ?? '')) === $fqdn) {
                return new JsonResponse(['message' => "Subdomain {$fqdn} already exists. Delete it first to recreate."], 422);
            }
        }

        $target = trim((string) ($data['target'] ?? ''));
        if ($target === '') {
            $target = trim((string) ($domainCfg['default_target'] ?? ''));
        }
        if ($target === '') {
            $target = (string) ($server->allocation->ip_alias ?: $server->allocation->ip);
        }
        if ($target === '' || $target === '0.0.0.0') {
            return new JsonResponse(['message' => 'Please enter a Target IP or hostname (e.g. your public IP or playit.gg address).'], 422);
        }

        $recordType = filter_var($target, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) ? 'A' : 'CNAME';
        $port = (int) $server->allocation->port;

        $srvService = '';
        $srvProto = '';
        if ($data['srv_type'] === 'minecraft') {
            $srvService = '_minecraft';
            $srvProto = '_tcp';
        } elseif ($data['srv_type'] === 'teamspeak') {
            $srvService = '_ts3';
            $srvProto = '_udp';
        } elseif ($data['srv_type'] === 'fivem') {
            $srvService = '_cfx';
            $srvProto = '_udp';
        } elseif ($data['srv_type'] === 'custom') {
            $svc = strtolower(trim((string) ($data['custom_service'] ?? '')));
            if ($svc === '') {
                return new JsonResponse(['message' => 'Enter a custom SRV service name (e.g. _minecraft or _mumble).'], 422);
            }
            $srvService = str_starts_with($svc, '_') ? $svc : ('_' . $svc);
            $srvProto = '_' . ($data['custom_proto'] ?? 'tcp');
        }

        $cfHostId = '';
        $cfSrvId = '';
        $dnsSynced = false;
        $cfToken = $this->getCloudflareToken($store);
        $zoneId = (string) ($domainCfg['zone_id'] ?? '');

        if (($domainCfg['provider'] ?? '') === 'cloudflare' && $zoneId !== '' && $cfToken !== '') {
            try {
                // 1. Create A or CNAME record (DNS-only / unproxied so game TCP/UDP works)
                $r1 = Http::withToken($cfToken)
                    ->acceptJson()
                    ->timeout(15)
                    ->post("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records", [
                        'type' => $recordType,
                        'name' => $fqdn,
                        'content' => $target,
                        'ttl' => 120,
                        'proxied' => false,
                    ]);
                $b1 = $r1->json();
                if (! $r1->successful() || empty($b1['success'])) {
                    $err = $b1['errors'][0]['message'] ?? ('HTTP ' . $r1->status());

                    return new JsonResponse(['message' => "Cloudflare {$recordType} record failed: {$err}"], 422);
                }
                $cfHostId = (string) ($b1['result']['id'] ?? '');

                // 2. Create SRV record if requested (so players connect without typing :port!)
                if ($srvService !== '' && $srvProto !== '') {
                    $srvName = "{$srvService}.{$srvProto}.{$fqdn}";
                    $r2 = Http::withToken($cfToken)
                        ->acceptJson()
                        ->timeout(15)
                        ->post("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records", [
                            'type' => 'SRV',
                            'name' => $srvName,
                            'ttl' => 120,
                            'data' => [
                                'priority' => 0,
                                'weight' => 5,
                                'port' => $port,
                                'target' => $fqdn,
                            ],
                        ]);
                    $b2 = $r2->json();
                    if (! $r2->successful() || empty($b2['success'])) {
                        // Rollback A/CNAME record so Cloudflare stays clean
                        if ($cfHostId !== '') {
                            Http::withToken($cfToken)->timeout(10)->delete("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records/{$cfHostId}");
                        }
                        $err = $b2['errors'][0]['message'] ?? ('HTTP ' . $r2->status());

                        return new JsonResponse(['message' => "Cloudflare SRV record failed: {$err}"], 422);
                    }
                    $cfSrvId = (string) ($b2['result']['id'] ?? '');
                }
                $dnsSynced = true;
            } catch (\Throwable $e) {
                return new JsonResponse(['message' => 'Cloudflare API error: ' . $e->getMessage()], 422);
            }
        }

        // Update Pterodactyl primary allocation ip_alias so dashboard displays the subdomain!
        $aliasUpdated = false;
        if (! isset($data['update_alias']) || ! empty($data['update_alias'])) {
            $server->allocation->ip_alias = $fqdn;
            $server->allocation->save();
            $aliasUpdated = true;
        }

        $record = [
            'id' => bin2hex(random_bytes(8)),
            'server_id' => $server->id,
            'server_name' => $server->name,
            'server_short' => $server->uuidShort,
            'allocation_id' => $server->allocation->id,
            'subdomain' => $data['subdomain'],
            'domain' => strtolower($data['domain']),
            'fqdn' => $fqdn,
            'record_type' => $recordType,
            'target' => $target,
            'port' => $port,
            'srv_type' => $data['srv_type'],
            'srv_name' => ($srvService !== '' && $srvProto !== '') ? "{$srvService}.{$srvProto}.{$fqdn}" : '',
            'dns_synced' => $dnsSynced,
            'zone_id' => $zoneId,
            'cf_host_id' => $cfHostId,
            'cf_srv_id' => $cfSrvId,
            'alias_updated' => $aliasUpdated,
            'created_at' => date('Y-m-d H:i:s'),
        ];

        $store['records'][] = $record;
        $this->writeSubdomainStore($store);

        $msg = $dnsSynced
            ? "Created {$fqdn} in Cloudflare (" . $recordType . ($cfSrvId !== '' ? " + SRV -> port {$port}" : '') . ")" . ($aliasUpdated ? ' and updated server address.' : '.')
            : "Saved subdomain {$fqdn}" . ($aliasUpdated ? ' and updated server display address.' : '.') . ' Add the shown DNS record(s) at your DNS provider.';

        return new JsonResponse(['message' => $msg, 'record' => $record]);
    }

    public function deleteSubdomain(Request $request): JsonResponse
    {
        abort_unless($request->user()?->root_admin, 403, 'Root administrator required.');
        $data = $request->validate([
            'id' => ['required', 'string', 'max:64'],
        ]);

        $store = $this->readSubdomainStore();
        $found = null;
        $remaining = [];
        foreach ($store['records'] as $rec) {
            if (($rec['id'] ?? '') === $data['id']) {
                $found = $rec;
            } else {
                $remaining[] = $rec;
            }
        }
        if (! $found) {
            return new JsonResponse(['message' => 'Subdomain entry not found.'], 404);
        }

        $cfToken = $this->getCloudflareToken($store);
        $zoneId = (string) ($found['zone_id'] ?? '');
        if ($cfToken !== '' && $zoneId !== '') {
            foreach ([(string) ($found['cf_srv_id'] ?? ''), (string) ($found['cf_host_id'] ?? '')] as $recId) {
                if ($recId !== '') {
                    try {
                        Http::withToken($cfToken)->timeout(10)->delete("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records/{$recId}");
                    } catch (\Throwable) {
                        // Best-effort Cloudflare cleanup
                    }
                }
            }
        }

        // Clear allocation ip_alias if it still points to the deleted subdomain
        if (! empty($found['allocation_id']) && ! empty($found['fqdn'])) {
            $alloc = Allocation::query()->find((int) $found['allocation_id']);
            if ($alloc && strtolower((string) $alloc->ip_alias) === strtolower((string) $found['fqdn'])) {
                $alloc->ip_alias = null;
                $alloc->save();
            }
        }

        $store['records'] = $remaining;
        $this->writeSubdomainStore($store);

        return new JsonResponse([
            'message' => "Deleted subdomain {$found['fqdn']}" . (! empty($found['dns_synced']) ? ' (Cloudflare DNS records removed).' : '.'),
        ]);
    }

    // -------------------------------------------------------------------------
    // Server-Area Subdomain Endpoints (/api/client/servers/{server}/extensions/synptero)
    // -------------------------------------------------------------------------

    private function resolveRouteServer(Request $request): Server
    {
        $bound = $request->attributes->get('server') ?? $request->route('server');
        if ($bound instanceof Server) {
            return $bound->loadMissing('allocation');
        }
        $key = (string) $bound;
        $server = Server::query()
            ->with('allocation')
            ->where('uuidShort', $key)
            ->orWhere('uuid', $key)
            ->first();
        abort_unless($server instanceof Server, 404, 'Server not found.');

        return $server;
    }

    private function assertServerSubdomainWrite(Request $request, Server $server): void
    {
        /** @var User|null $user */
        $user = $request->user();
        abort_unless($user instanceof User, 403, 'Authentication required.');
        if ($user->root_admin || (int) $server->owner_id === (int) $user->id) {
            return;
        }
        abort_unless($user->can('allocation.update', $server), 403, 'You do not have permission to manage subdomains for this server.');
    }

    public function serverListSubdomains(Request $request): JsonResponse
    {
        $server = $this->resolveRouteServer($request);
        $store = $this->readSubdomainStore();

        $records = array_values(array_filter(
            $store['records'],
            fn (array $r): bool => (int) ($r['server_id'] ?? 0) === (int) $server->id
        ));

        $domains = array_map(fn (array $d): array => [
            'domain' => (string) ($d['domain'] ?? ''),
            'provider' => (string) ($d['provider'] ?? 'manual'),
            'default_target' => (string) ($d['default_target'] ?? ''),
        ], $store['domains']);

        /** @var User|null $user */
        $user = $request->user();

        return new JsonResponse([
            'is_admin' => (bool) ($user?->root_admin),
            'server' => [
                'id' => $server->id,
                'name' => $server->name,
                'short' => $server->uuidShort,
                'port' => $server->allocation?->port,
                'ip' => $server->allocation?->ip ?? '',
                'ip_alias' => $server->allocation?->ip_alias ?? '',
            ],
            'domains' => $domains,
            'records' => $records,
        ]);
    }

    public function serverCreateSubdomain(Request $request): JsonResponse
    {
        $server = $this->resolveRouteServer($request);
        $this->assertServerSubdomainWrite($request, $server);

        $rawSub = strtolower(trim((string) $request->input('subdomain', '')));
        $request->merge(['subdomain' => $rawSub]);

        $data = $request->validate([
            'subdomain' => ['required', 'string', 'min:1', 'max:63', 'regex:/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/'],
            'domain' => ['required', 'string', 'max:253', 'regex:/^[a-z0-9.-]+\.[a-z]{2,}$/'],
            'srv_type' => ['required', 'string', 'in:minecraft,teamspeak,fivem,none,custom'],
            'custom_service' => ['nullable', 'string', 'max:40', 'regex:/^_?[a-z0-9-]+$/i'],
            'custom_proto' => ['nullable', 'string', 'in:tcp,udp'],
            'update_alias' => ['nullable', 'boolean'],
        ]);

        if (! $server->allocation) {
            return new JsonResponse(['message' => 'This server has no primary allocation.'], 422);
        }

        $store = $this->readSubdomainStore();
        $domainCfg = null;
        foreach ($store['domains'] as $d) {
            if (strtolower((string) ($d['domain'] ?? '')) === strtolower($data['domain'])) {
                $domainCfg = $d;
                break;
            }
        }
        if (! $domainCfg) {
            return new JsonResponse(['message' => 'Selected domain is not enabled by the panel administrator.'], 422);
        }

        $fqdn = $data['subdomain'] . '.' . strtolower($data['domain']);
        foreach ($store['records'] as $rec) {
            if (strtolower((string) ($rec['fqdn'] ?? '')) === $fqdn) {
                return new JsonResponse(['message' => "Subdomain {$fqdn} is already in use."], 422);
            }
        }

        $target = trim((string) ($domainCfg['default_target'] ?? ''));
        if ($target === '') {
            $target = (string) ($server->allocation->ip_alias ?: $server->allocation->ip);
        }
        if ($target === '' || $target === '0.0.0.0') {
            return new JsonResponse(['message' => 'Domain has no default target IP/host configured yet. Ask an admin to set it in Admin -> SynPtero -> Subdomains.'], 422);
        }

        $recordType = filter_var($target, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) ? 'A' : 'CNAME';
        $port = (int) $server->allocation->port;

        $srvService = '';
        $srvProto = '';
        if ($data['srv_type'] === 'minecraft') {
            $srvService = '_minecraft';
            $srvProto = '_tcp';
        } elseif ($data['srv_type'] === 'teamspeak') {
            $srvService = '_ts3';
            $srvProto = '_udp';
        } elseif ($data['srv_type'] === 'fivem') {
            $srvService = '_cfx';
            $srvProto = '_udp';
        } elseif ($data['srv_type'] === 'custom') {
            $svc = strtolower(trim((string) ($data['custom_service'] ?? '')));
            if ($svc === '') {
                return new JsonResponse(['message' => 'Enter a custom SRV service name (e.g. _mumble).'], 422);
            }
            $srvService = str_starts_with($svc, '_') ? $svc : ('_' . $svc);
            $srvProto = '_' . ($data['custom_proto'] ?? 'tcp');
        }

        $cfHostId = '';
        $cfSrvId = '';
        $dnsSynced = false;
        $cfToken = $this->getCloudflareToken($store);
        $zoneId = (string) ($domainCfg['zone_id'] ?? '');

        if (($domainCfg['provider'] ?? '') === 'cloudflare' && $zoneId !== '' && $cfToken !== '') {
            try {
                $r1 = Http::withToken($cfToken)
                    ->acceptJson()
                    ->timeout(15)
                    ->post("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records", [
                        'type' => $recordType,
                        'name' => $fqdn,
                        'content' => $target,
                        'ttl' => 120,
                        'proxied' => false,
                    ]);
                $b1 = $r1->json();
                if (! $r1->successful() || empty($b1['success'])) {
                    $err = $b1['errors'][0]['message'] ?? ('HTTP ' . $r1->status());

                    return new JsonResponse(['message' => "Cloudflare {$recordType} record failed: {$err}"], 422);
                }
                $cfHostId = (string) ($b1['result']['id'] ?? '');

                if ($srvService !== '' && $srvProto !== '') {
                    $srvName = "{$srvService}.{$srvProto}.{$fqdn}";
                    $r2 = Http::withToken($cfToken)
                        ->acceptJson()
                        ->timeout(15)
                        ->post("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records", [
                            'type' => 'SRV',
                            'name' => $srvName,
                            'ttl' => 120,
                            'data' => [
                                'priority' => 0,
                                'weight' => 5,
                                'port' => $port,
                                'target' => $fqdn,
                            ],
                        ]);
                    $b2 = $r2->json();
                    if (! $r2->successful() || empty($b2['success'])) {
                        if ($cfHostId !== '') {
                            Http::withToken($cfToken)->timeout(10)->delete("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records/{$cfHostId}");
                        }
                        $err = $b2['errors'][0]['message'] ?? ('HTTP ' . $r2->status());

                        return new JsonResponse(['message' => "Cloudflare SRV record failed: {$err}"], 422);
                    }
                    $cfSrvId = (string) ($b2['result']['id'] ?? '');
                }
                $dnsSynced = true;
            } catch (\Throwable $e) {
                return new JsonResponse(['message' => 'Cloudflare API error: ' . $e->getMessage()], 422);
            }
        }

        $aliasUpdated = false;
        if (! isset($data['update_alias']) || ! empty($data['update_alias'])) {
            $server->allocation->ip_alias = $fqdn;
            $server->allocation->save();
            $aliasUpdated = true;
        }

        $record = [
            'id' => bin2hex(random_bytes(8)),
            'server_id' => $server->id,
            'server_name' => $server->name,
            'server_short' => $server->uuidShort,
            'allocation_id' => $server->allocation->id,
            'subdomain' => $data['subdomain'],
            'domain' => strtolower($data['domain']),
            'fqdn' => $fqdn,
            'record_type' => $recordType,
            'target' => $target,
            'port' => $port,
            'srv_type' => $data['srv_type'],
            'srv_name' => ($srvService !== '' && $srvProto !== '') ? "{$srvService}.{$srvProto}.{$fqdn}" : '',
            'dns_synced' => $dnsSynced,
            'zone_id' => $zoneId,
            'cf_host_id' => $cfHostId,
            'cf_srv_id' => $cfSrvId,
            'alias_updated' => $aliasUpdated,
            'created_at' => date('Y-m-d H:i:s'),
        ];

        $store['records'][] = $record;
        $this->writeSubdomainStore($store);

        $msg = $dnsSynced
            ? "Subdomain {$fqdn} created and live in Cloudflare!"
            : "Subdomain {$fqdn} saved and assigned to this server.";

        return new JsonResponse(['message' => $msg, 'record' => $record]);
    }

    public function serverDeleteSubdomain(Request $request): JsonResponse
    {
        $server = $this->resolveRouteServer($request);
        $this->assertServerSubdomainWrite($request, $server);

        $data = $request->validate([
            'id' => ['required', 'string', 'max:64'],
        ]);

        $store = $this->readSubdomainStore();
        $found = null;
        $remaining = [];
        foreach ($store['records'] as $rec) {
            if (($rec['id'] ?? '') === $data['id'] && (int) ($rec['server_id'] ?? 0) === (int) $server->id) {
                $found = $rec;
            } else {
                $remaining[] = $rec;
            }
        }
        if (! $found) {
            return new JsonResponse(['message' => 'Subdomain not found on this server.'], 404);
        }

        $cfToken = $this->getCloudflareToken($store);
        $zoneId = (string) ($found['zone_id'] ?? '');
        if ($cfToken !== '' && $zoneId !== '') {
            foreach ([(string) ($found['cf_srv_id'] ?? ''), (string) ($found['cf_host_id'] ?? '')] as $recId) {
                if ($recId !== '') {
                    try {
                        Http::withToken($cfToken)->timeout(10)->delete("https://api.cloudflare.com/client/v4/zones/{$zoneId}/dns_records/{$recId}");
                    } catch (\Throwable) {
                        // best-effort Cloudflare cleanup
                    }
                }
            }
        }

        if ($server->allocation && strtolower((string) $server->allocation->ip_alias) === strtolower((string) ($found['fqdn'] ?? ''))) {
            $server->allocation->ip_alias = null;
            $server->allocation->save();
        }

        $store['records'] = $remaining;
        $this->writeSubdomainStore($store);

        return new JsonResponse(['message' => "Deleted subdomain {$found['fqdn']}."]);
    }
}
