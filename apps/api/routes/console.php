<?php

use App\Modules\BlockerHelp\Services\BlockerHelp;
use App\Modules\Equipment\EquipmentWarnings;
use App\Modules\ProjectNotifications\Services\DailyDigests;
use App\Modules\Site\Services\NotifySiteQualityReports;
use App\Modules\Site\Services\ScanSiteItpOverdue;
use App\Modules\Site\Services\ScanSiteNotificationDeadlines;
use Database\Seeders\LocalDesignRevisionPreviewSeeder;
use Database\Seeders\LocalSiteAcceptancePreviewSeeder;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('notifications:send-daily-digests', function (DailyDigests $digests): void {
    $sent = $digests->sendDue();
    $this->info("Daily digests: {$sent['queued']} queued, {$sent['empty']} with nothing to send, {$sent['no_email']} without an e-mail address.");
})->purpose('Send the opt-in daily digest e-mails that are due (08:00 project time, never when empty)');

Artisan::command('equipment:send-paper-warnings', function (EquipmentWarnings $warnings): void {
    $sent = $warnings->sendDue();
    $this->info("Machine paper warnings: {$sent['queued']} queued, {$sent['empty']} with nothing new, {$sent['no_email']} without an e-mail address.");
})->purpose('Send the 08:00 machine paper warnings to people who turned the daily e-mail on (spec 367)');

Artisan::command('blocker-help:deliver-chat', function (BlockerHelp $blockers): void {
    // Not "$help": a closure argument named help would receive the --help option.
    $posted = $blockers->deliverDueChat();
    $this->info("Blocker reminders: {$posted} team chat message(s) posted now that working hours began.");
})->purpose('Post the blocker reminders that waited for working hours in the contract team chat (owner request 2026-12-17)');

Artisan::command('site:notifications:scan-overdue', function (ScanSiteNotificationDeadlines $scan): void {
    $contracts = $scan->scanActiveContracts();
    $this->info("Scanned {$contracts} active Site contract(s) for overdue items.");
})->purpose('Create deduplicated in-app notifications for overdue Site work');

Artisan::command('site:itp:scan-overdue', function (ScanSiteItpOverdue $scan): void {
    $contracts = $scan->scanAll();
    $this->info("Checked the Inspection and Test Plan of {$contracts} contract(s) for overdue checks.");
})->purpose('In-app notices to the contractor for overdue Inspection and Test Plan checks (spec 341)');

Artisan::command('site:quality-report:notify {--month= : Send for this YYYY-MM now, whatever the date}', function (NotifySiteQualityReports $notify): void {
    $month = $this->option('month');
    $sent = $notify->run(is_string($month) && $month !== '' ? $month : null);
    $this->info("Monthly quality report notice checked for {$sent} contract(s); each person gets it once.");
})->purpose('On the 1st, in-app notice that last month \'s quality report is ready (spec 342; no email)');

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
