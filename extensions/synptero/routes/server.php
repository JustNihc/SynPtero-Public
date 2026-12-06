<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use SynPtero\Http\Controllers\SynPteroController;

// Mounted at /api/client/servers/{server}/extensions/synptero (server members & admins)
Route::get('/subdomains', [SynPteroController::class, 'serverListSubdomains']);
Route::post('/subdomains', [SynPteroController::class, 'serverCreateSubdomain']);
Route::post('/subdomains/delete', [SynPteroController::class, 'serverDeleteSubdomain']);
