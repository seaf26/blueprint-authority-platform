<?php

namespace App\Modules\Site\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/** Stores an in-app Site notification in the same transaction as its workflow transition. */
final readonly class RecordSiteNotification
{
    private const CATEGORIES = ['assigned', 'returned', 'approved', 'overdue'];

    private const SYSTEM_NOTICE_TITLES = [
        'site-grade-outcome-recorded' => 'A Site inspection outcome was recorded.',
        'site-inspection-sla-breach-recorded' => 'A Site inspection response exceeded its four-hour window.',
        'grade-dispute-decision-recorded' => 'Grade dispute decision recorded',
        'grade-d-ncr-recorded' => 'A Grade D NCR was recorded.',
        'grade-d-ncr-response-submitted' => 'A Contractor response was submitted for your Grade D NCR.',
        'grade-d-ncr-closed' => 'The Grade D NCR was closed after an accepted reinspection.',
        'grade-d-ncr-instructions-ready' => 'Consultant instructions are ready for your Grade D NCR response.',
        'manual-ncr-response-submitted' => 'A Contractor response was submitted for your NCR.',
        'manual-ncr-response-reviewed' => 'The Consultant reviewed your NCR response.',
        'rfi-response-issued' => 'A response was issued for your Site RFI.',
        'meeting-action-completed' => 'A meeting action was completed.',
        'shop-drawing-first-rejection-warning' => 'First shop-drawing rejection warning',
        'shop-drawing-second-rejection-warning' => 'Second shop-drawing rejection warning',
        'shop-drawing-third-rejection-escalation' => 'Third shop-drawing rejection requires review',
        'site-team-change-approved' => 'The Consultant approved your proposed team member.',
        'site-team-change-rejected' => 'The Consultant returned your proposed team member request.',
    ];

    /**
     * @param  array<string, mixed>  $source
     */
    public function record(
        string $sourceEventKey,
        string $recipientAccountId,
        string $projectId,
        string $contractId,
        string $category,
        string $title,
        string $targetPath,
        string $permissionId,
        bool $requiresExecutionAppointment = false,
        ?string $discipline = null,
        mixed $occurredAt = null,
        ?array $source = null,
        ?string $systemNoticeCode = null,
    ): void {
        if (trim($sourceEventKey) === '' || mb_strlen($sourceEventKey) > 255 || ! Str::isUuid($recipientAccountId) || ! Str::isUuid($projectId) || ! Str::isUuid($contractId)
            || ! in_array($category, self::CATEGORIES, true) || trim($title) === '' || mb_strlen($title) > 255
            || ($systemNoticeCode !== null && (self::SYSTEM_NOTICE_TITLES[$systemNoticeCode] ?? null) !== trim($title))
            || ($systemNoticeCode !== null && $source === null) || ! $this->isValidSource($source)
            || ! $this->isAllowedTargetPath($targetPath) || str_contains($targetPath, "\n") || str_contains($targetPath, "\r")
            || ! preg_match('/\A[a-z0-9][a-z0-9._-]{0,127}\z/', $permissionId)) {
            throw new InvalidArgumentException('Site notification data is invalid.');
        }

        $dedupeKey = hash('sha256', implode('|', [$sourceEventKey, $recipientAccountId]));
        $at = $occurredAt ?? now();
        DB::table('site_notifications')->insertOrIgnore([
            'id' => (string) Str::uuid(),
            'recipient_customer_account_id' => $recipientAccountId,
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'category' => $category,
            'title' => trim($title),
            'target_path' => $targetPath,
            'required_permission_id' => $permissionId,
            'requires_execution_appointment' => $requiresExecutionAppointment,
            'discipline' => $discipline,
            'system_notice_code' => $systemNoticeCode,
            'source_record_type' => $source['record_type'] ?? null,
            'source_record_id' => $source['record_id'] ?? null,
            'source_business_version' => $source['business_version'] ?? null,
            'dedupe_key' => $dedupeKey,
            'read_at' => null,
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }

    /**
     * @param  array<string, mixed>  $source
     */
    private function isValidSource(?array $source): bool
    {
        if ($source === null) {
            return true;
        }

        if (count($source) !== 3 || ! isset($source['record_type'], $source['record_id'], $source['business_version'])) {
            return false;
        }

        $version = $source['business_version'];
        // The persisted source version is an unsigned MySQL INT. Keep the
        // accepted service input aligned with that column instead of relying on
        // database coercion for numeric strings or overflow values.
        $validVersion = is_int($version) && $version > 0 && $version <= 4_294_967_295;

        return is_string($source['record_type'])
            && preg_match('/\A[a-z0-9][a-z0-9._-]{0,79}\z/', $source['record_type']) === 1
            && is_string($source['record_id'])
            && Str::isUuid($source['record_id'])
            && $validVersion;
    }

    private function isAllowedTargetPath(string $targetPath): bool
    {
        if (str_starts_with($targetPath, '/dashboard/site?') || str_starts_with($targetPath, '/dashboard/site/itp?')
            || str_starts_with($targetPath, '/dashboard/site/quality-report?')) {
            return true;
        }

        if (preg_match('/\A\/dashboard\/projects\/([0-9a-f-]{36})\/contracts\/([0-9a-f-]{36})\/team#site-team-change-([0-9a-f-]{36})\z/i', $targetPath, $matches)) {
            return Str::isUuid($matches[1]) && Str::isUuid($matches[2]) && Str::isUuid($matches[3]);
        }

        if (! preg_match('/\A\/dashboard\/site\/inspections\/([0-9a-f-]{36})\?projectId=([0-9a-f-]{36})&contractId=([0-9a-f-]{36})\z/i', $targetPath, $matches)) {
            return false;
        }

        return Str::isUuid($matches[1]) && Str::isUuid($matches[2]) && Str::isUuid($matches[3]);
    }
}
