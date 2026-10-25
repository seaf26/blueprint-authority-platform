<?php

use App\Modules\Foundation\Http\Controllers\HealthController;
use App\Modules\IdentityAccess\Http\Controllers\BffSessionController;
use App\Modules\IdentityAccess\Http\Controllers\CurrentCustomerController;
use App\Modules\IdentityAccess\Http\Controllers\CurrentPassportSessionController;
use App\Modules\IdentityAccess\Http\Controllers\PermittedProjectController;
use App\Modules\IdentityAccess\Http\Middleware\RequireBffSharedSecret;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('health', HealthController::class)->name('foundation.health');

    Route::middleware('auth:api')->group(function (): void {
        Route::get('me', CurrentCustomerController::class)->name('identity-access.me');
        Route::post('session/logout', CurrentPassportSessionController::class)->name('identity-access.session.logout');
        Route::get('projects/{projectId}', PermittedProjectController::class)
            ->whereUuid('projectId')
            ->name('identity-access.projects.show');
    });
});

Route::prefix('internal/bff')->middleware(RequireBffSharedSecret::class)->group(function (): void {
    Route::post('sessions', [BffSessionController::class, 'create'])->middleware('auth:api');
    Route::get('sessions/{opaqueHandle}/credentials', [BffSessionController::class, 'credentials']);
    Route::get('sessions/{opaqueHandle}', [BffSessionController::class, 'show']);
    Route::put('sessions/{opaqueHandle}', [BffSessionController::class, 'update']);
    Route::delete('sessions/{opaqueHandle}', [BffSessionController::class, 'destroy']);
});
