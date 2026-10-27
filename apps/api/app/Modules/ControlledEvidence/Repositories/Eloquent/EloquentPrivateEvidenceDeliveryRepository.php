<?php

namespace App\Modules\ControlledEvidence\Repositories\Eloquent;

use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentPrivateEvidenceDeliveryRepository implements PrivateEvidenceDeliveryRepository
{
    public function findOriginal(string $fileVersionId, string $projectId): ?array
    {
        $row = DB::table('controlled_file_versions')
            ->where('file_version_id', $fileVersionId)->where('project_id', $projectId)
            ->where('lifecycle', 'original')->whereNull('replaces_file_version_id')
            ->first(['filename', 'media_type', 'object_version_id', 'checksum_sha256']);

        return $row === null ? null : (array) $row;
    }

    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void
    {
        DB::table('controlled_file_download_audits')->insert($this->event($deliveryId, $fileVersionId, $context, 'started', null));
    }

    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
    {
        DB::table('controlled_file_download_audits')->insert($this->event($deliveryId, $fileVersionId, $context, 'completed', $bytesSent));
    }

    /** @param array{project_id:string,tender_package_id:string,package_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context
     * @return array<string,mixed>
     */
    private function event(string $deliveryId, string $fileVersionId, array $context, string $eventType, ?int $bytesSent): array
    {
        return [
            'id' => (string) Str::uuid(), 'delivery_id' => $deliveryId, 'event_type' => $eventType,
            'file_version_id' => $fileVersionId, 'project_id' => $context['project_id'],
            'tender_package_id' => $context['tender_package_id'], 'package_business_version' => $context['package_business_version'],
            'actor_user_id' => $context['actor_user_id'],
            'actor_customer_account_id' => $context['actor_customer_account_id'], 'company_id' => $context['company_id'],
            'bytes_sent' => $bytesSent, 'occurred_at' => now(),
        ];
    }
}
