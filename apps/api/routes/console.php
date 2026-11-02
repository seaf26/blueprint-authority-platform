<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use App\Modules\Site\Services\ScanSiteNotificationDeadlines;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('site:notifications:scan-overdue', function (ScanSiteNotificationDeadlines $scan): void {
    $contracts = $scan->scanActiveContracts();
    $this->info("Scanned {$contracts} active Site contract(s) for overdue items.");
})->purpose('Create deduplicated in-app notifications for overdue Site work');
