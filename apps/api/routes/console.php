<?php

use App\Modules\Site\Services\ScanSiteNotificationDeadlines;
use Database\Seeders\LocalDesignRevisionPreviewSeeder;
use Database\Seeders\LocalSiteAcceptancePreviewSeeder;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('site:notifications:scan-overdue', function (ScanSiteNotificationDeadlines $scan): void {
    $contracts = $scan->scanActiveContracts();
    $this->info("Scanned {$contracts} active Site contract(s) for overdue items.");
})->purpose('Create deduplicated in-app notifications for overdue Site work');

Artisan::command('site:preview-seed {--accounts-only : Create only the local preview accounts and scoped grants}', function (LocalSiteAcceptancePreviewSeeder $seeder): void {
    $accountsOnly = (bool) $this->option('accounts-only');
    $seeder->run($accountsOnly);
    $this->info($accountsOnly
        ? 'Synthetic local Site and Payments preview accounts and scoped grants are ready.'
        : 'Synthetic local Site acceptance preview data is ready.');
})->purpose('Seed guarded synthetic local Site preview accounts and, by default, Site workflow fixtures');

Artisan::command('design:preview-seed', function (LocalDesignRevisionPreviewSeeder $seeder): void {
    $seeder->run();
    $this->info('Synthetic local Design revision preview data is ready.');
})->purpose('Seed guarded synthetic local Design revision preview identity and evidence');
