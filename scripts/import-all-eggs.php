#!/usr/bin/env php
<?php

declare(strict_types=1);

/**
 * SynPtero Bulk Egg Importer & Group Sorter for Pterodactyl Panel v2
 *
 * Downloads all official eggs from https://eggs.pterodactyl.io/api/eggs.json
 * in parallel batches, imports them via Pterodactyl's native EggImportData /
 * ImportsEggs pipeline, and sorts every egg into clean color-coded Tag groups
 * (Minecraft, Minecraft: Bedrock, Game Servers, Survival & Sandbox, Source Engine,
 * FiveM, Rust, Garry's Mod, Bots, Databases, Voice Servers, Web Apps & Runtimes,
 * Applications & Tools).
 */

$panelDir = '/var/www/pterodactyl';
if (! is_file($panelDir.'/vendor/autoload.php')) {
    fwrite(STDERR, "ERROR: Pterodactyl Panel not found at {$panelDir}\n");
    exit(1);
}

require $panelDir.'/vendor/autoload.php';
$app = require $panelDir.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Pterodactyl\Contracts\Eggs\ImportsEggs;
use Pterodactyl\Data\EggImportData;
use Pterodactyl\Enum\EggSpecificTags;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Tag;

const CATALOG_URL = 'https://eggs.pterodactyl.io/api/eggs.json';
const BATCH_SIZE = 16;

// Custom group tags (built-in tags in EggSpecificTags use their own colors/names)
$groupDefinitions = [
    'minecraft' => ['name' => 'Minecraft', 'color' => '#5B8731'],
    'bedrock' => ['name' => 'Minecraft: Bedrock', 'color' => '#7C6F58'],
    'games' => ['name' => 'Game Servers', 'color' => '#F97316'],
    'survival' => ['name' => 'Survival & Sandbox', 'color' => '#EAB308'],
    'srcds' => ['name' => 'Source Engine', 'color' => '#9AA0A6'],
    'garrysmod' => ['name' => "Garry's Mod", 'color' => '#4B6F9C'],
    'rust' => ['name' => 'Rust', 'color' => '#CD412B'],
    'fivem' => ['name' => 'FiveM', 'color' => '#F40552'],
    'bots' => ['name' => 'Discord & Chat Bots', 'color' => '#5865F2'],
    'databases' => ['name' => 'Databases', 'color' => '#06B6D4'],
    'voice' => ['name' => 'Voice Servers', 'color' => '#4C6EF5'],
    'web-apps' => ['name' => 'Web Apps & Runtimes', 'color' => '#10B981'],
    'applications' => ['name' => 'Applications & Tools', 'color' => '#8B5CF6'],
];

/**
 * Ensure all group tags exist and return a slug => Tag id map.
 *
 * @param  array<string, array{name: string, color: string}>  $defs
 * @return array<string, int>
 */
function ensureGroupTags(array $defs): array
{
    $map = [];
    foreach ($defs as $slug => $meta) {
        $special = EggSpecificTags::tryFrom($slug);
        $tag = Tag::query()->firstOrCreate(
            ['slug' => $slug],
            [
                'name' => $special ? $special->friendlyName() : $meta['name'],
                'color' => $special ? $special->color() : $meta['color'],
            ]
        );
        if (! $special && empty($tag->color)) {
            $tag->color = $meta['color'];
            $tag->save();
        }
        $map[$slug] = (int) $tag->id;
    }

    return $map;
}

/**
 * Determine clean group tag slugs for an egg based on catalog category, path, and name.
 *
 * @return list<string>
 */
function classifyEgg(string $category, string $filePath, string $name, string $id = ''): array
{
    $cat = strtolower(trim($category));
    $path = strtolower(trim($filePath));
    $hay = strtolower($id.' '.$path.' '.$name);
    $tags = [];

    // 1. Minecraft & Bedrock
    if (str_starts_with($path, 'minecraft/') || preg_match('/\b(minecraft|paper|purpur|spigot|bukkit|folia|forge|neoforge|fabric|quilt|bungeecord|waterfall|velocity|geyser|pocketmine|nukkit|waterdog|sponge|magma|mohist|arclight|tekkit|ftb|curseforge|modrinth|all the mods|pixelmon|skyfactory)\b/', $hay)) {
        $tags[] = 'minecraft';
        if (preg_match('/\b(bedrock|pocketmine|nukkit|waterdog|powernukkit|dragonfly|endstone|levilamina|bds)\b/', $hay)) {
            $tags[] = 'bedrock';
        }

        return array_values(array_unique($tags));
    }

    // 2. Voice Servers
    if (str_starts_with($path, 'voice/') || preg_match('/\b(teamspeak|ts3|mumble|murmur|lavalink|sinusbot|ventrilo)\b/', $hay)) {
        $tags[] = 'voice';

        return $tags;
    }

    // 3. Databases
    if (str_starts_with($path, 'database/') || preg_match('/\b(mariadb|mysql|postgres|postgresql|mongodb|redis|dragonflydb|valkey|influxdb|rethinkdb|cockroach|memcached|qdrant)\b/', $hay)) {
        $tags[] = 'databases';

        return $tags;
    }

    // 4. Bots
    if (str_starts_with($path, 'bots/') || preg_match('/\b(discord|redbot|jmusicbot|bastion|bot|sinusbot|parkertron|fragbot|twitch)\b/', $hay)) {
        $tags[] = 'bots';

        return $tags;
    }

    // 5. Generic languages / Web Apps & Runtimes
    if ($cat === 'generic' || preg_match('/\b(nodejs|node\.js|python|golang|rust generic|bun|deno|java generic|dotnet|php|nginx|caddy|uptime|ghost|wordpress|gitea|forgejo|nextcloud|code-server|grafana|prometheus)\b/', $hay)) {
        $tags[] = 'web-apps';
        if ($cat === 'applications') {
            $tags[] = 'applications';
        }

        return array_values(array_unique($tags));
    }

    // 6. Other Applications
    if ($cat === 'applications') {
        $tags[] = 'applications';

        return $tags;
    }

    // 7. Game Servers (plus specific sub-groups)
    $tags[] = 'games';

    if (str_starts_with($path, 'gta/') || preg_match('/\b(fivem|redm|alt:v|altv|ragemp|samp|sa-mp|open\.mp|gta)\b/', $hay)) {
        $tags[] = 'fivem';
    }
    if (str_starts_with($path, 'rust/') || preg_match('/\b(rust|carbon|oxide|umod)\b/', $hay)) {
        $tags[] = 'rust';
    }
    if (preg_match('/\b(garry|gmod|garrys)\b/', $hay)) {
        $tags[] = 'garrysmod';
        $tags[] = 'srcds';
    }
    if (str_starts_with($path, 'counter_strike/') || str_starts_with($path, 'hlds_server/') || preg_match('/\b(counter.?strike|cs2|csgo|css|tf2|team fortress|left 4 dead|l4d|half.?life|hlds|srcds|sourcecoop|insurgency|day of defeat|nmrih|synergy|sven)\b/', $hay)) {
        $tags[] = 'srcds';
    }
    if (preg_match('/\b(palworld|valheim|ark|terraria|tshock|tmodloader|factorio|7 days|conan|enshrouded|v rising|space engineers|satisfactory|subnautica|rust|raft|dayz|project zomboid|scum|sons of the forest|the forest|eco|core keeper|abiotic|soulmask|aska|nightingale|don.?t starve|vintage story|starbound|rimworld|rising world|stationeers|foundry|icarus|humanitz|necesse)\b/', $hay)) {
        $tags[] = 'survival';
    }

    return array_values(array_unique($tags));
}

/**
 * Fetch multiple URLs concurrently using curl_multi.
 *
 * @param  array<string, string>  $urls  key => url
 * @return array<string, string|null>
 */
function fetchBatch(array $urls): array
{
    $mh = curl_multi_init();
    $handles = [];
    foreach ($urls as $key => $url) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_TIMEOUT => 20,
            CURLOPT_USERAGENT => 'SynPtero-Egg-Importer/1.0',
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
        ]);
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }

    do {
        $status = curl_multi_exec($mh, $active);
        if ($active) {
            curl_multi_select($mh, 1.0);
        }
    } while ($active && $status === CURLM_OK);

    $results = [];
    foreach ($handles as $key => $ch) {
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $body = curl_multi_getcontent($ch);
        $results[$key] = ($code >= 200 && $code < 300 && is_string($body) && $body !== '') ? $body : null;
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
    curl_multi_close($mh);

    return $results;
}

echo "==========================================\n";
echo "[SynPtero] Official Egg Catalog Import\n";
echo "==========================================\n";

$tagIds = ensureGroupTags($groupDefinitions);
echo '[+] Prepared '.count($tagIds)." egg group tags.\n";

echo '[*] Downloading catalog index from '.CATALOG_URL."...\n";
$ch = curl_init(CATALOG_URL);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 30,
    CURLOPT_USERAGENT => 'SynPtero-Egg-Importer/1.0',
]);
$rawCatalog = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if (! is_string($rawCatalog) || $httpCode < 200 || $httpCode >= 300) {
    fwrite(STDERR, "ERROR: Could not fetch egg catalog (HTTP {$httpCode}).\n");
    exit(1);
}

$catalog = json_decode($rawCatalog, true);
if (! is_array($catalog)) {
    fwrite(STDERR, "ERROR: Invalid JSON returned by egg catalog.\n");
    exit(1);
}

$total = count($catalog);
echo "[+] Found {$total} official eggs in catalog.\n";

// Map existing eggs by lowercase name so we never duplicate seeded/existing eggs
/** @var array<string, Egg> $existingByName */
$existingByName = [];
foreach (Egg::query()->get() as $egg) {
    $existingByName[strtolower(trim($egg->name))] = $egg;
}

// First ensure any already-seeded eggs are sorted into groups too
foreach ($existingByName as $egg) {
    $slugs = classifyEgg('games', '', $egg->name);
    $attachIds = [];
    foreach ($slugs as $slug) {
        if (isset($tagIds[$slug])) {
            $attachIds[] = $tagIds[$slug];
        }
    }
    if ($attachIds !== []) {
        $egg->tags()->syncWithoutDetaching($attachIds);
    }
}

$importer = $app->make(ImportsEggs::class);
$imported = 0;
$taggedExisting = 0;
$failed = 0;

$chunks = array_chunk($catalog, BATCH_SIZE);
$processed = 0;

foreach ($chunks as $chunk) {
    $toFetch = [];
    $entriesByKey = [];

    foreach ($chunk as $idx => $entry) {
        if (! is_array($entry) || empty($entry['name']) || empty($entry['downloadUrl'])) {
            continue;
        }
        $key = (string) ($entry['id'] ?? $idx);
        $nameKey = strtolower(trim((string) $entry['name']));
        $slugs = classifyEgg(
            (string) ($entry['category'] ?? ''),
            (string) ($entry['filePath'] ?? ''),
            (string) $entry['name'],
            (string) ($entry['id'] ?? '')
        );

        // If already exists, just attach group tags without re-downloading
        if (isset($existingByName[$nameKey])) {
            $attachIds = array_values(array_filter(array_map(fn ($s) => $tagIds[$s] ?? null, $slugs)));
            if ($attachIds !== []) {
                $existingByName[$nameKey]->tags()->syncWithoutDetaching($attachIds);
            }
            $taggedExisting++;
            $processed++;
            continue;
        }

        $toFetch[$key] = (string) $entry['downloadUrl'];
        $entriesByKey[$key] = ['entry' => $entry, 'slugs' => $slugs];
    }

    if ($toFetch !== []) {
        $bodies = fetchBatch($toFetch);
        foreach ($bodies as $key => $json) {
            $processed++;
            $meta = $entriesByKey[$key];
            $entryName = (string) $meta['entry']['name'];

            if ($json === null) {
                $failed++;
                continue;
            }

            try {
                $parsed = EggImportData::fromJson($json);
                $parsedKey = strtolower(trim($parsed->name));

                if (isset($existingByName[$parsedKey])) {
                    $egg = $existingByName[$parsedKey];
                    $taggedExisting++;
                } else {
                    $egg = $importer->importParsed($parsed);
                    $existingByName[$parsedKey] = $egg;
                    $imported++;
                }

                $attachIds = array_values(array_filter(array_map(fn ($s) => $tagIds[$s] ?? null, $meta['slugs'])));
                if ($attachIds !== []) {
                    $egg->tags()->syncWithoutDetaching($attachIds);
                }
            } catch (Throwable $e) {
                $failed++;
                echo "[!] Skipped \"{$entryName}\": {$e->getMessage()}\n";
            }
        }
    }

    if ($processed % 48 === 0 || $processed >= $total) {
        echo "--> Progress: {$processed}/{$total} (imported: {$imported}, existing grouped: {$taggedExisting}, skipped: {$failed})\n";
    }
}

echo "\n==========================================\n";
echo "[+] Egg Import Complete!\n";
echo "    Total eggs in Panel: ".Egg::query()->count()."\n";
echo "    Newly imported:      {$imported}\n";
echo "    Existing grouped:    {$taggedExisting}\n";
echo "    Skipped/invalid:     {$failed}\n";
echo "    Groups:\n";
foreach (array_keys($groupDefinitions) as $slug) {
    $tag = Tag::query()->where('slug', $slug)->withCount('eggs')->first();
    if ($tag && $tag->eggs_count > 0) {
        echo sprintf("      - %-22s (%s): %d eggs\n", $tag->effectiveName(), $slug, $tag->eggs_count);
    }
}
echo "==========================================\n";
