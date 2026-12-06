<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use SynPtero\Http\Controllers\SynPteroController;

// Mounted at /api/admin/extensions/synptero (root administrators only)
Route::get('/status', [SynPteroController::class, 'status']);
Route::post('/network', [SynPteroController::class, 'configureNetwork']);
Route::post('/ssl', [SynPteroController::class, 'installSsl']);
Route::post('/playit', [SynPteroController::class, 'managePlayit']);
Route::post('/account', [SynPteroController::class, 'updateAccount']);
Route::post('/users', [SynPteroController::class, 'createUser']);
Route::post('/users/{id}/role', [SynPteroController::class, 'updateUserRole']);
Route::post('/users/{id}/delete', [SynPteroController::class, 'deleteUser']);
Route::post('/settings', [SynPteroController::class, 'updateSettings']);
Route::post('/mail', [SynPteroController::class, 'updateMail']);
Route::post('/mail/test', [SynPteroController::class, 'testMail']);
Route::post('/database-host', [SynPteroController::class, 'setupDatabaseHost']);
Route::post('/database-credentials', [SynPteroController::class, 'rotateDbCredentials']);
Route::post('/node-resources', [SynPteroController::class, 'updateNodeResources']);
Route::post('/node-sync-wings', [SynPteroController::class, 'syncWings']);
Route::post('/git-token', [SynPteroController::class, 'updateGitToken']);
Route::post('/allocations/sync', [SynPteroController::class, 'syncAllocations']);
Route::post('/allocations/preset', [SynPteroController::class, 'presetAllocations']);
Route::post('/allocations/alias', [SynPteroController::class, 'updateAlias']);
Route::get('/subdomains', [SynPteroController::class, 'listSubdomains']);
Route::post('/subdomains/cloudflare', [SynPteroController::class, 'saveSubdomainCloudflare']);
Route::post('/subdomains/domains', [SynPteroController::class, 'addSubdomainDomain']);
Route::post('/subdomains/domains/delete', [SynPteroController::class, 'deleteSubdomainDomain']);
Route::post('/subdomains/create', [SynPteroController::class, 'createSubdomain']);
Route::post('/subdomains/delete', [SynPteroController::class, 'deleteSubdomain']);
Route::post('/firewall', [SynPteroController::class, 'manageFirewall']);
Route::post('/service', [SynPteroController::class, 'serviceAction']);
Route::get('/logs/{source}', [SynPteroController::class, 'serviceLog']);
Route::post('/update', [SynPteroController::class, 'startUpdate']);
Route::get('/update-log', [SynPteroController::class, 'updateLog']);
Route::post('/eggs/import', [SynPteroController::class, 'importEggs']);
Route::get('/eggs/log', [SynPteroController::class, 'eggsLog']);
Route::post('/performance', [SynPteroController::class, 'optimizePerformance']);
Route::get('/files/list/{uuid}', [SynPteroController::class, 'listServerFiles']);
Route::post('/files/archive', [SynPteroController::class, 'fastArchive']);
Route::post('/files/extract', [SynPteroController::class, 'fastExtract']);
Route::get('/files/log', [SynPteroController::class, 'filesLog']);
Route::post('/cleanup', [SynPteroController::class, 'cleanup']);
Route::post('/restart', [SynPteroController::class, 'restartServices']);
Route::post('/reboot', [SynPteroController::class, 'rebootServer']);
