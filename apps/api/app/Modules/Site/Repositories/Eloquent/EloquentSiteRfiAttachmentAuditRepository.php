<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteRfiAttachmentAuditRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentSiteRfiAttachmentAuditRepository implements SiteRfiAttachmentAuditRepository
{
    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void
    {
        $this->append($deliveryId, $fileVersionId, $context, 'started', null);
    }

    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
    {
        $this->append($deliveryId, $fileVersionId, $context, 'completed', $bytesSent);
    }

    /** @param array<string,mixed> $context */
    private function append(string $deliveryId, string $fileVersionId, array $context, string $eventType, ?int $bytesSent): void
    {
        DB::table('site_rfi_attachment_download_audits')->insert([
            'id' => (string) Str::uuid(), 'delivery_id' => $deliveryId, 'event_type' => $eventType,
            'file_version_id' => $fileVersionId, 'project_id' => $context['project_id'], 'contract_id' => $context['contract_id'],
            'rfi_id' => $context['rfi_id'], 'owning_record_type' => $context['owning_record_type'], 'owning_record_id' => $context['owning_record_id'],
            'business_version' => $context['business_version'], 'actor_user_id' => $context['actor_user_id'],
            'actor_customer_account_id' => $context['actor_customer_account_id'], 'company_id' => $context['company_id'],
            'bytes_sent' => $bytesSent, 'occurred_at' => now(),
        ]);
    }
}
