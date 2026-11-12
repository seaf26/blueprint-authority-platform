<?php

namespace App\Modules\ControlledEvidence\Repositories\Eloquent;

use App\Modules\ControlledEvidence\Repositories\Contracts\ScopedEvidenceContentDeliveryRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentScopedEvidenceContentDeliveryRepository implements ScopedEvidenceContentDeliveryRepository
{
    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void
    {
        DB::table('controlled_scoped_file_delivery_audits')->insert($this->event($deliveryId, $fileVersionId, $context, 'started', null));
    }

    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
    {
        DB::table('controlled_scoped_file_delivery_audits')->insert($this->event($deliveryId, $fileVersionId, $context, 'completed', $bytesSent));
    }

    /** @param array{project_id:string,contract_id:?string,owning_record_type:string,owning_record_id:string,business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context
     * @return array<string,mixed>
     */
    private function event(string $deliveryId, string $fileVersionId, array $context, string $eventType, ?int $bytesSent): array
    {
        return [
            'id' => (string) Str::uuid(),
            'delivery_id' => $deliveryId,
            'event_type' => $eventType,
            'file_version_id' => $fileVersionId,
            ...$context,
            'bytes_sent' => $bytesSent,
            'occurred_at' => now(),
        ];
    }
}
