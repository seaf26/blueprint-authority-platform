<?php

namespace App\Modules\Site\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

/** Stores an in-app Site notification in the same transaction as its workflow transition. */
final readonly class RecordSiteNotification
{
    private const CATEGORIES = ['assigned', 'returned', 'approved', 'overdue'];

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
    ): void {
        if (trim($sourceEventKey) === '' || mb_strlen($sourceEventKey) > 255 || ! Str::isUuid($recipientAccountId) || ! Str::isUuid($projectId) || ! Str::isUuid($contractId)
            || ! in_array($category, self::CATEGORIES, true) || trim($title) === '' || mb_strlen($title) > 255
            || ! str_starts_with($targetPath, '/dashboard/site?') || str_contains($targetPath, "\n") || str_contains($targetPath, "\r")
            || ! preg_match('/\A[a-z0-9][a-z0-9._-]{0,127}\z/', $permissionId)) {
            throw new InvalidArgumentException('Site notification data is invalid.');
        }

        $dedupeKey = hash('sha256', implode('|', [$sourceEventKey, $recipientAccountId, $category, $targetPath]));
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
            'dedupe_key' => $dedupeKey,
            'read_at' => null,
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }
}
