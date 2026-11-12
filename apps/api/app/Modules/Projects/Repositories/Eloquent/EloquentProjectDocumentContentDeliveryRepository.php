<?php

namespace App\Modules\Projects\Repositories\Eloquent;

use App\Modules\Projects\Repositories\Contracts\ProjectDocumentContentDeliveryRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentProjectDocumentContentDeliveryRepository implements ProjectDocumentContentDeliveryRepository
{
    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void
    {
        DB::table('project_document_content_delivery_audits')->insert($this->event($deliveryId, $fileVersionId, $context, 'started', null));
    }

    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
    {
        DB::table('project_document_content_delivery_audits')->insert($this->event($deliveryId, $fileVersionId, $context, 'completed', $bytesSent));
    }

    /** @param array{project_id:string,document_id:string,document_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context
     * @return array<string,mixed>
     */
    private function event(string $deliveryId, string $fileVersionId, array $context, string $eventType, ?int $bytesSent): array
    {
        return [
            'id' => (string) Str::uuid(), 'delivery_id' => $deliveryId, 'event_type' => $eventType,
            'file_version_id' => $fileVersionId, 'project_id' => $context['project_id'],
            'document_id' => $context['document_id'], 'document_business_version' => $context['document_business_version'],
            'actor_user_id' => $context['actor_user_id'], 'actor_customer_account_id' => $context['actor_customer_account_id'],
            'company_id' => $context['company_id'], 'bytes_sent' => $bytesSent, 'occurred_at' => now(),
        ];
    }
}
